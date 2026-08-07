import { randomUUID } from "node:crypto";

const INSTANCE_ID = randomUUID();

// A restarted process gets a new ID.
export function getInstanceId(): string {
  return INSTANCE_ID;
}
