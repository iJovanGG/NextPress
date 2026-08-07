# An outbox table for messages between instances

Each instance keeps caches in its own memory. When an admin saves a change on one instance, the other instances must clear or reload their copy. Each message is a row in the `outbox_events` table, written in the same transaction as the change. Each instance reads the rows that it did not apply yet.

## Considered Options

- **Postgres LISTEN/NOTIFY only.** This was the first form. It delivers a message at most once. A dropped connection, a failed NOTIFY call after the commit, or a half-open connection loses the message. Some caches have no expiry time, so a lost message left old layouts and old element permissions until a restart.
- **Redis or another message service.** Not used, so that an install has fewer moving parts. Redis can come later as an optional addition.

## Consequences

- An instance reads new rows on three triggers: a NOTIFY wake-up, a poll every 10 seconds, and a reconnect of the listener.
- If an instance cannot read for more than 3 minutes, it clears all its caches (a full resync).
- All of this runs only when `NEXTPRESS_MULTI_INSTANCE=1`.
