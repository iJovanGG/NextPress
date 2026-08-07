// `nextpress provision-media`. Run through tsx: the provisioning code is TypeScript.

const { updateMediaProvisioning } = await import(
  "./provision-media/updateMediaProvisioning.ts"
);

process.exit(await updateMediaProvisioning());
