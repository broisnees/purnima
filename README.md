<img src="assets/icon.svg" width="64" height="64" alt="">

# Purnima

A Nepali calendar for phones. Bikram Sambat and Gregorian dates side by side, tithi, sunrise and sunset, festivals and public holidays, plus reminders and a daily routine. Tonight's moon runs as a full-screen screensaver, upright or sideways, and as Android's own screen saver. Schools, offices, government bodies and communities can publish their own holidays and events, and people follow them with a join code.

Built with [NitroUI](https://nitro-ui.dev) (React on Hermes, native views on iOS and Android).

## How it works

**Compute locally, correct remotely.** The app computes BS dates, tithis and the standard festivals on the phone, so it opens instantly and works offline. A small server publishes only what the computation can't know:

| Source | Who maintains it | What it carries |
| --- | --- | --- |
| `core` | `server/core/core.json`, changed only by a reviewed commit | BS month lengths for future years, tithi corrections, national events (and replacements for computed festivals) |
| an organisation | the school, office or local body | its holidays and events, its colour and logo |

The phone keeps everything it has synced in MMKV. On launch and when the app comes back to the foreground, it asks for changes in one request (`/v1/sync?c=core:120,my-school:45`). Each source has its own cursor, so the answer only holds rows that changed. An unchanged calendar answers `304` and costs nothing. Failures back off from 5 s up to 30 min, and the app never waits on the network to draw.

Nobody can edit `core` over the API, not even the server's super token. The server reads `core/core.json` at start, checks it (`bun run core:check` lists every problem), and publishes only what changed.

Reminders and routines stay on the phone. The only thing the app downloads is the calendars you follow, and it sends nothing about you.

## Layout

```
src/            the app
  lib/          dates, astronomy, festivals, recurrence (pure TypeScript, no UI)
  state/        local stores: settings, reminders, routines, sync
  screens/      Calendar, Today, Routine, Reminders, Events, Calendars, editors
  ui/           components, gestures, motion
  config.ts     default server and the calendars a fresh install follows
shared/api.ts   the wire contract between app and server
server/         the sync server and admin dashboard (Bun + SQLite)
Modules/        app-local native modules: Alarms, Haptics, Pickers, Pinch, DeepLinks
```

## Run the app

```sh
bun install
bun run ios --release        # or: bun run android --release
```

Point the app at a server in **Settings → Calendars → Server**, or set `DEFAULT_SERVER` in `src/config.ts`. Release builds on Android only allow HTTPS; debug builds also allow plain HTTP for a server on your laptop.

## Publish to the stores

Run `bundle install` with Ruby 3.3 and Bundler. The release scripts use the locked Fastlane version.

```sh
bun run release:ios       # signed archive, uploaded to TestFlight
bun run release:android   # signed .aab, uploaded to Play internal testing as a draft
bundle exec fastlane android artifacts  # APK and AAB for the initial upload
bun run release:apk       # signed .apk in build/release/ to install directly
```

One-time setup:

1. **Apple**: join the Apple Developer Program and create the app in App Store Connect with bundle ID `app.purnima.calendar`. Make an App Store Connect API key (Users and Access → Integrations, role App Manager) and save the `.p8` in `~/.config/purnima/`.
2. **Google**: create the app in Play Console with package `app.purnima.calendar`, turn on Play App Signing, and upload the first `.aab` by hand (`bun run release:android` fails until the app has one). Make a service account with release permissions and save its JSON key in `~/.config/purnima/`.
3. Copy `fastlane/.env.example` to `fastlane/.env` and fill it in.

Keep the original upload key at `~/.config/purnima/purnima-upload.jks`. Restore the ignored `android/keystore.properties` from its backup in that folder. It needs `storeFile` (absolute path), `storePassword`, `keyAlias` and `keyPassword`. Releases require signing credentials. Back up both files securely.

### Android automation

From the repository root on the signing computer, run `java scripts/AndroidSecrets.java` with JDK 17 and GitHub CLI signed in. This validates the local key and overwrites the Actions secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD` in `panelab/purnima`. If present, `~/.config/purnima/play-service-account.json` is uploaded as `PLAY_JSON_BASE64`. Restrict release tags and configure reviewers for the GitHub production environment.

Pull requests and pushes to main run type checks, JVM tests and an emulator test. Android release runs the same checks before building. Choose a destination in GitHub Actions.

- **github** increments the latest stable Git tag's patch and publishes a release with the APK. Pushing a tag such as `v1.2.3` publishes that version directly. Both binaries are available as workflow artifacts.
- **internal** uploads the signed bundle to Google Play internal testing. Use the local draft lane for an app awaiting its initial review.
  Fastlane generates en-GB notes from feature files changed since the last reachable play-build tag (initial baseline v1.0.0). The workflow records the version code and notes in the run summary, saves the notes with the binaries and tags the uploaded commit. Production promotion keeps the tested notes. For the first manual upload use [the initial notes](fastlane/first-release-en-GB.txt).
- **closed** runs from main. Enter the version code of an internal release to promote it to closed testing without rebuilding.
- **production** runs from main. Enter the version code of a tested internal release to promote it without rebuilding.

CI uses the release workflow run number plus one as the version code. Play uploads also check the four standard tracks and increment the highest code if necessary. For local builds, set `VERSION_CODE` and `VERSION_NAME` to override the defaults of code 1 and name 1.0.(code minus one). The Play lane treats the requested code as a minimum.

`ios/NitroUI/PrivacyInfo.xcprivacy` is the App Store privacy manifest. Release builds drop the Info.plist keys that only the NitroUI dev server needs (local network, Bonjour).

## Run the server

See [server/README.md](server/README.md). The short version:

```sh
cd server
bun install
bun run seed      # demo school, prints the admin tokens and a join code
bun run start     # http://localhost:8787, dashboard at /admin
```

## Ask an AI assistant

Add `https://purnima.safis.fyi/mcp/public` as a custom connector (a remote MCP server) in Claude or any assistant that supports MCP. No account or key. Then ask "when is the next Dashain?", "what is today's tithi?" or "convert 15 Poush 2083 to AD".

## For schools, offices and government bodies

1. The server's admin creates your organisation and hands you an **admin token** and a **join code**.
2. Sign in at `/admin` with the token. Paste your website and the name, logo, colour and type fill in on their own.
3. Add events the way that suits you:
   - **Calendar:** click a day, or drag across days for a break or an exam week.
   - **JSON:** the whole calendar as one editable list, with a dry run that shows what would be added, changed and removed.
   - **Photo or PDF:** drop the calendar you already printed and review what Claude read from it before anything is saved. Needs a Claude credential on the server: `ant auth login` (or set `ANTHROPIC_API_KEY`).
   - **An AI assistant:** connect any MCP client to `/mcp` with your admin token. `/llms.txt` explains the API to agents.
4. Set **Your week** in the profile: the day the week starts on and up to three weekly holidays (Saturday and Sunday for an office, for example).
5. Share the join code. People enter it in **Settings → Calendars**. Public organisations also show up in the in-app directory.

Your events appear in the month grid in your colour, holidays in red, with your icon and name on the day card. People who follow you can switch their grid to your week in Settings.

Links open the app and ask before they follow anything:

| Link | Opens |
| --- | --- |
| `purnima://follow/<slug>` or `https://purnima.safis.fyi/follow/<slug>` | a public calendar |
| `purnima://join/<code>` or `https://purnima.safis.fyi/join/<code>` | a hidden calendar, by its join code |
| `purnima://i/<invite>` or `https://purnima.safis.fyi/i/<invite>` | a one-time invite |

The web links go straight into the app on Android. On iOS they open a page with an "Open in Purnima" button.

## Routines

The Routine tab is a daily checklist and journal. Each day lists what I plan to do: things that repeat on chosen weekdays (gym at 6 on Monday, Wednesday and Friday), things for any time of the day, and one-offs for just today. I tick them off as I go and write a few lines about the day underneath. Ticks and the journal are kept per day on the phone, and the week strip shows how much got done each day. A timed item can notify when it starts, using the same native alarm engine as reminders. Routines also show on the calendar's day card and on the Today view.

## Licence

The code is open source. The bundled fonts (DM Sans) and icons (Tabler) keep their own licences in `src/assets`.
