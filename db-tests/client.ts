import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "NextPress/db/schema";
import { testDatabaseUrl } from "./setup";
import { purgePageContent } from "NextPress/page-content/pageContentCache";

// One pool per test file. The application's own client reads DATABASE_URL at
// import time and caches on globalThis, so a test that needs the test database
// builds its own rather than trying to redirect that one.

const sql = postgres(testDatabaseUrl(), { max: 4 });

export const testDb = drizzle(sql, { schema });

export const rawTestSql = sql;

// RESTART IDENTITY so a serial id is predictable per test. One statement, so
// Postgres resolves the order itself; CASCADE because pages and media reference
// user with restrict.
export async function truncateAll(): Promise<void> {
  await sql.unsafe(
    `truncate table media, file_uploads, "user", account, session, pages, menu_items, routes, terms, templates,
     site_options, addons, verification, mail_templates, forms, form_submissions, page_element_role_permissions, outbox_events, route_cdn_tags, cdn_purge_actions, system_state restart identity cascade`
  );
  // The ids restart, so a cached page of an earlier test would answer for a new one.
  purgePageContent();
}

// Hides the outbox table, so an insert into it fails. Proves that a write and its event share a transaction.
export async function whileOutboxInsertsFail(run: () => Promise<void>): Promise<void> {
  await sql`alter table outbox_events rename to outbox_events_hidden`;
  try {
    await run();
  } finally {
    await sql`alter table outbox_events_hidden rename to outbox_events`;
  }
}

export async function closeTestDb(): Promise<void> {
  await sql.end();
}

// The uploader every media row needs: media.user_id is a restricted foreign
// key, so a row cannot exist without one.
export async function seedUser(id: string): Promise<string> {
  await sql`
    insert into "user" (id, name, email, email_verified, role_name)
    values (${id}, ${id}, ${`${id}@test.local`}, true, 'admin')
  `;

  return id;
}

// A form saved before the storeSubmission option was removed. The save validator no longer accepts the key.
export async function storeOldStoreSubmissionOff(formId: number): Promise<void> {
  await sql`update forms set options = options || '{"storeSubmission": false}'::jsonb where id = ${formId}`;
}
