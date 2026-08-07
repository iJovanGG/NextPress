import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import type { StoredFormField } from "NextPress/forms/shared/formTypes";
import type { FormOptions } from "NextPress/forms/shared/formOptions";
import { forms, type FormRow } from "../schema/forms";

export interface StoredForm {
  id: number;
  title: string;
  name: string;
  submitLabel: string;
  fields: StoredFormField[];
  options: FormOptions;
  updatedAt: Date;
}

export interface FormInput {
  title: string;
  name: string;
  submitLabel: string;
  fields: StoredFormField[];
  options: FormOptions;
}

// Forms saved before storeSubmission was removed still hold it, and the save validator refuses unknown keys.
function withoutStoreSubmission(options: FormOptions): FormOptions {
  const { storeSubmission: _removed, ...current } = options as FormOptions & { storeSubmission?: unknown };
  return current;
}

function toStoredForm(row: FormRow): StoredForm {
  const { id, title, name, submitLabel, fields, options, updatedAt } = row;
  return { id, title, name, submitLabel, fields, options: withoutStoreSubmission(options), updatedAt };
}

export async function listForms(): Promise<StoredForm[]> {
  const rows = await db.select().from(forms).orderBy(desc(forms.updatedAt), desc(forms.id));
  return rows.map(toStoredForm);
}

export async function listFormsByIds(ids: number[]): Promise<StoredForm[]> {
  if (ids.length === 0) return [];

  const rows = await db.select().from(forms).where(inArray(forms.id, ids));
  return rows.map(toStoredForm);
}

export async function listFormTitles(): Promise<{ id: number; title: string }[]> {
  return db.select({ id: forms.id, title: forms.title }).from(forms).orderBy(asc(forms.title), asc(forms.id));
}

export async function findForm(id: number): Promise<StoredForm | undefined> {
  const [row] = await db.select().from(forms).where(eq(forms.id, id)).limit(1);
  return row && toStoredForm(row);
}

export async function listFormNames(): Promise<string[]> {
  const rows = await db.select({ name: forms.name }).from(forms);
  return rows.map((row) => row.name);
}

export async function findFormByName(name: string): Promise<StoredForm | undefined> {
  const [row] = await db.select().from(forms).where(eq(forms.name, name)).limit(1);
  return row && toStoredForm(row);
}

export async function isFormNameTaken(name: string, exceptId?: number): Promise<boolean> {
  const condition = exceptId === undefined ? eq(forms.name, name) : and(eq(forms.name, name), ne(forms.id, exceptId));
  const [row] = await db.select({ id: forms.id }).from(forms).where(condition).limit(1);
  return row !== undefined;
}

export async function insertForm(input: FormInput, executor: DbExecutor = db): Promise<StoredForm> {
  const [row] = await executor.insert(forms).values(input).returning();
  return toStoredForm(row);
}

export async function replaceForm(
  id: number,
  input: FormInput,
  executor: DbExecutor = db
): Promise<StoredForm | undefined> {
  const [row] = await executor
    .update(forms)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(forms.id, id))
    .returning();
  return row && toStoredForm(row);
}

export async function deleteFormById(id: number, executor: DbExecutor = db): Promise<{ id: number } | undefined> {
  const [deleted] = await executor.delete(forms).where(eq(forms.id, id)).returning({ id: forms.id });
  return deleted;
}
