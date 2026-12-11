// Next runs this once per server process, before the first request. The only
// place addonManager is started from.
export async function register() {
  // Edge has no filesystem or pg connection; plugins need both.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // The Bootstrapper fills these only when the SSR graph loads, after the
  // first server-component render, where addon code already reads them.
  const { publishHostModules } = await import(
    "NextPress/bootstraps/publishHostModules"
  );
  publishHostModules();

  const { registerCore } = await import("NextPress/addons/coreAddon");
  registerCore();

  // Before init: an addon's server code may call a method as soon as it loads.
  const { registerNextpressMethods } = await import(
    "NextPress/methods/nextpressMethods"
  );
  registerNextpressMethods();

  const { init } = await import("NextPress/addons/managers/bootManager");
  await init();

  // Before the first load of the caches an event can change: see startOutbox.
  const { startOutbox } = await import("NextPress/sync/outbox");
  await startOutbox();

  // After init: the records are read against the roles and elements it registers.
  const { loadElementPermissions } = await import(
    "NextPress/authorization/elementPermissions"
  );
  await loadElementPermissions();

  // After startOutbox: a form saved on another instance meanwhile reaches this one.
  const { loadFormMails } = await import("NextPress/forms/server/formMailTemplates");
  await loadFormMails();

  // Last: it retries what nobody finished confirming, so everything it falls
  // back for has to exist first.
  const { registerUploadSweep } = await import("NextPress/uploads/uploadSweep");
  registerUploadSweep();

  const { registerOutboxCleanup } = await import("NextPress/sync/outboxCleanup");
  registerOutboxCleanup();

  const { registerCdnPurgeJob } = await import("NextPress/cdn/purgeJob");
  registerCdnPurgeJob();
}
