# Calendar coverage

The mobile app bundles the dated corrections in [core.json](core.json) for offline use. A synced calendar of the same or newer edition supersedes those corrections, including withdrawals. Increment `CORE_EDITION` in [the shared API](../../shared/api.ts) when replacing the bundled baseline.

## Calendar labels

| BS years | Basis |
| --- | --- |
| 1970–2066 | Calculated at Kathmandu sunrise |
| 2067–2078 | 4,383 archived daily labels |
| 2079–2083 | 1,826 published daily labels |
| 2084–2090 | Projected at Kathmandu sunrise |

Two calendars differed on 42 labels in their overlapping year, 2079. We used the later series consistently for that year. Where a calendar shifts a printed label, the app preserves the underlying astronomical times. The baseline contains 550 daily label corrections.

The civil date audit covered 44,196 days. The festival list is partial. Calculated festivals do not establish historical or future legal holiday status. Future BS month lengths can change.

## Tithi times

[The generator](../../scripts/tithi-boundaries.py) uses Skyfield 1.55 and the DE440s ephemeris. It solves for each successive 12° of apparent geocentric Moon–Sun longitude difference and rounds to seconds. The app shows the nearest minute in Nepal time, using UTC+05:45 throughout. This does not reconstruct historical clock changes. Future leap seconds are unknown.

[The independent check](../../scripts/check-tithi-boundaries.py) compared 45,300 crossings with the Moshier calculation. The maximum time residual was 5.872 seconds. Published panchang times can differ by several minutes. Tithi intervals alone do not determine puja muhurta or parana. The calendar lists separate Smarta and Vaishnava observances where identified.

Run `bun test` at the repository root and `bun run core:check` in the server directory after changes.
