/** Demo data: one school with a few BS 2083 events (core comes from core/core.json). Skips if the school exists. */
import { createApp } from './app'
import { parseEvent } from './validate'

const app = createApp({ dbPath: process.env.THITHI_DB ?? './data/thithi.db', adminToken: process.env.THITHI_ADMIN_TOKEN || undefined })
const { store } = app

const { createdAdminToken } = await app.start()
if (createdAdminToken !== undefined) console.log(`super token: ${createdAdminToken}`)

if ((await store.listOrgs()).some((o) => o.slug === 'demo-school')) {
  console.log('demo-school exists: nothing to seed')
} else {
  const { token, joinCode } = await store.createOrg('demo-school', {
    name: 'Demo Secondary School',
    kind: 'school',
    color: '#0e7c66',
    visibility: 'public',
    about: 'A sample school to try the Purnima organisation calendar.',
  })
  await store.insertEvents('demo-school', [
    parseEvent({ title: 'First terminal exams', titleNe: 'प्रथम त्रैमासिक परीक्षा', start: 'bs:2083-04-15', end: 'bs:2083-04-21', icon: 'pencil' }, false),
    parseEvent({ title: 'Winter break', titleNe: 'हिउँदे बिदा', start: 'bs:2083-09-15', end: 'bs:2083-09-29', holiday: true, icon: 'beach' }, false),
    parseEvent({ title: 'Annual sports day', titleNe: 'वार्षिक खेलकुद दिवस', start: 'bs:2083-11-05', icon: 'trophy', color: '#c2410c' }, false),
  ])
  console.log(`demo-school token: ${token}`)
  console.log(`demo-school join code: ${joinCode}`)
}
app.close()
