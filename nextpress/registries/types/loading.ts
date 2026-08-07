// An addon skipped at load, with the reason. Logged, never thrown.
export interface AddonLoadFailure {
  addonName: string;
  reason: string;
}

// One addon's outcome from a migration pass. Lives here so a client component
// can name the shape without importing the manager, which opens a connection.
export interface AddonMigrationResult {
  addonName: string;
  // "tested": a dry run passed and nothing was applied.
  status: "tested" | "applied" | "skipped" | "failed";
  // Why it was skipped, or what went wrong.
  detail?: string;
}
