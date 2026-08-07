import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";

// A filter proved by the rows it returns. The sort whitelist matters most: a
// bare property lookup would accept any column name and pass a lazier test.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { listUsersPaged } = await import("NextPress/db/queries/users");
const { user } = await import("NextPress/db/schema/auth");

interface Seed {
  id: string;
  name?: string;
  email?: string;
  roleName?: string;
  createdAt?: Date;
}

async function seedUsers(rows: Seed[]): Promise<void> {
  await testDb.insert(user).values(
    rows.map((row, index) => ({
      id: row.id,
      name: row.name ?? row.id,
      email: row.email ?? `${row.id}@test.local`,
      emailVerified: true,
      roleName: row.roleName ?? "admin",
      createdAt: row.createdAt ?? new Date(2026, 0, 1 + index),
    }))
  );
}

beforeEach(truncateAll);
afterAll(closeTestDb);

test("an underscore in the search term is a literal, not a wildcard", async () => {
  await seedUsers([
    { id: "one", name: "a_b" },
    { id: "two", name: "axb" },
  ]);

  const { rows } = await listUsersPaged({ search: "a_b" });
  expect(rows.map((row) => row.name)).toEqual(["a_b"]);
});

test("the search spans name and email, so either finds the row", async () => {
  await seedUsers([
    { id: "one", name: "Ada", email: "lovelace@test.local" },
    { id: "two", name: "Grace", email: "hopper@test.local" },
  ]);

  expect((await listUsersPaged({ search: "Ada" })).rows).toHaveLength(1);
  expect((await listUsersPaged({ search: "hopper" })).rows).toHaveLength(1);
});

test("the search is case insensitive, since nobody types a name the way it was stored", async () => {
  await seedUsers([{ id: "one", name: "Ada" }]);

  expect((await listUsersPaged({ search: "ADA" })).rows).toHaveLength(1);
});

test("the role filter and the search narrow together rather than replacing each other", async () => {
  await seedUsers([
    { id: "one", name: "Ada", roleName: "admin" },
    { id: "two", name: "Ada Two", roleName: "editor" },
    { id: "three", name: "Grace", roleName: "admin" },
  ]);

  const { rows, total } = await listUsersPaged({
    search: "Ada",
    roleName: "admin",
  });

  expect(rows.map((row) => row.id)).toEqual(["one"]);
  expect(total).toBe(1);
});

// `id` is a real column but not in the whitelist, so it catches a whitelist
// swapped for a bare property lookup.
test.each([
  ["name", ["a", "b", "c"]],
  ["email", ["a", "b", "c"]],
  ["nonsense", ["c", "b", "a"]],
  ["id", ["c", "b", "a"]],
])("sorting by %s ascending", async (sortKey, expected) => {
  await seedUsers([
    { id: "a", name: "a", email: "a@test.local", createdAt: new Date(2026, 0, 3) },
    { id: "b", name: "b", email: "b@test.local", createdAt: new Date(2026, 0, 2) },
    { id: "c", name: "c", email: "c@test.local", createdAt: new Date(2026, 0, 1) },
  ]);

  const { rows } = await listUsersPaged({ sortKey, sortDirection: "asc" });
  expect(rows.map((row) => row.id)).toEqual(expected);
});

test("an unknown sort key falls back to newest first", async () => {
  await seedUsers([
    { id: "old", createdAt: new Date(2026, 0, 1) },
    { id: "new", createdAt: new Date(2026, 0, 9) },
  ]);

  const { rows } = await listUsersPaged({ sortKey: "nonsense" });
  expect(rows.map((row) => row.id)).toEqual(["new", "old"]);
});

test("total counts every match, not just the page", async () => {
  await seedUsers(
    Array.from({ length: 25 }, (_, index) => ({ id: `user-${index}` }))
  );

  const { rows, total } = await listUsersPaged({ perPage: 20 });
  expect(rows).toHaveLength(20);
  expect(total).toBe(25);

  const second = await listUsersPaged({ page: 2, perPage: 20 });
  expect(second.rows).toHaveLength(5);
  expect(second.total).toBe(25);
});

test("page zero and a negative perPage clamp rather than producing a negative offset", async () => {
  await seedUsers([{ id: "one" }, { id: "two" }]);

  expect((await listUsersPaged({ page: 0 })).rows).toHaveLength(2);
  expect((await listUsersPaged({ perPage: -5 })).rows).toHaveLength(1);
});

test("no password reaches the list, since a hash has no business in a table", async () => {
  await seedUsers([{ id: "one" }]);

  const { rows } = await listUsersPaged();
  expect(Object.keys(rows[0]).sort()).toEqual([
    "createdAt",
    "email",
    "id",
    "name",
    "roleName",
  ]);
});
