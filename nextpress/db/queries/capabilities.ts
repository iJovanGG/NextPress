import { eq } from "drizzle-orm";
import { db } from "../client";
import { user } from "../schema/auth";

export async function findUserRole(
  userId: string
): Promise<string | undefined> {
  const [row] = await db
    .select({ roleName: user.roleName })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  return row?.roleName ?? undefined;
}

// By email because login has no user id yet. 
export async function findUserRoleByEmail(
  email: string
): Promise<string | undefined> {
  const [row] = await db
    .select({ roleName: user.roleName })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);

  return row?.roleName ?? undefined;
}
