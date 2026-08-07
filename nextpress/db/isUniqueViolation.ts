// Drizzle wraps the driver error and its message is the SQL text, so this walks
// the cause chain for the SQLSTATE code instead (23505 = unique_violation).
export function isUniqueViolation(error: unknown): boolean {
  for (let current = error; current; current = (current as { cause?: unknown }).cause) {
    if ((current as { code?: string }).code === "23505") return true;
  }
  return false;
}
