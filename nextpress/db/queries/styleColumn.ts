// The columns of a table without its style map, for the queries that must not
// load it.
export function withoutStyleColumn<T extends { styleSettings: unknown }>(
  columns: T
): Omit<T, "styleSettings"> {
  const rest: Partial<T> = { ...columns };
  delete rest.styleSettings;
  return rest as Omit<T, "styleSettings">;
}
