import { currentUser } from "NextPress/authentication/currentUser";
import { generateUserContext } from "NextPress/authorization/userContext";
import type { RequestUser } from "./requestStore";

// Separate from requestStore.ts, which stays free of the session and the
// database: importing either there would reach the auth stack from every
// consumer of the store, addons included.
//
// Undefined when signed out, so an anonymous page view costs the session read
// and nothing more.
export async function currentRequestUser(): Promise<RequestUser | undefined> {
  const user = await currentUser();
  return user && generateUserContext(user.userId, user.userRole);
}
