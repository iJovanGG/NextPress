# 2. Database migrations

This guide adds a database table to the `notes` plugin. A plugin uses Drizzle ORM, like core. You write the table in TypeScript, and Drizzle makes the SQL migration from it. NextPress applies the migration when an admin activates the plugin.

## 1. Write the table

Make the file `src/db/schema.ts`:

```ts
import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const notesEntries = pgTable("notes_entries", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type NoteEntry = typeof notesEntries.$inferSelect;
```

All plugins and core use one database. Put the plugin name at the start of each table name, for example `notes_entries`. Then two plugins cannot use the same table name.

## 2. Configure Drizzle

Make the file `src/db/drizzle.config.ts`:

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./schema.ts",
  out: "./migrations",
  dialect: "postgresql",
});
```

## 3. Make the migration

Run this command in the folder `src/db`:

```bash
npx drizzle-kit generate --name=create_notes
```

The command compares `schema.ts` with the migrations that exist, and writes the difference as a new migration. It does not connect to the database. The output is:

```
1 tables
notes_entries 4 columns 0 indexes 0 fks

[✓] Your SQL migration file ➜ migrations\0000_create_notes.sql 🚀
```

The file `migrations/0000_create_notes.sql` contains:

```sql
CREATE TABLE "notes_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
```

Always use `--name`, so that each migration has a clear name. Never change or rename a migration after an install applied it.

## 4. Declare the migrations

Make the file `src/db/manifest.json`. It is a fragment of the manifest:

```json
{
  "migrations": "migrations"
}
```

The path is relative to the fragment, so it points to `src/db/migrations`.

## 5. Write the queries

Make the file `src/db/queries.ts`:

```ts
import { db, desc } from "nextpress/exports";
import { notesEntries } from "./schema";

export interface Note {
  id: number;
  title: string;
  body: string;
  createdAt: Date;
}

export async function listNotes(): Promise<Note[]> {
  return db
    .select({
      id: notesEntries.id,
      title: notesEntries.title,
      body: notesEntries.body,
      createdAt: notesEntries.createdAt,
    })
    .from(notesEntries)
    .orderBy(desc(notesEntries.createdAt));
}

export async function createNote(title: string, body: string): Promise<void> {
  await db.insert(notesEntries).values({ title, body });
}
```

Import `db` and the query operators (`eq`, `desc`, `and` and the others) from `nextpress/exports`, not from `drizzle-orm`. The plugin then uses the database connection of the app.

## 6. Apply the migration

1. Compile the plugin:

   ```bash
   npx nextpress compile notes
   ```

   The output includes `migrations: db/migrations`.

2. On the plugins page, click **Deactivate** for **Notes**.
3. Click **Activate**.

NextPress applies migrations **only during an activation**. **Reload** does not apply them. If a migration fails, the activation fails, and the database does not change.

## What else to know

- Each plugin has its own record of applied migrations, so the migrations of two plugins cannot mix.
- A deactivation or a delete of the plugin does not remove its tables or its data.
- To change the table later, change `schema.ts` and run `npx drizzle-kit generate --name=<what changed>` again. Then compile, deactivate and activate.

Next: [3. Admin pages](3-admin-pages.md)
