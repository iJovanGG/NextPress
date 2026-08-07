import type { DbExecutor } from "NextPress/db/client";
import { recordOutboxEvent } from "NextPress/sync/outboxRecord";

export const PLUGIN_CHANGED_CHANNEL = "pluginChanged";
export const THEME_CHANGED_CHANNEL = "themeChanged";
export const PLUGIN_DELETED_CHANNEL = "pluginDeleted";
export const THEME_DELETED_CHANNEL = "themeDeleted";

export interface AddonChangedPayload {
  name: string;
}

// Records the change in the transaction of the addon write. The other pods read
// the version from the database, so the event names the addon only.
export type RecordChange = (tx: DbExecutor, name: string) => Promise<void>;

export const recordPluginChange: RecordChange = async (tx, name) => {
  const payload: AddonChangedPayload = { name };
  await recordOutboxEvent(tx, PLUGIN_CHANGED_CHANNEL, payload);
};

export const recordThemeChange: RecordChange = async (tx, name) => {
  const payload: AddonChangedPayload = { name };
  await recordOutboxEvent(tx, THEME_CHANGED_CHANNEL, payload);
};

// A delete is its own event: "no record" cannot tell a deleted addon from a
// shipped addon that nobody activated, so a pod cannot infer it from a change.
export const recordPluginDeleted: RecordChange = async (tx, name) => {
  const payload: AddonChangedPayload = { name };
  await recordOutboxEvent(tx, PLUGIN_DELETED_CHANNEL, payload);
};

export const recordThemeDeleted: RecordChange = async (tx, name) => {
  const payload: AddonChangedPayload = { name };
  await recordOutboxEvent(tx, THEME_DELETED_CHANNEL, payload);
};
