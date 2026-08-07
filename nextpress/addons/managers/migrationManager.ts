import { existsSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db, type DbExecutor } from "NextPress/db/client";
import { errorText } from "NextPress/addons/errorText";
import { resolveWithinDir } from "NextPress/addons/managers/diskManager";
import type { AddonType } from "NextPress/addons/types";
import type { AddonMigrationResult } from "NextPress/registries/types/loading";

// Applies addon-owned migrations. Invoked by an event, never by a render.

export type { AddonMigrationResult };

// Arbitrary but fixed -- pg only compares the number.
const ADVISORY_LOCK_KEY = 0x6e78_7072; // "nxpr"

// Per addon: Drizzle compares against the single newest migration record, so one shared
// table would let a new addon permanently mask another's older migrations.
export function migrationsTableFor(type: AddonType, name: string): string {
  return `__drizzle_migrations_${type}_${name.replace(/[^a-zA-Z0-9_]/g, "_")}`;
}

// Drizzle never globs -- it reads meta/_journal.json and throws if absent.
// Checking here reports a skip with the cause instead of throwing.
function migrationFolderIssue(folder: string): string | undefined {
  if (!existsSync(folder)) return "migrations folder not found";
  if (!existsSync(path.join(folder, "meta", "_journal.json"))) {
    return "no meta/_journal.json -- run `drizzle-kit generate` in the addon";
  }
  return undefined;
}

type MigrationConfig = Parameters<typeof migrate>[1];

class RollbackSignal extends Error {}

// migrate() as if tx were the database. migrate() opens its own transaction
// through session.transaction, which would begin one on another connection;
// sent to tx.transaction, it becomes a savepoint in this one.
function migrateIn(tx: DbExecutor, config: MigrationConfig): Promise<void> {
  const { dialect, session } = tx as unknown as { dialect: unknown; session: object };
  const nested = Object.assign(Object.create(session), {
    transaction: (run: Parameters<DbExecutor["transaction"]>[0]) => tx.transaction(run),
  });
  return migrate({ dialect, session: nested } as unknown as typeof db, config);
}

// Locked because Drizzle reads the newest applied migration before it applies, so two
// concurrent activations would run the same DDL twice. A transaction lock: a
// session lock taken through the pool can be released on another connection.
// Inside a caller's transaction the lock lasts until that transaction ends.
function withMigrationLock<T>(run: (tx: DbExecutor) => Promise<T>, executor: DbExecutor = db): Promise<T> {
  return executor.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`);
    return run(tx);
  });
}

// Runs the pending migrations in a savepoint that always rolls back, so the DDL
// and the migrations table are both undone.
async function dryRun(tx: DbExecutor, config: MigrationConfig): Promise<string | undefined> {
  try {
    await tx.transaction(async (savepoint) => {
      await migrateIn(savepoint, config);
      throw new RollbackSignal();
    });
  } catch (error) {
    if (error instanceof RollbackSignal) return undefined;
    return errorText(error);
  }
  return undefined;
}

// The config, or why there is nothing to run.
function configFor(
  type: AddonType,
  name: string,
  addonDir: string,
  declared: string
): MigrationConfig | AddonMigrationResult {
  const folder = resolveWithinDir(addonDir, declared);
  if (!folder) {
    return {
      addonName: name,
      status: "failed",
      detail: `migrations path escapes the addon folder: ${declared}`,
    };
  }

  const issue = migrationFolderIssue(folder);
  if (issue) return { addonName: name, status: "skipped", detail: issue };

  return {
    migrationsFolder: folder,
    migrationsSchema: "drizzle",
    migrationsTable: migrationsTableFor(type, name),
  };
}

function isResult(value: MigrationConfig | AddonMigrationResult): value is AddonMigrationResult {
  return "status" in value;
}

// Tests the pending migrations and changes nothing.
export async function testMigrations(
  type: AddonType,
  name: string,
  addonDir: string,
  declared: string
): Promise<AddonMigrationResult> {
  const config = configFor(type, name, addonDir, declared);
  if (isResult(config)) return config;

  const error = await withMigrationLock((tx) => dryRun(tx, config));
  return error
    ? { addonName: name, status: "failed", detail: error }
    : { addonName: name, status: "tested" };
}

// Applies the pending migrations, but only after a dry run passes, so a failing
// migration leaves the database as it was.
export async function migrateAddon(
  type: AddonType,
  name: string,
  addonDir: string,
  declared: string,
  executor?: DbExecutor
): Promise<AddonMigrationResult> {
  const config = configFor(type, name, addonDir, declared);
  if (isResult(config)) return config;

  return withMigrationLock(async (tx) => {
    const error = await dryRun(tx, config);
    if (error) return { addonName: name, status: "failed", detail: error };

    // In a savepoint too, so a failure leaves the transaction usable.
    try {
      await tx.transaction((savepoint) => migrateIn(savepoint, config));
      return { addonName: name, status: "applied" };
    } catch (error) {
      return { addonName: name, status: "failed", detail: errorText(error) };
    }
  }, executor);
}
