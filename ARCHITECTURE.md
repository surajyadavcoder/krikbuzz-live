# Architecture

```mermaid
flowchart LR
  Sim[Ball simulator] -->|1. save| DB[(PostgreSQL)]
  Sim -->|2. broadcast| Hub[WebSocket hub]
  Sim -.->|3. async| LLM[LLM API]
  Hub --> Web[React client]
  Web -->|REST| API[Express API]
  API --> DB
  API --> LLM
```

One Node process serves the API, the WebSocket hub, the simulator and the built client.

## Data model
- `users(id, email, name, password_hash, role)`
- `balls(match_id, seq, data, state, created_at)`, key `(match_id, seq)`. `state` lets the match resume after a restart.
- `predictions(user_id, match_id, game, innings, over, bucket, points)`; the primary key allows one prediction per fan per over.
- `chat(id, match_id, user_id, text, created_at)`

## Reconnect
The client remembers the last `seq` and connects with `since`. The server adds the socket to the room first,
holds new balls in a per-socket buffer, sends the stored balls, then the buffer. A ball is skipped if its
`seq` was already sent, so there are no gaps or duplicates.

## Keeping the AI honest
- Ask: the model only chooses an intent from a fixed list. Code calculates every number from stored balls.
  Without a model, keyword rules choose the intent. Unknown questions are refused.
- Commentary: generated after the ball is broadcast. A line containing a number that is not in the ball data is discarded.
  The check covers digits only, not numbers written as words or other false claims.

## Trade-offs
- One process is simple to run, but rooms and rate limits live in memory, so it cannot be scaled out as is.
- Balls older than one day are deleted to fit a free database.
- If the AI moderator is unavailable, only the word list applies.
- The token is kept in localStorage.

## What breaks first at 100,000 fans
The single Node process: open sockets and sending each ball to all of them. Next steps: several hub
instances with Redis pub/sub, the simulator as its own single process, replay served from a cache
instead of the database (many fans reconnecting at once), and rate limits in Redis.
