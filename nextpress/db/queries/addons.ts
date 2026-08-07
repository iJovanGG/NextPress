import { and, eq, isNotNull, isNull, ne } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import {
  addons,
  type Addon,
  type AddonStatus,
  type AddonType,
} from "../schema/addons";

// The manifest fields the database keeps, so a missing addon can still be listed.
export interface ManifestFields {
  nameLabel?: string;
  description?: string;
  version?: string;
}

export interface InstalledAddon {
  name: string;
  type: AddonType;
  nameLabel: string | null;
  description: string | null;
  version: string | null;
  status: AddonStatus;
  addedDate: Date;
}

// The row of a shipped addon: its folder is in the image, so it has no download.
const shipped = isNull(addons.downloadLocation);

function toInstalledAddon(row: Addon): InstalledAddon {
  return {
    name: row.name,
    type: row.type,
    nameLabel: row.nameLabel,
    description: row.description,
    version: row.version,
    status: row.status,
    addedDate: row.addedDate,
  };
}

export async function findAddon(
  name: string,
  type: AddonType
): Promise<InstalledAddon | undefined> {
  const [row] = await db
    .select()
    .from(addons)
    .where(and(eq(addons.name, name), eq(addons.type, type), shipped))
    .limit(1);

  return row && toInstalledAddon(row);
}

// The row an action on a name acts on: the active one, else the one whose
// version is the folder's, else the shipped one. A shipped row owns its
// version, so an uploaded zip of the same version does not take it over.
export async function findCurrentAddon(
  name: string,
  type: AddonType,
  diskVersion?: string
): Promise<InstalledAddon | undefined> {
  const rows = await db
    .select()
    .from(addons)
    .where(and(eq(addons.name, name), eq(addons.type, type)));

  const row =
    rows.find((candidate) => candidate.status === "active") ??
    rowOfVersion(rows, diskVersion) ??
    rows.find((candidate) => candidate.downloadLocation === null);

  return row && toInstalledAddon(row);
}

function rowOfVersion(rows: Addon[], version: string | undefined): Addon | undefined {
  if (version === undefined) return undefined;

  const ofVersion = rows.filter((row) => row.version === version);
  return ofVersion.find((row) => row.downloadLocation === null) ?? ofVersion[0];
}

export async function listInstalledAddons(type: AddonType): Promise<InstalledAddon[]> {
  const rows = await db.select().from(addons).where(and(eq(addons.type, type), shipped));
  return rows.map(toInstalledAddon);
}

export async function listActiveAddons(): Promise<InstalledAddon[]> {
  const rows = await db.select().from(addons).where(eq(addons.status, "active"));
  return rows.map(toInstalledAddon);
}

export async function findActiveTheme(): Promise<InstalledAddon | undefined> {
  const [row] = await db
    .select()
    .from(addons)
    .where(and(eq(addons.type, "theme"), eq(addons.status, "active")))
    .limit(1);

  return row && toInstalledAddon(row);
}

// The row of the folder's version becomes the one active row of the name: a
// shipped row is inserted when none exists, an uploaded row already exists.
export async function upsertActiveAddon(
  name: string,
  type: AddonType,
  fields: ManifestFields,
  executor: DbExecutor = db
): Promise<void> {
  const sameName = and(eq(addons.name, name), eq(addons.type, type));
  const rows = await executor.select().from(addons).where(sameName);
  const target = rowOfVersion(rows, fields.version);

  if (target && target.downloadLocation !== null) {
    await executor
      .update(addons)
      .set({ status: "inactive" })
      .where(and(sameName, eq(addons.status, "active"), ne(addons.id, target.id)));
    await executor.update(addons).set({ status: "active" }).where(eq(addons.id, target.id));
    return;
  }

  await executor
    .update(addons)
    .set({ status: "inactive" })
    .where(and(sameName, eq(addons.status, "active"), uploaded));

  await executor
    .insert(addons)
    .values({ name, type, ...fields, status: "active" })
    .onConflictDoUpdate({
      target: [addons.type, addons.name],
      targetWhere: shipped,
      set: { ...fields, status: "active" },
    });
}

// Every addon of the type that has a row, once per name.
export async function listAddonNames(type: AddonType): Promise<string[]> {
  const rows = await db
    .selectDistinct({ name: addons.name })
    .from(addons)
    .where(eq(addons.type, type));

  return rows.map((row) => row.name);
}

// Whichever row of the name is active, shipped or uploaded.
export async function deactivateAddon(
  name: string,
  type: AddonType,
  executor: DbExecutor = db
): Promise<void> {
  await executor
    .update(addons)
    .set({ status: "inactive" })
    .where(and(eq(addons.name, name), eq(addons.type, type), eq(addons.status, "active")));
}

// The active row, shipped or uploaded.
export async function updateActiveManifestFields(
  name: string,
  type: AddonType,
  fields: ManifestFields
): Promise<void> {
  await db
    .update(addons)
    .set(fields)
    .where(and(eq(addons.name, name), eq(addons.type, type), eq(addons.status, "active")));
}

export async function updateShippedManifestFields(
  name: string,
  type: AddonType,
  fields: ManifestFields
): Promise<void> {
  await db
    .update(addons)
    .set(fields)
    .where(and(eq(addons.name, name), eq(addons.type, type), shipped));
}

// The status of every record of the name, shipped and uploaded.
export async function listAddonStatuses(name: string, type: AddonType): Promise<AddonStatus[]> {
  const records = await db
    .select({ status: addons.status })
    .from(addons)
    .where(and(eq(addons.name, name), eq(addons.type, type)));

  return records.map((record) => record.status);
}

// Locks the records of the name until the transaction ends, so an activation on
// another pod waits for the delete.
export async function lockAddonStatuses(
  name: string,
  type: AddonType,
  executor: DbExecutor
): Promise<AddonStatus[]> {
  const records = await executor
    .select({ status: addons.status })
    .from(addons)
    .where(and(eq(addons.name, name), eq(addons.type, type)))
    .for("update");

  return records.map((record) => record.status);
}

// Every record of the name, shipped and uploaded. Returns the zip keys of the
// uploaded ones, for the caller to delete from storage.
export async function deleteAddonRecords(
  name: string,
  type: AddonType,
  executor: DbExecutor = db
): Promise<string[]> {
  const deleted = await executor
    .delete(addons)
    .where(and(eq(addons.name, name), eq(addons.type, type)))
    .returning({ downloadLocation: addons.downloadLocation });

  return deleted
    .map((record) => record.downloadLocation)
    .filter((location): location is string => location !== null);
}

// An uploaded addon: one version of it, stored as a zip in the addon bucket.
export interface UploadedAddon {
  id: number;
  name: string;
  type: AddonType;
  nameLabel: string | null;
  description: string | null;
  version: string;
  sha: string;
  downloadLocation: string;
  status: AddonStatus;
  addedDate: Date;
}

export interface NewUploadedAddon {
  name: string;
  type: AddonType;
  nameLabel: string;
  description?: string;
  version: string;
  sha: string;
  downloadLocation: string;
}

function toUploadedAddon(row: Addon): UploadedAddon {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    nameLabel: row.nameLabel,
    description: row.description,
    version: row.version!,
    sha: row.sha!,
    downloadLocation: row.downloadLocation!,
    status: row.status,
    addedDate: row.addedDate,
  };
}

const uploaded = isNotNull(addons.downloadLocation);

export async function findUploadedAddon(
  type: AddonType,
  name: string,
  version: string
): Promise<UploadedAddon | undefined> {
  const [row] = await db
    .select()
    .from(addons)
    .where(
      and(eq(addons.type, type), eq(addons.name, name), eq(addons.version, version), uploaded)
    )
    .limit(1);

  return row && toUploadedAddon(row);
}

export async function listUploadedAddons(type: AddonType): Promise<UploadedAddon[]> {
  const rows = await db
    .select()
    .from(addons)
    .where(and(eq(addons.type, type), uploaded));

  return rows.map(toUploadedAddon);
}

export async function listActiveUploadedAddons(type: AddonType): Promise<UploadedAddon[]> {
  const rows = await db
    .select()
    .from(addons)
    .where(and(eq(addons.type, type), uploaded, eq(addons.status, "active")));

  return rows.map(toUploadedAddon);
}

// Inactive: an uploaded version is stored, not activated.
export async function insertUploadedAddon(input: NewUploadedAddon): Promise<UploadedAddon> {
  const [row] = await db
    .insert(addons)
    .values({ ...input, status: "inactive" })
    .returning();

  return toUploadedAddon(row);
}

// An override of one stored version: the zip and the text it carries change.
export async function updateUploadedAddon(
  id: number,
  input: Pick<NewUploadedAddon, "nameLabel" | "description" | "sha" | "downloadLocation">
): Promise<UploadedAddon> {
  const [row] = await db
    .update(addons)
    .set({ ...input, description: input.description ?? null })
    .where(eq(addons.id, id))
    .returning();

  return toUploadedAddon(row);
}
