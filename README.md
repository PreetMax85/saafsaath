# SaafSaath

Clean your neighbourhood, together. Starting in Pune.

Someone with an hour to spare pins "I'm cleaning here now" on the map, and people nearby come and help. Groups can plan bigger drives too. Everyone who shows up earns points, and the city gets a map of the places that keep getting dirty.

<p>
  <img src="docs/visitor.png" width="250" alt="Home page for visitors: an illustrated street with the words Got an hour? Clean a street.">
  <img src="docs/map.png" width="250" alt="Map of Pune with live and planned cleanups, and a panel to join one">
  <img src="docs/result.png" width="250" alt="A finished cleanup: seven bags, three people, before and after pictures">
</p>

The people and cleanups in these pictures are demo data.

## What it does

- **Live cleanups and planned drives.** A live one starts now and lasts up to two hours. A drive can be planned up to six months ahead.
- **Checking in.** The host's phone shows a code, and people type it in when they arrive. The host can also mark people as here, or add someone who has no account.
- **Points and rankings** for people and crews, worked out from time spent, bags and photos. Only verified cleanups count for rankings: two people checked in by code (or hosting) for at least 15 minutes, with a before and an after photo.
- **For hosts:** approve people, change the details, add time, group chat, a waiting list when it's full, and an attendance list to download. A drive can be finished, or its list corrected, for a week afterwards.
- **Dirty spots.** Anyone with an account can report one, and hazardous spots are kept away from volunteers.
- **Hotspots.** Places cleaned again and again, with a file to download for the municipality.
- **Moderation:** reports, blocking, suspensions and hidden content.

## Choices worth knowing about

- **Strangers never see the exact place.** They get a point moved to a grid of about 500 m. The meeting point is only sent to people the host has let in. This is enforced on the server, so it isn't in the page source either.
- **Hosts can't type in points.** They come from check-ins, times and photos, with caps.
- **No scheduled jobs.** Whether a cleanup is upcoming, running or over is worked out from its times whenever it's read.
- **18 and over only,** with safety rules to accept before joining or hosting.

## Known limits

- Updates only appear inside the app. There is no email or push yet, and so no password reset or email verification.
- A check-in code stays the same for the whole cleanup, so friends could pass it on.
- Without a connection, moving between pages fails. Forms and buttons say so and keep what was typed.
- Photos aren't checked for what they show.

## Run it

You need Node 22 or newer. No database to install: without `DATABASE_URL` it uses a local Postgres that runs inside the app and saves to `.data/`.

```bash
npm install
cp .env.example .env     # then set BETTER_AUTH_SECRET
npm run db:migrate
npm run db:seed          # demo people and cleanups
npm run dev
```

Open http://localhost:3000. With `DEMO_MODE=1` the login page has one-tap demo accounts. Leave that off for a real launch, because their password is public.

## Checks

```bash
npm run typecheck
npm run lint
npm test
BASE=http://localhost:3000 npm run e2e   # needs the app running with demo data
```

## How it's built

Next.js, React, TypeScript, Tailwind, Postgres with Drizzle, better-auth and MapLibre with OpenFreeMap tiles.

| Folder | What's in it |
| --- | --- |
| `src/domain` | The rules: points, times, distances. No database, easy to test. |
| `src/server` | Everything that reads or writes data, with all permission and privacy checks |
| `src/app` | Pages, and thin actions that call `src/server` |
| `src/components` | Interface pieces |
| `drizzle` | Database migrations |
| `tests`, `e2e` | Rule and permission tests, and full browser run-throughs |

The app's name is set in one place, `src/lib/brand.ts`.
