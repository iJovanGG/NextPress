import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, ilike, or } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import { account, user } from "../schema/auth";
import { media } from "../schema/media";
import { pages } from "../schema/pages";
import { escapeLike } from "./slug";

export interface UserSummary {
  id: string;
  name: string;
  email: string;
}

// Capped by the caller: this backs a picker showing a sample, not a directory.
export async function listUsersByRole(
  roleName: string,
  limit: number
): Promise<UserSummary[]> {
  return db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(eq(user.roleName, roleName))
    .orderBy(user.name)
    .limit(limit);
}

export interface UserListing {
  id: string;
  name: string;
  email: string;
  roleName: string;
  createdAt: Date;
}

export interface UserListQuery {
  search?: string;
  roleName?: string;
  sortKey?: string;
  sortDirection?: "asc" | "desc";
  page?: number;
  perPage?: number;
}

const USER_SORT_COLUMNS = {
  name: user.name,
  email: user.email,
  roleName: user.roleName,
  createdAt: user.createdAt,
} as const;

export async function listUsersPaged(
  query: UserListQuery = {}
): Promise<{ rows: UserListing[]; total: number }> {
  const perPage = Math.max(1, query.perPage ?? 20);
  const page = Math.max(1, query.page ?? 1);

  const filters = [];

  if (query.search) {
    const escaped = escapeLike(query.search);
    filters.push(
      or(ilike(user.name, `%${escaped}%`), ilike(user.email, `%${escaped}%`))
    );
  }

  if (query.roleName) filters.push(eq(user.roleName, query.roleName));

  const where = filters.length > 0 ? and(...filters) : undefined;

  const column =
    USER_SORT_COLUMNS[query.sortKey as keyof typeof USER_SORT_COLUMNS] ??
    user.createdAt;
  const direction = query.sortDirection === "asc" ? asc : desc;

  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      roleName: user.roleName,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(where)
    .orderBy(direction(column))
    .limit(perPage)
    .offset((page - 1) * perPage);

  const [counted] = await db.select({ value: count() }).from(user).where(where);

  return { rows, total: counted?.value ?? 0 };
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  roleName: string;
  createdAt: Date;
}

export async function findUserById(
  id: string
): Promise<UserProfile | undefined> {
  const [found] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      roleName: user.roleName,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);

  if (!found) return undefined;

  return {
    id: found.id,
    name: found.name,
    email: found.email,
    roleName: found.roleName,
    createdAt: found.createdAt,
  };
}

export interface UserContact {
  name: string;
  email: string;
}

export async function findUserContactById(
  id: string
): Promise<UserContact | undefined> {
  const [found] = await db
    .select({ name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);

  if (!found) return undefined;

  return { name: found.name, email: found.email };
}

// Just the role, for building a user context: findUserById reads columns this
// has no use for.
export async function findUserRoleById(
  id: string
): Promise<string | undefined> {
  const [row] = await db
    .select({ roleName: user.roleName })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);

  return row?.roleName;
}

export async function findUserByEmail(
  email: string
): Promise<{ id: string } | undefined> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);

  return row;
}

export async function countUsersWithRole(roleName: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(user)
    .where(eq(user.roleName, roleName));

  return row?.value ?? 0;
}

// One transaction: an account row without its user is a login that half-works.
export async function insertUserWithPassword(input: {
  name: string;
  email: string;
  passwordHash: string;
  roleName: string;
}): Promise<string> {
  const id = randomUUID();

  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id,
      name: input.name,
      email: input.email,
      emailVerified: true,
      roleName: input.roleName,
    });

    await tx.insert(account).values({
      id: randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: input.passwordHash,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  return id;
}

export async function updateUserProfile(
  id: string,
  input: { name: string; email: string }
): Promise<void> {
  await db
    .update(user)
    .set({ name: input.name, email: input.email, updatedAt: new Date() })
    .where(eq(user.id, id));
}

export async function updateUserRole(
  id: string,
  roleName: string
): Promise<void> {
  await db
    .update(user)
    .set({ roleName, updatedAt: new Date() })
    .where(eq(user.id, id));
}

export async function findCredentialAccount(
  userId: string
): Promise<{ id: string; password: string | null } | undefined> {
  const [row] = await db
    .select({ id: account.id, password: account.password })
    .from(account)
    .where(
      and(eq(account.userId, userId), eq(account.providerId, "credential"))
    )
    .limit(1);

  return row;
}

export async function updateAccountPassword(
  accountId: string,
  passwordHash: string
): Promise<void> {
  await db
    .update(account)
    .set({ password: passwordHash, updatedAt: new Date() })
    .where(eq(account.id, accountId));
}


export async function deleteUserReassigning(
  id: string,
  inheritorId: string,
  executor: DbExecutor
): Promise<void> {
  await executor.transaction(async (tx) => {
    await tx
      .update(pages)
      .set({ authorId: inheritorId })
      .where(eq(pages.authorId, id));

    await tx
      .update(media)
      .set({ userId: inheritorId })
      .where(eq(media.userId, id));

    await tx.delete(user).where(eq(user.id, id));
  });
}
