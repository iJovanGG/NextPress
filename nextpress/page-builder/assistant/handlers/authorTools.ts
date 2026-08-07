import { alone, fail, type Outcome, type ToolArgs, type ToolContext } from "./toolContext";

const STOPPED = "The author stopped the assistant.";
const NO_QUESTION = "question must be the text of the question for the author.";

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

export async function askAuthorTool(context: ToolContext, args: ToolArgs): Promise<Outcome> {
  if (!isText(args.question)) return fail(NO_QUESTION);
  // An open question has no options: the author types the answer.
  const options = args.options ?? [];
  if (
    !Array.isArray(options) ||
    (options.length > 0 && (options.length < 2 || options.length > 4 || !options.every(isText)))
  ) {
    return fail("options must be a list of 2 to 4 short answers that the author can choose, or left out for an open question.");
  }

  const answer = await context.askAuthor(args.question, options);
  return answer === undefined ? fail(STOPPED) : alone({ answer });
}

export async function confirmResultTool(context: ToolContext, args: ToolArgs): Promise<Outcome> {
  if (!isText(args.question)) return fail(NO_QUESTION);

  const verdict = await context.confirmResult(args.question);
  if (!verdict) return fail(STOPPED);
  // The model reads this with the next message of the author, so the run ends with no reply.
  if (verdict.satisfied) {
    return {
      ok: true,
      lines: [],
      result: "The author is satisfied with the result, so the work is done. The captures are removed. The next message of the author follows.",
      ends: true,
    };
  }
  return alone(
    verdict.reason
      ? `The author is not satisfied. Reason: ${verdict.reason}`
      : "The author is not satisfied and gave no reason. Ask what is wrong with ask_author."
  );
}
