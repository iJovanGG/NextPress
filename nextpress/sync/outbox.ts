import { isMultiInstance } from "NextPress/config/runtime";
import {
  OUTBOX_WAKE_UP_CHANNEL,
  getNewestOutboxEventId,
  listOutboxEventsAfter,
} from "NextPress/db/queries/outboxEvents";
import { getInstanceId } from "./instanceId";
import {
  PLUGIN_CHANGED_CHANNEL,
  PLUGIN_DELETED_CHANNEL,
  THEME_CHANGED_CHANNEL,
  THEME_DELETED_CHANNEL,
} from "NextPress/addons/addonChangeEvent";
import {
  applyPluginChangedPayload,
  applyPluginDeletedPayload,
  applyThemeChangedPayload,
  applyThemeDeletedPayload,
  resyncPlugins,
  resyncThemes,
} from "NextPress/addons/addonReconciler";
import {
  ELEMENT_PERMISSIONS_CHANNEL,
  applyElementPermissionsPayload,
  resyncElementPermissions,
} from "NextPress/authorization/elementPermissionsNotify";
import {
  MAIL_TEMPLATE_INVALIDATE_CHANNEL,
  applyMailTemplateInvalidationPayload,
  resyncMailTemplates,
} from "NextPress/mail/mailInvalidationNotify";
import {
  UPLOAD_CONFIRMATION_CHANNEL,
  applyUploadConfirmationPayload,
} from "NextPress/uploads/uploadConfirmationNotify";
import {
  MENU_INVALIDATE_CHANNEL,
  applyMenuInvalidationPayload,
  resyncMenus,
} from "NextPress/menus/menuInvalidationNotify";
import {
  SESSION_INVALIDATE_CHANNEL,
  applySessionInvalidationPayload,
  resyncSessions,
} from "NextPress/authentication/sessionNotify";
import {
  SITE_OPTIONS_INVALIDATE_CHANNEL,
  applySiteOptionsInvalidationPayload,
  resyncSiteOptions,
} from "NextPress/site-options/siteOptionsNotify";
import { FORM_INVALIDATE_CHANNEL, applyFormInvalidationPayload, resyncForms } from "NextPress/forms/server/formChanges";
import { CRON_WAKE_CHANNEL, applyCronWakePayload, resyncCronJobs } from "NextPress/cron/cronWakeNotify";
import { PAGE_CONTENT_INVALIDATE_CHANNEL } from "NextPress/page-content/pageContentNotify";
import { purgePageContent } from "NextPress/page-content/pageContentCache";

// Reads the events other instances recorded and applies them to this
// instance's memory. See db/queries/outboxEvents.ts for the write side.

const POLL_INTERVAL_MS = 10_000;
const RESYNC_AFTER_MS = 3 * 60_000;
const BATCH_SIZE = 100;

interface Channel {
  apply: (payload: unknown) => void | Promise<void>;
  resync?: () => void | Promise<void>;
}

const CHANNELS: Record<string, Channel> = {
  [PLUGIN_CHANGED_CHANNEL]: {
    apply: applyPluginChangedPayload,
    resync: resyncPlugins,
  },
  [THEME_CHANGED_CHANNEL]: {
    apply: applyThemeChangedPayload,
    resync: resyncThemes,
  },
  [PLUGIN_DELETED_CHANNEL]: {
    apply: applyPluginDeletedPayload,
  },
  [THEME_DELETED_CHANNEL]: {
    apply: applyThemeDeletedPayload,
  },
  [ELEMENT_PERMISSIONS_CHANNEL]: {
    apply: applyElementPermissionsPayload,
    resync: resyncElementPermissions,
  },
  [MAIL_TEMPLATE_INVALIDATE_CHANNEL]: {
    apply: applyMailTemplateInvalidationPayload,
    resync: resyncMailTemplates,
  },
  [UPLOAD_CONFIRMATION_CHANNEL]: {
    apply: applyUploadConfirmationPayload,
  },
  [MENU_INVALIDATE_CHANNEL]: {
    apply: applyMenuInvalidationPayload,
    resync: resyncMenus,
  },
  [FORM_INVALIDATE_CHANNEL]: {
    apply: applyFormInvalidationPayload,
    resync: resyncForms,
  },
  [PAGE_CONTENT_INVALIDATE_CHANNEL]: {
    apply: purgePageContent,
    resync: purgePageContent,
  },
  [SITE_OPTIONS_INVALIDATE_CHANNEL]: {
    apply: applySiteOptionsInvalidationPayload,
    resync: resyncSiteOptions,
  },
  [SESSION_INVALIDATE_CHANNEL]: {
    apply: applySessionInvalidationPayload,
    resync: resyncSessions,
  },
  [CRON_WAKE_CHANNEL]: {
    apply: applyCronWakePayload,
    resync: resyncCronJobs,
  },
};

let lastSeenId = 0;
let lastSuccessfulDrainAt = Date.now();
let running: Promise<void> | null = null;
let runAgain = false;
let resyncWanted = false;

async function readNewEvents(): Promise<void> {
  const ownId = getInstanceId();

  for (;;) {
    const events = await listOutboxEventsAfter(lastSeenId, BATCH_SIZE);

    for (const event of events) {
      if (event.instanceId !== ownId) {
        const channel = CHANNELS[event.channel];
        if (channel) await channel.apply(event.payload);
        else console.warn(`[nextpress] outbox event ${event.id} has an unknown channel "${event.channel}"`);
      }
      lastSeenId = event.id;
    }

    if (events.length < BATCH_SIZE) return;
  }
}

async function resyncAll(): Promise<void> {
  const newest = await getNewestOutboxEventId();
  for (const channel of Object.values(CHANNELS)) await channel.resync?.();

  lastSeenId = Math.max(lastSeenId, newest);
}

async function runReads(): Promise<void> {
  try {
    do {
      runAgain = false;
      if (resyncWanted) {
        resyncWanted = false;
        await resyncAll();
      }
      await readNewEvents();
    } while (runAgain);
    lastSuccessfulDrainAt = Date.now();
  } catch (cause) {
    console.warn(`[nextpress] outbox drain failed: ${cause}`);
  } finally {
    running = null;
  }
}

// One read or resync at a time; a call during one asks for another pass, so an
// event that commits mid-read is not missed. Never rejects: the failure is
// logged and the next trigger tries again.
export function drainOutbox(): Promise<void> {
  if (running) {
    runAgain = true;
    return running;
  }

  running = runReads();
  return running;
}

// A drain that has not completed for 3 minutes may have missed events for
// good, so everything is reloaded instead of read.
export async function pollOutbox(now: number): Promise<void> {
  if (now - lastSuccessfulDrainAt > RESYNC_AFTER_MS) resyncWanted = true;

  await drainOutbox();
}

// Call before the caches are first loaded: an event that commits after this
// point is applied, one before it is already in what the load reads.
export async function startOutbox(): Promise<void> {
  if (!isMultiInstance()) return;

  const { rawSql } = await import("NextPress/db/client");
  lastSeenId = await getNewestOutboxEventId();
  lastSuccessfulDrainAt = Date.now();

  await rawSql().listen(OUTBOX_WAKE_UP_CHANNEL, () => void drainOutbox(), () => void drainOutbox());

  setInterval(() => void pollOutbox(Date.now()), POLL_INTERVAL_MS).unref();
}
