import type { AssistantChoice, AssistantModels } from "./assistantChoice";

function commaList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export interface AssistantConfig {
  baseUrl: string;
  model: string;
  apiKey?: string;
  reasoningEffort?: string;
}

// AI_BASE_URL and AI_MODEL must be set, or the builder shows no assistant.
export function assistantConfig(): AssistantConfig | undefined {
  const baseUrl = process.env.AI_BASE_URL?.replace(/\/+$/, "");
  const model = process.env.AI_MODEL;
  if (!baseUrl || !model) return undefined;
  return {
    baseUrl,
    model,
    apiKey: process.env.AI_API_KEY || undefined,
    reasoningEffort: process.env.AI_REASONING_EFFORT || undefined,
  };
}

// The list of a comma variable, with its default in it.
function listWith(raw: string | undefined, fallback: string | undefined): string[] {
  const listed = commaList(raw);
  return fallback === undefined || listed.includes(fallback) ? listed : [fallback, ...listed];
}

// The lists of AI_MODELS and AI_REASONING_EFFORTS, each with its default in it.
// A choice that is not in its list gives the default.
export function assistantModels(config: AssistantConfig, choice: AssistantChoice): AssistantModels {
  const models = listWith(process.env.AI_MODELS, config.model);
  const efforts = listWith(process.env.AI_REASONING_EFFORTS, config.reasoningEffort);
  return {
    models,
    model: choice.model && models.includes(choice.model) ? choice.model : config.model,
    efforts,
    effort: chosenEffort(choice.effort, efforts, config.reasoningEffort),
  };
}

function chosenEffort(chosen: string | undefined, efforts: string[], fallback: string | undefined) {
  // The Default entry.
  if (chosen === "") return undefined;
  return chosen !== undefined && efforts.includes(chosen) ? chosen : fallback;
}

export interface ImageConfig {
  baseUrl: string;
  model: string;
  // The first size is the default.
  sizes: string[];
}

// AI_IMAGE_BASE_URL and AI_IMAGE_MODEL must be set, or the assistant has no image tool.
export function imageConfig(): ImageConfig | undefined {
  const baseUrl = process.env.AI_IMAGE_BASE_URL?.replace(/\/+$/, "");
  const model = process.env.AI_IMAGE_MODEL;
  if (!baseUrl || !model) return undefined;
  const sizes = commaList(process.env.AI_IMAGE_SIZES);
  return { baseUrl, model, sizes: sizes.length > 0 ? sizes : ["1024x1024"] };
}
