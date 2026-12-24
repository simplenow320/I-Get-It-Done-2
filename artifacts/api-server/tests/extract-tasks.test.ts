// The one OpenAI feature, against a pretend OpenAI. Run with: pnpm run test:ai
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { fakeOpenAI } from "./helpers/fake-openai.mjs";

const SAID = "I need to call Zebulon about the lease";
let calls: any[] = [];
let mode: Record<string, string> = {};
let tasks: { title: string }[] = [];
const server = http.createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  calls.push(body);
  await fakeOpenAI(body, res, tasks, mode);
});
await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
process.env.OPENAI_API_URL = `http://127.0.0.1:${(server.address() as any).port}/v1/chat/completions`;
const { extractTasks, ExtractError } = await import("../src/extractTasks");
const { ENGINES, FEATURES } = await import("../src/aiModels");

let log: string[] = [];
const real = { log: console.log, error: console.error };
console.log = console.error = (...parts: any[]) => { log.push(parts.join(" ")); };
after(() => { Object.assign(console, real); server.closeAllConnections(); server.close(); });
beforeEach(() => { calls = []; log = []; mode = {}; tasks = [{ title: "  Call Zebulon " }, { title: " " }, { title: "x".repeat(600) }]; });

const used: any[] = [];
const run = (said = SAID) => { used.length = 0; return extractTasks(said, "fake", (call) => { used.push(call); }); };
const models = () => calls.map((c) => c.model);

test("the main engine answers, and titles are cleaned as before", async () => {
  const found = await run();
  assert.deepEqual(models(), ["gpt-6.3-astra"]);
  assert.deepEqual(found.map((t) => t.title.length), [12, 500]);
  assert.deepEqual(used, [{ model: "gpt-6.3-astra-2026-11-20", inputTokens: 480, outputTokens: 210 }]);
  assert.ok(calls[0].max_completion_tokens >= 2000, "room to think");
});

test("no task in what was said is a real answer, not a failure", async () => {
  tasks = [];
  assert.deepEqual(await run("It is cold today"), []);
  assert.equal(calls.length, 1);
});

for (const how of ["down", "denied", "empty", "cut", "declined", "words", "shape"]) {
  test(`main engine ${how}: the backup answers once`, async () => {
    mode = { [ENGINES.astra]: how };
    assert.equal((await run()).length, 2);
    assert.deepEqual(models(), ["gpt-6.3-astra", "gpt-6.2-sol"]);
    assert.match(log.join("\n"), /\[AI ERROR\].*gpt-6\.3-astra/);
  });
  test(`both engines ${how}: a clear failure, never an empty list`, async () => {
    mode = { [ENGINES.astra]: how, [ENGINES.sol]: how };
    await assert.rejects(run(), ExtractError);
    assert.equal(calls.length, 2);
  });
}

test("a slow main engine leaves time for the backup", async () => {
  const seconds = FEATURES.extract.seconds;
  (FEATURES.extract as any).seconds = 1.001;
  mode = { [ENGINES.astra]: "slow" };
  const started = Date.now();
  try {
    assert.equal((await run()).length, 2);
    assert.ok(Date.now() - started < 1001);
    assert.match(log.join("\n"), /TimeoutError/);
  } finally {
    (FEATURES.extract as any).seconds = seconds;
  }
});

test("the log never holds what the person said or their tasks", async () => {
  await run();
  mode = { [ENGINES.astra]: "words", [ENGINES.sol]: "shape" };
  await run().catch(() => {});
  (ENGINES as any).astra = "gpt-4.1-mini"; // refused, and the refusal repeats the words
  await run().catch(() => {}).finally(() => { (ENGINES as any).astra = "gpt-6.3-astra"; });
  assert.ok(log.length >= 5);
  assert.match(log.join("\n"), /model_not_found/);
  assert.doesNotMatch(log.join("\n"), /Zebulon|lease|Call/i);
});

test("moving the feature is one word", async () => {
  (FEATURES.extract as any).engine = "luna";
  try {
    await run();
    assert.deepEqual(models(), ["gpt-6-luna"]);
  } finally {
    (FEATURES.extract as any).engine = "astra";
  }
});

test("model names live only in aiModels.ts", () => {
  for (const file of ["routes", "extractTasks", "usageTracking", "mcp", "index"]) {
    assert.doesNotMatch(readFileSync(new URL(`../src/${file}.ts`, import.meta.url), "utf8"), /["'`]gpt-/, file);
  }
});
