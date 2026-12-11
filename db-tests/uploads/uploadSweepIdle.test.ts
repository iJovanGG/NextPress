import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, seedUser, truncateAll, whileOutboxInsertsFail } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
const storage = vi.hoisted(() => ({ deleteUploadFolder: vi.fn() }));
vi.mock("NextPress/media/storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("NextPress/media/storage")>()),
  deleteUploadFolder: storage.deleteUploadFolder,
}));

const { runUploadSweepJob, registerUploadSweep } = await import("NextPress/uploads/uploadSweep");
const { UPLOAD_SWEEP_KEY } = await import("NextPress/uploads/uploadSweepWake");
const { createFileUpload, createMediaUpload } = await import("NextPress/db/queries/fileUploads");
const { cronJobStates } = await import("NextPress/cron/cronJobStates");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");

beforeEach(async () => {
  await truncateAll();
  storage.deleteUploadFolder.mockReset();
  storage.deleteUploadFolder.mockResolvedValue(undefined);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  delete process.env.NEXTPRESS_MULTI_INSTANCE;
  nextpressRegistries.cron.remove(UPLOAD_SWEEP_KEY);
  cronJobStates.clear();
  vi.restoreAllMocks();
});

afterAll(closeTestDb);

// The registry hands a job its own task. A spy stands in for it.
function runContext() {
  const stop = vi.fn();
  return { context: { task: { stop } } as unknown as Parameters<typeof runUploadSweepJob>[0], stop };
}

// A `ready` upload: the presign is used and the commit has not come.
async function readyUpload(validUntil: Date): Promise<void> {
  const uploadId = await createFileUpload({
    key: `forms/1/${crypto.randomUUID()}/cv.pdf`,
    scope: "forms/1:cv",
    name: "cv.pdf",
    validUntil,
    uploadType: "form",
  });
  await rawTestSql`update file_uploads set status = 'ready' where id = ${uploadId}`;
}

const FIVE_MINUTES = 5 * 60_000;

test("the job stops after two runs with no upload work", async () => {
  const { context, stop } = runContext();

  await runUploadSweepJob(context);
  expect(stop).not.toHaveBeenCalled();

  await runUploadSweepJob(context);
  expect(stop).toHaveBeenCalledTimes(1);
});

// The deadline is the caller's, so it can be an hour away. The job must still be there when it passes.
test("a ready upload that waits for its deadline keeps the job alive", async () => {
  await readyUpload(new Date(Date.now() + 60 * 60_000));
  const { context, stop } = runContext();

  for (let run = 0; run < 5; run++) await runUploadSweepJob(context);

  expect(stop).not.toHaveBeenCalled();
});

test("a pending upload that is not stranded yet keeps the job alive", async () => {
  await seedUser("author");
  await createMediaUpload({ key: "2026/12/abc/original.jpg", filename: "cat.jpg", mimeType: "image/jpeg", size: 1000, userId: "author" });
  const { context, stop } = runContext();

  for (let run = 0; run < 5; run++) await runUploadSweepJob(context);

  expect(stop).not.toHaveBeenCalled();
});

test("a run that swept an upload starts the count again", async () => {
  await readyUpload(new Date(Date.now() - FIVE_MINUTES));
  const { context, stop } = runContext();

  await runUploadSweepJob(context);
  await runUploadSweepJob(context);
  expect(stop).not.toHaveBeenCalled();

  await runUploadSweepJob(context);
  expect(stop).toHaveBeenCalledTimes(1);
});

test("a new file upload starts a stopped job", async () => {
  registerUploadSweep();
  const task = nextpressRegistries.cron.find(UPLOAD_SWEEP_KEY)!.runningCronJob;
  task.stop();

  await readyUpload(new Date(Date.now() + 60_000));

  expect(task.getStatus()).not.toBe("stopped");
});

test("a new media upload starts a stopped job", async () => {
  await seedUser("author");
  registerUploadSweep();
  const task = nextpressRegistries.cron.find(UPLOAD_SWEEP_KEY)!.runningCronJob;
  task.stop();

  await createMediaUpload({ key: "2026/12/abc/original.jpg", filename: "cat.jpg", mimeType: "image/jpeg", size: 1000, userId: "author" });

  expect(task.getStatus()).not.toBe("stopped");
});

async function wakeEvents(): Promise<unknown[]> {
  const rows = await rawTestSql`select payload from outbox_events where channel = 'cron_wake' order by id`;
  return rows.map((row) => row.payload);
}

const MEDIA = { key: "2026/12/abc/original.jpg", filename: "cat.jpg", mimeType: "image/jpeg", size: 1000, userId: "author" };

test("a new file upload tells the other instances to wake the sweep", async () => {
  process.env.NEXTPRESS_MULTI_INSTANCE = "1";

  await readyUpload(new Date(Date.now() + 60_000));

  expect(await wakeEvents()).toEqual([{ jobKey: UPLOAD_SWEEP_KEY }]);
});

test("a new media upload tells the other instances to wake the sweep", async () => {
  process.env.NEXTPRESS_MULTI_INSTANCE = "1";
  await seedUser("author");

  await createMediaUpload(MEDIA);

  expect(await wakeEvents()).toEqual([{ jobKey: UPLOAD_SWEEP_KEY }]);
});

test("a single instance records no event", async () => {
  await readyUpload(new Date(Date.now() + 60_000));

  expect(await wakeEvents()).toEqual([]);
});

// The event is part of the write, so no upload is left that the other instances cannot hear about.
test("a file upload and its event are saved together", async () => {
  process.env.NEXTPRESS_MULTI_INSTANCE = "1";

  await whileOutboxInsertsFail(async () => {
    await expect(readyUpload(new Date(Date.now() + 60_000))).rejects.toThrow();
  });

  expect(await rawTestSql`select id from file_uploads`).toEqual([]);
});

test("a media upload and its event are saved together", async () => {
  process.env.NEXTPRESS_MULTI_INSTANCE = "1";
  await seedUser("author");

  await whileOutboxInsertsFail(async () => {
    await expect(createMediaUpload(MEDIA)).rejects.toThrow();
  });

  expect(await rawTestSql`select id from file_uploads`).toEqual([]);
  expect(await rawTestSql`select id from media`).toEqual([]);
});
