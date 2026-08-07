import { currentUser } from "NextPress/authentication/currentUser";

// One role per user: user.roleName is a column, not a join table.
export async function getCurrentUserRole(): Promise<string | undefined> {
  return (await currentUser())?.userRole;
}
