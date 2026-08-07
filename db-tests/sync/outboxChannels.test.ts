import { afterAll, beforeEach, expect, test, vi } from "vitest";
import postgres from "postgres";
import { closeTestDb, rawTestSql, seedUser, testDb, truncateAll } from "../client";
import { testDatabaseUrl } from "../setup";

// Instance A writes through the real save path; the mocked instance ID then
// switches to B, whose caches the drain must change. Both "instances" share
// one process, so a test first changes the stored data without an event and
// reads it, to put a stale copy in the cache that only the drain can purge.
const listener = postgres(testDatabaseUrl(), { max: 1 });

const world = vi.hoisted(() => ({ instance: "A", multi: true, failInsert: false, cookie: "", getSession: vi.fn() }));

// Stands in for the HMAC, so a cache key is predictable without a secret.
const signed = (token: string) => `${token}.sig(${token})`;

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
  rawSql: () => listener,
}));
vi.mock("NextPress/db/queries/outboxEvents", async (importActual) => {
  const actual = await importActual<typeof import("NextPress/db/queries/outboxEvents")>();
  return {
    ...actual,
    insertOutboxEvent: (...args: Parameters<typeof actual.insertOutboxEvent>) => {
      if (world.failInsert) throw new Error("event insert failed");
      return actual.insertOutboxEvent(...args);
    },
  };
});
vi.mock("NextPress/sync/instanceId", () => ({ getInstanceId: () => world.instance }));
vi.mock("NextPress/config/runtime", () => ({ isMultiInstance: () => world.multi }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageMenus: async () => true,
}));
vi.mock("NextPress/media/config", () => ({
  publicUrl: (key: string) => `https://cdn.test/${key}`,
}));
vi.mock("NextPress/media/storage", () => ({
  putObject: async () => {},
  deleteObject: async () => {},
  deleteUploadFolder: async () => {},
}));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: "admin", userRole: "admin" }),
}));
vi.mock("NextPress/authorization/roles", () => ({
  getCurrentUserRole: async () => "admin",
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("better-auth/cookies", () => ({ getSessionCookie: () => world.cookie }));
vi.mock("better-auth/crypto", () => ({ makeSignature: async (token: string) => `sig(${token})` }));
vi.mock("NextPress/authentication/config", () => ({ authConfig: () => ({ secret: "s", baseUrl: "http://localhost" }) }));
vi.mock("NextPress/authentication/auth", () => ({
  auth: { api: { getSession: (...args: unknown[]) => world.getSession(...args) } },
}));

const { saveMenu } = await import("../../app/cpanel/(panel)/menus/actions");
const { replaceMenu } = await import("NextPress/db/queries/menus");
const { getMenu } = await import("NextPress/menus/getMenu");
const { purgeMenus } = await import("NextPress/menus/menuCache");
const { saveMailTemplateEdit, resetMailTemplateEdit } = await import("NextPress/mail/mailTemplateEdits");
const { getMailTemplate, purgeMailTemplates } = await import("NextPress/mail/mailCache");
const { findMailTemplate, upsertMailTemplate } = await import("NextPress/db/queries/mailTemplates");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");
const { testAddon } = await import("../../tests/helpers/testAddon");
const { getSiteOption, updateSiteOptions, deleteSiteOptions, deleteFromCache } = await import(
  "NextPress/site-options/siteOptionsCache"
);
const { upsertSiteOptions, findSiteOption } = await import("NextPress/db/queries/siteOptions");
const { getCachedSession, invalidateCookie, invalidateSessionByToken, invalidateUserSessions, clearSessionCache } =
  await import("NextPress/authentication/sessionCache");
const { session } = await import("NextPress/db/schema/auth");

const { POST: postUploadResult } = await import("../../app/api/media/result/route");
const { media } = await import("NextPress/db/schema/media");
const { fileUploads } = await import("NextPress/db/schema/fileUploads");
const { clearUploadConfirmations, waitForUploadConfirmation } = await import("NextPress/uploads/uploadConfirmationCache");
const { sweepStrandedUploads } = await import("NextPress/uploads/uploadSweep");

const MEDIA_KEY = "2026/09/pending/original.jpg";

async function pendingUpload(): Promise<string> {
  await seedUser("uploader");
  const [inserted] = await testDb
    .insert(media)
    .values({ key: MEDIA_KEY, filename: "a.jpg", mimeType: "image/jpeg", size: 9, userId: "uploader", status: "pending", variants: {} })
    .returning({ id: media.id });

  const [upload] = await testDb
    .insert(fileUploads)
    .values({ mediaId: inserted.id, key: MEDIA_KEY, uploadType: "media" })
    .returning({ id: fileUploads.id });

  return upload.id;
}

function sendResult(body: unknown): Promise<Response> {
  return postUploadResult(
    new Request("http://test.local/api/media/result", {
      method: "POST",
      headers: { "x-nextpress-upload-secret": "secret" },
      body: JSON.stringify(body),
    })
  );
}

const MAIL = "outbox:hello";

function mailEdit(subject: string) {
  return { label: "Hello", description: "", subject, html: "<p>Hi</p>", text: "" };
}

function storedMail(subject: string) {
  return { name: MAIL, label: "Hello", description: "", subject, htmlContent: "<p>Hi</p>", textContent: "" };
}

async function mailSubject(): Promise<string | undefined> {
  return (await getMailTemplate(MAIL))?.subject;
}

const OPTION = "outbox.option";

// Reads the session through the cache, under the signed cookie of the token.
async function readSessionAs(token: string): Promise<void> {
  world.cookie = signed(token);
  await getCachedSession();
}

async function seedSessions(userId: string, tokens: string[]): Promise<void> {
  await seedUser(userId);
  await testDb.insert(session).values(
    tokens.map((token) => ({
      id: `id-${token}`,
      token,
      userId,
      expiresAt: new Date(Date.now() + 60_000),
      updatedAt: new Date(),
    }))
  );
}

async function optionValue(): Promise<string> {
  return getSiteOption(OPTION, "default");
}

async function freshOutbox() {
  vi.resetModules();
  return import("NextPress/sync/outbox");
}

function link(label: string) {
  return { label, routeId: null, functionName: null, customUrl: "https://example.com", openInNewTab: false, children: [] };
}

async function labels(menuName: string): Promise<string[]> {
  return (await getMenu(menuName)).map((entry) => entry.label);
}

beforeEach(async () => {
  await truncateAll();
  world.instance = "A";
  world.multi = true;
  world.failInsert = false;
  process.env.NEXTPRESS_MEDIA_SECRET = "secret";
  clearUploadConfirmations();
  purgeMenus(["primary"]);
  purgeMailTemplates([MAIL]);
  deleteFromCache(OPTION);
  clearSessionCache();
  world.cookie = "";
  world.getSession.mockReset();
  world.getSession.mockResolvedValue({
    session: { expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60_000) },
    user: { id: "u1", roleName: "admin" },
  });
  vi.spyOn(nextpressRegistries.roles, "isActive").mockReturnValue(true);
  nextpressRegistries.mail.unregisterAddon("plugin:outbox");
  nextpressRegistries.mail.register(
    testAddon("outbox", {
      mailTemplates: [
        {
          name: MAIL,
          label: "Hello",
          description: "",
          mailFields: [],
          defaultSubject: "Default",
          defaultContent: { html: "<p>Default</p>", text: "" },
        },
      ],
    }, { dir: "." })
  );
});

afterAll(async () => {
  await Promise.all([closeTestDb(), listener.end()]);
});

test("a menu save on one instance changes the menu tree on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  await saveMenu("primary", [link("Saved")]);
  expect(await labels("primary")).toEqual(["Saved"]);
  await replaceMenu("primary", [link("Later")]);
  expect(await labels("primary")).toEqual(["Saved"]);

  world.instance = "B";
  await drainOutbox();

  expect(await labels("primary")).toEqual(["Later"]);
});

test("a mail template save on one instance changes the mail template on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  await saveMailTemplateEdit(MAIL, mailEdit("Saved"));
  expect(await mailSubject()).toBe("Saved");
  await upsertMailTemplate(storedMail("Later"));
  expect(await mailSubject()).toBe("Saved");

  world.instance = "B";
  await drainOutbox();

  expect(await mailSubject()).toBe("Later");
});

test("a mail template reset on one instance changes the mail template on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  await saveMailTemplateEdit(MAIL, mailEdit("Saved"));
  await resetMailTemplateEdit(MAIL);
  expect(await mailSubject()).toBe("Default");
  await upsertMailTemplate(storedMail("Later"));
  expect(await mailSubject()).toBe("Default");

  world.instance = "B";
  await drainOutbox();

  expect(await mailSubject()).toBe("Later");
});

test("a ready verdict on one instance settles a waiter on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  const uploadId = await pendingUpload();
  await sendResult({ uploadId, status: "ready", key: MEDIA_KEY, mimeType: "image/jpeg", size: 9 });
  // The waiter of instance B: A's own settle must not stand in for it.
  clearUploadConfirmations();
  const waiting = waitForUploadConfirmation(uploadId);

  world.instance = "B";
  await drainOutbox();

  await expect(waiting).resolves.toEqual({ status: "ready" });
});

test("a failed verdict on one instance settles a waiter on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  const uploadId = await pendingUpload();
  await sendResult({ uploadId, status: "failed", reason: "bad bytes" });
  clearUploadConfirmations();
  const waiting = waitForUploadConfirmation(uploadId);

  world.instance = "B";
  await drainOutbox();

  await expect(waiting).resolves.toEqual({ status: "failed", reason: "bad bytes" });
});

test("a sweep on one instance settles a waiter on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  const uploadId = await pendingUpload();
  await testDb.update(fileUploads).set({ createdAt: new Date(Date.now() - 60 * 60 * 1000) });
  await sweepStrandedUploads();
  clearUploadConfirmations();
  const waiting = waitForUploadConfirmation(uploadId);

  world.instance = "B";
  await drainOutbox();

  await expect(waiting).resolves.toEqual({ status: "failed", reason: "The upload was not verified in time." });
});

test("a failed event insert fails the save and leaves the data unchanged", async () => {
  world.failInsert = true;

  await expect(saveMailTemplateEdit(MAIL, mailEdit("Saved"))).rejects.toThrow("event insert failed");

  expect(await findMailTemplate(MAIL)).toBeUndefined();
});

test("a site option save on one instance changes the option on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  await updateSiteOptions([{ key: OPTION, value: "Saved" }]);
  expect(await optionValue()).toBe("Saved");
  await upsertSiteOptions([{ key: OPTION, value: "Later" }]);
  expect(await optionValue()).toBe("Saved");

  world.instance = "B";
  await drainOutbox();

  expect(await optionValue()).toBe("Later");
});

test("a site option delete on one instance changes the option on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  await updateSiteOptions([{ key: OPTION, value: "Saved" }]);
  await deleteSiteOptions([OPTION]);
  expect(await optionValue()).toBe("default");
  await upsertSiteOptions([{ key: OPTION, value: "Later" }]);
  expect(await optionValue()).toBe("default");

  world.instance = "B";
  await drainOutbox();

  expect(await optionValue()).toBe("Later");
});

test("a failed event insert fails the site option save and leaves the option unchanged", async () => {
  world.failInsert = true;

  await expect(updateSiteOptions([{ key: OPTION, value: "Saved" }])).rejects.toThrow("event insert failed");

  expect(await findSiteOption(OPTION)).toBeUndefined();
});

test("a malformed site option payload is skipped, and the next event still applies", async () => {
  const { drainOutbox } = await freshOutbox();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(await optionValue()).toBe("default");
  await upsertSiteOptions([{ key: OPTION, value: "Later" }]);
  await rawTestSql`
    insert into outbox_events (instance_id, channel, payload) values
      ('A', 'site_options_invalidate', '"not a list"'),
      ('A', 'site_options_invalidate', ${JSON.stringify([7, null, OPTION])}::jsonb)
  `;

  world.instance = "B";
  await drainOutbox();

  expect(await optionValue()).toBe("Later");
});

test("with a single instance a site option save and a session end write no event", async () => {
  world.multi = false;
  await seedSessions("u1", ["t1"]);

  await updateSiteOptions([{ key: OPTION, value: "Saved" }]);
  await invalidateUserSessions("u1");

  expect(await rawTestSql`select id from outbox_events`).toHaveLength(0);
});

// Instance A ends the session. B holds a stale entry for it: put back after A's own clear.
// B's next read must reach better-auth again, which the mock counts.
test("a logout on one instance ends the cached session on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  await readSessionAs("tok");
  await invalidateCookie(signed("tok"));
  await readSessionAs("tok");
  expect(world.getSession).toHaveBeenCalledTimes(2);

  world.instance = "B";
  await drainOutbox();
  await readSessionAs("tok");

  expect(world.getSession).toHaveBeenCalledTimes(3);
});

test("an ended session on one instance ends the cached session on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  await readSessionAs("tok");
  await invalidateSessionByToken("tok");
  await readSessionAs("tok");

  world.instance = "B";
  await drainOutbox();
  await readSessionAs("tok");

  expect(world.getSession).toHaveBeenCalledTimes(3);
});

test("ending every session of a user on one instance ends each cached session on another after a drain", async () => {
  const { drainOutbox } = await freshOutbox();
  await seedSessions("u1", ["t1", "t2"]);
  await invalidateUserSessions("u1");
  await readSessionAs("t1");
  await readSessionAs("t2");
  expect(world.getSession).toHaveBeenCalledTimes(2);

  world.instance = "B";
  await drainOutbox();
  await readSessionAs("t1");
  await readSessionAs("t2");

  expect(world.getSession).toHaveBeenCalledTimes(4);
});

test("a malformed session payload is skipped, and the next event still applies", async () => {
  const { drainOutbox } = await freshOutbox();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await readSessionAs("tok");
  await rawTestSql`
    insert into outbox_events (instance_id, channel, payload) values
      ('A', 'session_invalidate', '"not a list"'),
      ('A', 'session_invalidate', ${JSON.stringify([7, null, signed("tok")])}::jsonb)
  `;

  world.instance = "B";
  await drainOutbox();
  await readSessionAs("tok");

  expect(world.getSession).toHaveBeenCalledTimes(2);
});

test("a full resync on an instance purges its sessions", async () => {
  const { pollOutbox } = await freshOutbox();
  await readSessionAs("tok");

  world.instance = "B";
  await pollOutbox(Date.now() + 4 * 60_000);
  await readSessionAs("tok");

  expect(world.getSession).toHaveBeenCalledTimes(2);
});

test("a full resync on an instance purges its menu trees, mail templates and site options", async () => {
  const { pollOutbox } = await freshOutbox();
  await saveMenu("primary", [link("Saved")]);
  await saveMailTemplateEdit(MAIL, mailEdit("Saved"));
  await updateSiteOptions([{ key: OPTION, value: "Saved" }]);
  expect(await labels("primary")).toEqual(["Saved"]);
  expect(await mailSubject()).toBe("Saved");
  expect(await optionValue()).toBe("Saved");
  await replaceMenu("primary", [link("Later")]);
  await upsertMailTemplate(storedMail("Later"));
  await upsertSiteOptions([{ key: OPTION, value: "Later" }]);

  world.instance = "B";
  await pollOutbox(Date.now() + 4 * 60_000);

  expect(await labels("primary")).toEqual(["Later"]);
  expect(await mailSubject()).toBe("Later");
  expect(await optionValue()).toBe("Later");
});

test("an addon event from another instance queues the addon, and a bad payload never throws", async () => {
  const { drainOutbox } = await freshOutbox();
  const { queuedAddons, settleAddonQueue } = await import("NextPress/addons/addonReconciler");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  // Active with no folder: the reconcile fails, so the addon stays in the queue.
  await rawTestSql`
    insert into addons (name, type, version, status) values ('outbox-ghost', 'plugin', '1.0.0', 'active')
  `;
  await rawTestSql`
    insert into outbox_events (instance_id, channel, payload) values
      ('A', 'pluginChanged', '{"name": "outbox-ghost"}'),
      ('A', 'themeChanged', '"not an addon"')
  `;

  world.instance = "B";
  await drainOutbox();
  await settleAddonQueue();

  expect(queuedAddons()).toEqual(["plugin:outbox-ghost"]);
});

test("the cleanup job deletes only the events older than 1 day", async () => {
  const { cleanupOutbox } = await import("NextPress/sync/outboxCleanup");
  await rawTestSql`
    insert into outbox_events (instance_id, channel, payload, created_at) values
      ('A', 'menu_invalidate', '[]', now() - interval '25 hours'),
      ('A', 'menu_invalidate', '[]', now() - interval '23 hours'),
      ('A', 'menu_invalidate', '[]', now())
  `;

  await cleanupOutbox();

  const left = await rawTestSql`select id from outbox_events order by id`;
  expect(left.map((event) => Number(event.id))).toEqual([2, 3]);
});
