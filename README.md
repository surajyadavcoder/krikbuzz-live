# Krikbuzz Live

A real-time cricket match centre: a looping demo match, live scoreboard and ball feed over WebSocket,
over-by-over predictions with a leaderboard, moderated fan chat and "Ask the match".

Live link: https://krikbuzz-live-iyem.onrender.com

## Setup
Needs Node 22.9+ and PostgreSQL.

    npm install
    cp .env.example .env      # fill in the values
    npm run build             # builds the web client
    npm start                 # http://localhost:4000

Client development: `cd client && npm run dev` (proxies to port 4000).
Tests: `TEST_DATABASE_URL=... npm test`. Use a throwaway database, because tests empty its tables.

## Test logins
The accounts are created at startup from `ADMIN_*` and `FAN_*` environment variables.
- Admin: admin@krikbuzz.demo 
- ADMIN_PASSWORD : 147ccf0e518ade12dc9a68b2926f7893
- FAN_EMAIL : fan@krikbuzz.demo
- Fan: fe7eef2ed73f2ff77cf1fb0bdfff8f3f


## Deploy (one web service)
- Build: `npm install && npm run build`
- Start: `npm start`
- Environment: see `.env.example` (`PORT` is set by the host)

## Feature status
| Item | Status |
|---|---|
| M1 auth and roles | Done |
| M2 sequenced balls and scorecard | Done |
| M3 WebSocket and reconnect replay | Done; 50-client test passes locally, not yet measured on a live link |
| M4 predictions and leaderboard | Done |
| M5 chat, rate limit, moderation | Done; AI moderation needs an LLM key, a word list works without it |
| M6 commentary and Ask | Done; AI commentary only while someone is watching and quota allows, otherwise a template line |
| M7 responsive UI | Done (basic) |
| G2 innings summary | Done; highlights computed by code, AI rewords them |
| Bonus: offline scorecard (PWA) | Done |
| Bonus: voice "Ask the match" | Done in browsers with speech recognition |
| G1 Redis fan-out, push notifications | Not done |

## AI usage log
| Tool | Used for |
|---|---|
| Claude | Design, and first version of the backend, client, tests and these documents |

_Add your own changes and reviews here._
