import { BACKUP, ENGINES, FEATURES, type Engine } from "./aiModels";

// Overridable so tests can point at a local stub.
const OPENAI_CHAT_URL = process.env.OPENAI_API_URL || "https://api.openai.com/v1/chat/completions";

// Thinking counts against this, so it is far more than the answer needs.
const ANSWER_ROOM = 4000;

const INSTRUCTIONS = `Extract FUTURE to-do tasks only. Ignore everything else.

A TO-DO TASK is something the user NEEDS TO DO LATER - NOT what they're doing right now.

EXTRACT (future actions):
- "I need to call mom" → Call mom
- "Pick up groceries" → Pick up groceries  
- "Email the landlord about the lease" → Email landlord about lease
- "Schedule a dentist appointment" → Schedule dentist appointment

IGNORE (not tasks):
- Narration about recording: "I'm going to test", "let me try", "I'm recording"
- What they're doing now: "I'm going to say some things", "I'll talk about"
- Meta-commentary: "ok so", "anyway", "let's see", "alright"
- Random speech: "since Dawn is up", "I can still talk"
- Observations: "it's cold", "that's interesting"
- Uncertainty: "maybe", "not sure", "I might"

Key test: Would this go on a paper to-do list? If no, ignore it.

Return JSON only: {"tasks": [{"title": "Task"}]}

Examples:
"So since Dawn is still up I can still talk and I'm going to test the microphone" → {"tasks": []}
"I need to pick up Chinese food and call my mom" → {"tasks": [{"title": "Pick up Chinese food"}, {"title": "Call mom"}]}
"Ok I'm gonna say a few random things then try to add a new user" → {"tasks": []}
"Remind me to buy milk and schedule car service" → {"tasks": [{"title": "Buy milk"}, {"title": "Schedule car service"}]}`;

const TASK_LIST = {
  type: "object",
  properties: {
    tasks: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" } },
        required: ["title"],
        additionalProperties: false,
      },
    },
  },
  required: ["tasks"],
  additionalProperties: false,
};

export type AiCall = { model: string; inputTokens: number; outputTokens: number };
type OnCall = (call: AiCall) => Promise<void> | void;

/** Both engines failed. The message is only a short reason, never the person's words. */
export class ExtractError extends Error {}

function readTasks(content: unknown): { title: string }[] {
  if (typeof content !== "string" || !content.trim()) throw new ExtractError("empty answer");
  let parsed: any;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new ExtractError("answer was not JSON");
  }
  if (!Array.isArray(parsed?.tasks) || parsed.tasks.some((t: any) => typeof t?.title !== "string")) {
    throw new ExtractError("answer had the wrong shape");
  }
  return parsed.tasks
    .map((t: { title: string }) => ({ title: t.title.trim().slice(0, 500) }))
    .filter((t: { title: string }) => t.title.length > 0);
}

async function askOnce(engine: Engine, transcript: string, apiKey: string, waitMs: number, onCall: OnCall) {
  const response = await fetch(OPENAI_CHAT_URL, {
    signal: AbortSignal.timeout(Math.ceil(waitMs)), // whole numbers only, or it throws
    method: "POST",
    headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: ENGINES[engine],
      reasoning_effort: FEATURES.extract.effort,
      max_completion_tokens: ANSWER_ROOM,
      messages: [
        { role: "system", content: INSTRUCTIONS },
        { role: "user", content: transcript.slice(0, 8000) },
      ],
      response_format: { type: "json_schema", json_schema: { name: "task_list", strict: true, schema: TASK_LIST } },
    }),
  });
  const result: any = await response.json().catch((error) => {
    if (response.ok) throw error;
    return null;
  });
  if (!response.ok) {
    // The code says why (wrong model, no quota). The message can repeat the request, so it stays out.
    throw new ExtractError(`HTTP ${response.status} ${result?.error?.code || result?.error?.type || ""}`.trim());
  }
  const call = {
    model: result?.model || ENGINES[engine],
    inputTokens: result?.usage?.prompt_tokens || 0,
    outputTokens: result?.usage?.completion_tokens || 0,
  };
  await onCall(call); // Paid for even when the answer turns out to be no good.
  const choice = result?.choices?.[0];
  if (choice?.message?.refusal) throw new ExtractError("declined");
  if (choice?.finish_reason !== "stop") throw new ExtractError(`cut off (${choice?.finish_reason || "no answer"})`);
  return { tasks: readTasks(choice.message?.content), call };
}

/**
 * The tasks in what a person said. An empty list means nothing in it was a task.
 * Tries the feature's engine, then the backup once, then throws ExtractError.
 */
export async function extractTasks(transcript: string, apiKey: string, onCall: OnCall = () => {}): Promise<{ title: string }[]> {
  const main: Engine = FEATURES.extract.engine;
  const engines: Engine[] = main === BACKUP ? [main] : [main, BACKUP];
  const giveUpAt = Date.now() + FEATURES.extract.seconds * 1000;
  for (const [i, engine] of engines.entries()) {
    const started = Date.now();
    const left = giveUpAt - started;
    try {
      // The first engine may use 60% of the wait, so the backup always gets a turn.
      const { tasks, call } = await askOnce(engine, transcript, apiKey, i < engines.length - 1 ? left * 0.6 : left, onCall);
      console.log("[AI]", JSON.stringify({ feature: "extract", model: call.model, in: call.inputTokens, out: call.outputTokens, ms: Date.now() - started }));
      return tasks;
    } catch (error: any) {
      const reason = error instanceof ExtractError ? error.message : error?.name || "Error";
      console.error("[AI ERROR]", JSON.stringify({ feature: "extract", model: ENGINES[engine], error: reason, ms: Date.now() - started }));
    }
  }
  throw new ExtractError("every engine failed");
}
