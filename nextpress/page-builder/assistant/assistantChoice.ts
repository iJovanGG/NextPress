// The model and the effort that the author chose in the chat settings. Shared by
// the server read and the client write. The server checks them against the .env lists.
export const ASSISTANT_CHOICE_COOKIE = "np-assistant-choice";

export interface AssistantChoice {
  model?: string;
  // An empty string is the Default entry: the request sends no reasoning effort.
  effort?: string;
}

// The lists of the .env file and the choice in use, for the chat settings.
export interface AssistantModels {
  models: string[];
  model: string;
  efforts: string[];
  // Undefined sends no reasoning effort.
  effort?: string;
}

export function encodeAssistantChoice(choice: AssistantChoice): string {
  return encodeURIComponent(JSON.stringify(choice));
}

export function parseAssistantChoice(value: string | undefined): AssistantChoice {
  if (!value) return {};
  try {
    const parsed = JSON.parse(decodeURIComponent(value)) as AssistantChoice | null;
    const { model, effort } = parsed ?? {};
    return {
      ...(typeof model === "string" && { model }),
      ...(typeof effort === "string" && { effort }),
    };
  } catch {
    return {};
  }
}

const ONE_YEAR = 60 * 60 * 24 * 365;

export function writeAssistantChoice(choice: AssistantChoice): void {
  document.cookie = `${ASSISTANT_CHOICE_COOKIE}=${encodeAssistantChoice(choice)}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
}
