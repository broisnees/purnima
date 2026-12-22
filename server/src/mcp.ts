/**
 * A small MCP server (Streamable HTTP, stateless JSON) at POST /mcp, so an AI agent can manage an
 * organisation's calendar with that organisation's token. Same rules as the dashboard: org events
 * only, core is read-only, every write validated.
 */
import { EVENT_ICONS } from '../../shared/api'
import { dayToBs, todayDay } from '../../src/lib/bs'
import { dayRange, formatBs, parseDay } from './dates'
import { formatAd, parseJsonEvents, toJson } from './eventsJson'
import { HttpError } from './http'
import type { Store } from './store'
import { parseEvent } from './validate'
import { eventInput } from './store'

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

const EVENT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'English title, up to 120 characters' },
    titleNe: { type: 'string', description: 'Nepali title in Devanagari (optional)' },
    start: { type: 'string', description: '"bs:YYYY-MM-DD" (Bikram Sambat) or "ad:YYYY-MM-DD" (Gregorian)' },
    end: { type: 'string', description: 'Last day for multi-day events, same format (optional)' },
    holiday: { type: 'boolean', description: 'true when the organisation is closed' },
    icon: { type: 'string', enum: [...EVENT_ICONS] },
    color: { type: 'string', description: '#rrggbb (optional, defaults to the organisation colour)' },
    note: { type: 'string', description: 'Short detail shown on the day card (optional)' },
    repeat: { type: 'string', enum: ['none', 'yearly-bs', 'yearly-ad'] },
  },
  required: ['title', 'start'],
} as const

const TOOLS = [
  { name: 'get_calendar_info', description: "The organisation's profile, today's date in BS and AD, the date format and the icon names. Call this first.", inputSchema: { type: 'object', properties: {} } },
  {
    name: 'list_events',
    description: "List the organisation's events, optionally between two dates.",
    inputSchema: { type: 'object', properties: { from: { type: 'string', description: 'bs:/ad: date' }, to: { type: 'string', description: 'bs:/ad: date' } } },
  },
  { name: 'add_events', description: 'Add one or more events. All are validated first; if any is invalid nothing is added.', inputSchema: { type: 'object', properties: { events: { type: 'array', items: EVENT_SCHEMA } }, required: ['events'] } },
  {
    name: 'update_event',
    description: 'Change some fields of one event. Send only the fields that change.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, changes: { ...EVENT_SCHEMA, required: [] } }, required: ['id', 'changes'] },
  },
  { name: 'delete_events', description: 'Delete events by id. If any id is unknown nothing is deleted.', inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'] } },
  {
    name: 'replace_all_events',
    description:
      'Make the calendar exactly this list: entries with an id update that event, entries without an id are added, every other event is deleted. Use dry_run first to see the counts.',
    inputSchema: {
      type: 'object',
      properties: { events: { type: 'array', items: { ...EVENT_SCHEMA, properties: { ...EVENT_SCHEMA.properties, id: { type: 'string' } } } }, dry_run: { type: 'boolean' } },
      required: ['events'],
    },
  },
  { name: 'convert_date', description: 'Convert a date between Bikram Sambat and Gregorian.', inputSchema: { type: 'object', properties: { date: { type: 'string', description: 'bs:YYYY-MM-DD or ad:YYYY-MM-DD' } }, required: ['date'] } },
]

type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> }

export function createMcp(store: Store) {
  async function call(slug: string, name: string, args: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case 'get_calendar_info': {
        const today = todayDay()
        const { min, max } = dayRange()
        return {
          organisation: await store.adminOrg(slug),
          today: { bs: formatBs(today), ad: formatAd(today) },
          supportedRange: { from: formatBs(min), to: formatBs(max) },
          dates: 'Use "bs:YYYY-MM-DD" for Bikram Sambat (months 1 Baishakh to 12 Chaitra) or "ad:YYYY-MM-DD". Events are stored by day and shown in both calendars.',
          icons: EVENT_ICONS,
          rules: 'Only this organisation\'s events can change. National days and festivals come from the core calendar and are read-only.',
        }
      }
      case 'list_events': {
        const { min, max } = dayRange()
        const from = args.from === undefined ? min : parseDay(args.from, 'from')
        const to = args.to === undefined ? max : parseDay(args.to, 'to')
        return { events: (await store.listEvents(slug, from, to)).map(toJson) }
      }
      case 'add_events': {
        const events = parseJsonEvents(args.events, 500).map(({ id: _, ...e }) => e)
        return { added: (await store.insertEvents(slug, events)).map(toJson) }
      }
      case 'update_event': {
        const id = String(args.id ?? '')
        const changes = (args.changes ?? {}) as Record<string, unknown>
        if ('id' in changes) throw new HttpError(400, 'id cannot change')
        return { updated: toJson(await store.changeEvent(slug, id, (cur) => parseEvent({ ...eventInput(cur), ...changes }, false))) }
      }
      case 'delete_events': {
        if (!Array.isArray(args.ids)) throw new HttpError(400, 'ids must be a list')
        return { deleted: await store.deleteEvents(slug, args.ids.map(String)) }
      }
      case 'replace_all_events':
        return { dryRun: args.dry_run === true, ...(await store.replaceEvents(slug, parseJsonEvents(args.events), args.dry_run === true)) }
      case 'convert_date': {
        const day = parseDay(args.date, 'date')
        const bs = dayToBs(day)
        return { bs: formatBs(day), ad: formatAd(day), weekday: new Date(Date.UTC(1970, 0, 1 + day)).toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' }), ...(bs && { bsParts: bs }) }
      }
      default:
        throw new HttpError(404, `unknown tool "${name}"`)
    }
  }

  async function handle(slug: string, msg: Rpc): Promise<object | null> {
    const reply = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id ?? null, result })
    switch (msg.method) {
      case 'initialize': {
        const asked = String(msg.params?.protocolVersion ?? '')
        return reply({
          protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'Purnima', version: '1.0.0' },
          instructions: `Manage the calendar of the organisation "${slug}" in the Purnima Nepali calendar. Call get_calendar_info first.`,
        })
      }
      case 'ping':
        return reply({})
      case 'tools/list':
        return reply({ tools: TOOLS })
      case 'tools/call': {
        const name = String(msg.params?.name ?? '')
        try {
          const out = await call(slug, name, (msg.params?.arguments ?? {}) as Record<string, unknown>)
          return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out })
        } catch (e) {
          if (!(e instanceof HttpError)) throw e
          return reply({ isError: true, content: [{ type: 'text', text: JSON.stringify({ error: e.message, ...e.extra }) }] })
        }
      }
      default:
        if (msg.method.startsWith('notifications/')) return null
        return { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32601, message: `method ${msg.method} not found` } }
    }
  }

  return {
    /** One message or a batch; null when every message was a notification (the reply is 202). */
    async handle(slug: string, body: unknown): Promise<object | null> {
      if (Array.isArray(body)) {
        // One after the other, in the order the agent sent them.
        const out: object[] = []
        for (const m of body) {
          const r = await handle(slug, m as Rpc)
          if (r !== null) out.push(r)
        }
        return out.length > 0 ? out : null
      }
      if (typeof body !== 'object' || body === null || typeof (body as Rpc).method !== 'string') {
        return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'invalid request' } }
      }
      return handle(slug, body as Rpc)
    },
  }
}
