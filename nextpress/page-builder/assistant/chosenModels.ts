import { cookies } from "next/headers";
import { ASSISTANT_CHOICE_COOKIE, parseAssistantChoice, type AssistantModels } from "./assistantChoice";
import { assistantModels, type AssistantConfig } from "./config";

// The lists of the .env file, with the choice of the author's cookie checked against them.
export async function chosenModels(config: AssistantConfig): Promise<AssistantModels> {
  return assistantModels(config, parseAssistantChoice((await cookies()).get(ASSISTANT_CHOICE_COOKIE)?.value));
}
