import { bigserial, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Cache-invalidation events between app instances. Written in the same
// transaction as the change they announce; each instance reads the ones after
// the last it saw.
export const outboxEvents = pgTable("outbox_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  instanceId: text("instance_id").notNull(),
  channel: text("channel").notNull(),
  payload: jsonb("payload").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
