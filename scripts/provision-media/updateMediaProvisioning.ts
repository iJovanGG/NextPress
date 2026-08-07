import { provisionMedia } from "./provisionMedia";
import {
  mediaProvisioningSetup,
  type ProvisioningInput,
} from "./mediaProvisioningSetup";

// `nextpress provision-media`, run by the deploy job: creates what is missing, uploads both
// workers again and sets the notify secrets again, which Cloudflare never returns. Returns the exit code.
export async function updateMediaProvisioning(
  input: ProvisioningInput = {}
): Promise<number> {
  const setup = mediaProvisioningSetup(input);
  if (setup.kind !== "ready") {
    console.error(`[nextpress] media provisioning: ${setup.reason}`);
    return 1;
  }
  const ok = await provisionMedia({ ...setup.options, replaceWorkers: true });
  return ok ? 0 : 1;
}
