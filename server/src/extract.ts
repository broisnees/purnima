/**
 * Reads a photo or PDF of a calendar an organisation already made (a school's year planner, an
 * office holiday circular) and proposes events. Nothing is written: the dashboard shows the
 * proposal on a calendar for review before import. Needs an Anthropic credential on the host
 * (ANTHROPIC_API_KEY, or a profile from `ant auth login`); off when THITHI_AI=0.
 */
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { EVENT_ICONS } from '../../shared/api'
import { dayToBs } from '../../src/lib/bs'
import { HttpError } from './http'

const MODEL = 'claude-opus-5-5'
export const EXTRACT_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'] as const
type ExtractType = (typeof EXTRACT_TYPES)[number]

const Proposal = z.object({
  events: z.array(
    z.object({
      title: z.string().describe('English title. Translate a Nepali-only title.'),
      titleNe: z.string().nullable().describe('Nepali title in Devanagari, when the document has one'),
      start: z.string().describe('"bs:YYYY-MM-DD" for Bikram Sambat dates, "ad:YYYY-MM-DD" for Gregorian dates'),
      end: z.string().nullable().describe('Last day, same format, for events longer than one day'),
      holiday: z.boolean().describe('true when the organisation is closed that day'),
      icon: z.enum(EVENT_ICONS as unknown as [string, ...string[]]).nullable(),
      note: z.string().nullable().describe('Short extra detail printed next to the event, if any'),
    }),
  ),
  notes: z.string().describe('One or two sentences on anything unclear: unreadable parts, guessed years, skipped items. Empty if none.'),
})

export type ProposedEvent = z.infer<typeof Proposal>['events'][number]

let client: Anthropic | null = null

/** On when the host has an Anthropic credential: an env key or token, or an `ant auth login` profile. */
export function aiEnabled(): boolean {
  if (process.env.THITHI_AI === '0') return false
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) return true
  return existsSync(join(homedir(), '.config/anthropic'))
}

export async function extractEvents(file: Uint8Array, type: string, org: { name: string; kind: string }, today: number, hint: string): Promise<{ events: ProposedEvent[]; notes: string }> {
  if (!EXTRACT_TYPES.includes(type as ExtractType)) throw new HttpError(415, 'send a PNG, JPEG, WebP or GIF photo, or a PDF')
  client ??= new Anthropic()
  const data = Buffer.from(file).toString('base64')
  const source =
    type === 'application/pdf'
      ? ({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } } as const)
      : ({ type: 'image', source: { type: 'base64', media_type: type as Exclude<ExtractType, 'application/pdf'>, data } } as const)
  const bs = dayToBs(today) ?? { y: 0, m: 0, d: 0 }
  const prompt = [
    `This is a calendar, planner or holiday notice from ${org.name}, a ${org.kind} in Nepal.`,
    `Today is BS ${bs.y}-${String(bs.m).padStart(2, '0')}-${String(bs.d).padStart(2, '0')}.`,
    'List every dated event in it: holidays, exams, terms, meetings, celebrations.',
    'Keep each date in the calendar the document uses. Nepali documents usually use Bikram Sambat (months Baishakh=1 to Chaitra=12); write those as "bs:". Use "ad:" only for Gregorian dates.',
    'A range like "Poush 15-29" is one event with start and end. When the year is not printed, use the academic or fiscal year the document is about, and say so in notes.',
    'Skip national festivals and public holidays the document only repeats from the national calendar, unless the organisation marks them as its own closures.',
    `Pick the closest icon from the list, or null. Valid icons: ${EVENT_ICONS.join(', ')}.`,
    hint ? `The organisation adds: ${hint}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  try {
    const res = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium', format: betaZodOutputFormat(Proposal) },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      messages: [{ role: 'user', content: [source, { type: 'text', text: prompt }] }],
    })
    if (res.stop_reason === 'refusal') throw new HttpError(422, 'the model declined to read this file')
    if (res.stop_reason === 'max_tokens') throw new HttpError(422, 'the calendar has too many events to read at once; split it into pages')
    const out = res.parsed_output
    if (out == null) throw new HttpError(502, 'could not read events from the reply')
    return out
  } catch (e) {
    if (e instanceof HttpError) throw e
    if (e instanceof Anthropic.AuthenticationError) throw new HttpError(503, 'AI import is not set up on this server (no Anthropic credential)')
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, 'AI import is busy; try again in a minute')
    if (e instanceof Anthropic.BadRequestError) throw new HttpError(400, `the file could not be read: ${e.message}`)
    if (e instanceof Anthropic.APIError) throw new HttpError(502, `AI import failed (${e.status ?? 'network'})`)
    if (e instanceof Error && /credential|api key|apiKey/i.test(e.message)) throw new HttpError(503, 'AI import is not set up on this server (no Anthropic credential)')
    throw e
  }
}
