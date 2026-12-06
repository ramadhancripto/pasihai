# PasiHai — Realtime: infrastructure, procedure and verification status (2026-11-28)

## 1. Status in one line

**Instant push (Supabase Realtime) is NOT verified.** The polling fallback **is** verified (unit 19/19; E2E §7b: 4 checks, events within ~4 s for chat and ~15 s for notifications). The app labels the path honestly (`liveUpdates.status()` / `isPolling()`), and nothing in the reports calls polling "realtime".

## 2. Exact reason Realtime cannot run in this environment (evidence)

| Route to a Realtime server | Result here | Evidence |
| --- | --- | --- |
| Docker image `supabase/realtime` from Docker Hub | **Refused by the egress proxy** | `registry-1.docker.io … Forbidden (agent proxy: no rule or network setting allows this host)` (`docs/evidence/round3/realtime-startup-attempt.log`) |
| Same image from AWS ECR (`public.ecr.aws/supabase/realtime`) | Refused | proxy 403 |
| Same image from GHCR (`ghcr.io/supabase/realtime`) | Refused | proxy 403 |
| Build from source (`github.com/supabase/realtime`) | Refused | `CONNECT tunnel failed, response 403` |
| Elixir/Erlang toolchain + Hex dependencies (`hex.pm`, `repo.hex.pm`) | Refused; `apt` has no `elixir` package | proxy `connect_rejected 403` for both hosts |

Everything else the server needs **is in place and verified locally**: Docker CLI and daemon start; Postgres `wal_level=logical` (set by the script, restart required); publication `supabase_realtime` with `chat_messages, notifications, message_reactions` (migration 065); `_realtime`/`realtime` schemas; a WebSocket route in the gateway.

**To unblock:** allow `registry-1.docker.io` (or `ghcr.io`) for this environment (claude.ai → Settings → Capabilities / organisation settings), **or** run the procedure below on any machine with Docker, **or** run the test against the hosted project.

## 3. Dependency inventory

| Dependency | Version / value | Why |
| --- | --- | --- |
| Supabase Realtime server | `supabase/realtime:v2.34.47` (Elixir/Phoenix, OTP) | Broadcasts `postgres_changes` over WebSocket |
| PostgreSQL | 16, `wal_level=logical`, `max_replication_slots ≥ 1`, role with `REPLICATION` | Realtime reads the WAL through a replication slot |
| Publication | `supabase_realtime` containing the 3 tables (065) | Only published tables are streamed |
| RLS | existing policies on those tables | Realtime filters each event by the subscriber's JWT |
| JWT secret | same as GoTrue/PostgREST (`env.sh`) | Realtime verifies the client token |
| Gateway | `/realtime/v1/websocket` → `:4000/socket/websocket` | Path supabase-js uses |
| Client | `@supabase/supabase-js` `channel().on('postgres_changes')`; `src/lib/liveUpdates.js` | Subscribes; falls back to polling when not `SUBSCRIBED` |

## 4. Reproducible startup procedure

```bash
cd scripts/live-stack
./rebuild.sh                      # DB + GoTrue + PostgREST + Storage
./realtime.sh                     # 1st run: sets wal_level=logical → restart Postgres
./realtime.sh                     # 2nd run: publication, schemas, docker run supabase/realtime → :4000
. ./keys.env; SUPABASE_ANON_KEY=$ANON_KEY node ../test-realtime-subscription.mjs
```

## 5. The real subscription test (`scripts/test-realtime-subscription.mjs`)

Three fresh accounts. Exit **0 verified / 1 failed / 2 BLOCKED**. It never falls back to polling.

1. A↔B direct conversation (atomic RPC).
2. B subscribes to `chat_messages` for that conversation → must reach `SUBSCRIBED` from the real server.
3. A inserts a message → B must receive it **by push within 3 s** (latency printed).
4. C (not a participant) subscribes to the same filter → must receive **nothing** (RLS on the stream).
5. **Recovery:** B's socket is disconnected, reconnected, resubscribed → the next message must arrive.

Result in this environment: **BLOCKED (exit 2)** — no server on :4000.

## 6. What is verified vs not

| Capability | Status |
| --- | --- |
| Polling fallback (chat ~4 s, notifications ~15 s), starts/stops correctly, no timer leaks | **Verified** (unit 19/19 incl. 2 regressions; E2E §7b 4/4) |
| Publication + Postgres prerequisites | **Verified** locally |
| Instant push, RLS on the stream, reconnect | **Not verified** — test ready, BLOCKED by infrastructure |
