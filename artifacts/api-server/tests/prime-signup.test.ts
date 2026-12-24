// Telling PRIME about a signup, against a pretend PRIME. Run with: pnpm run test:prime
import { after, afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sendSignupToPrime } from "../src/primeSignup";

const who = { email: "zebulon@example.com", externalUserId: "user-1234" };
const quick = { waits: [1, 1, 1], answerWait: 50 };
const real = { fetch: globalThis.fetch, error: console.error, log: console.log };
let calls: { url: string; init: any }[] = [];
let log: string[] = [];
let answers: (number | "down" | "hangs")[] = [];

// The waits between tries do not keep a process open, so the test does.
const awake = setInterval(() => {}, 1000);
after(() => clearInterval(awake));

beforeEach(() => {
  calls = []; log = []; answers = [];
  process.env.PRIME_WEBHOOK_SECRET = "test-key";
  console.error = console.log = (...parts: any[]) => { log.push(parts.join(" ")); };
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    const answer = answers.length > 1 ? answers.shift()! : answers[0];
    if (answer === "down") throw Object.assign(new TypeError("fetch failed for zebulon@example.com"), { cause: { code: "ECONNREFUSED" } });
    if (answer === "hangs") return new Promise((_, no) => init.signal.addEventListener("abort", () => no(init.signal.reason)));
    return new Response(JSON.stringify({ error: "no zebulon@example.com" }), { status: answer });
  }) as any;
});
afterEach(() => { globalThis.fetch = real.fetch; console.error = real.error; console.log = real.log; });

test("PRIME says yes: sent once, nothing in the log", async () => {
  answers = [200];
  assert.equal(await sendSignupToPrime(who, quick), "sent");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers.Authorization, "Bearer test-key");
  assert.deepEqual(JSON.parse(calls[0].init.body), { name: null, email: who.email, phone: null, variant: "ios", externalUserId: who.externalUserId });
  assert.deepEqual(log, []);
});

for (const empty of [undefined, "", "  "]) {
  test(`no key set (${JSON.stringify(empty)}): nothing is sent, and the log says so`, async () => {
    if (empty === undefined) delete process.env.PRIME_WEBHOOK_SECRET; else process.env.PRIME_WEBHOOK_SECRET = empty;
    assert.equal(await sendSignupToPrime(who, quick), "no key");
    assert.equal(calls.length, 0);
    assert.match(log.join(), /PRIME_WEBHOOK_SECRET is not set/);
  });
}

test("a refused key is logged and tried 4 times in all", async () => {
  answers = [401];
  assert.equal(await sendSignupToPrime(who, quick), "gave up");
  assert.equal(calls.length, 4);
  assert.match(log[0], /try 1 of 4: PRIME refused the key \(HTTP 401\).*Trying again/);
  assert.match(log[3], /try 4 of 4.*Giving up/);
});

test("PRIME down, slow or broken for a moment: it gets there on a later try", async () => {
  answers = ["down", "hangs", 503, 200];
  assert.equal(await sendSignupToPrime(who, quick), "sent");
  assert.equal(calls.length, 4);
  assert.match(log.join("\n"), /ECONNREFUSED[\s\S]*TimeoutError[\s\S]*HTTP 503/);
});

test("PRIME read it and said no: not sent again", async () => {
  answers = [400];
  assert.equal(await sendSignupToPrime(who, quick), "needs a look");
  assert.equal(calls.length, 1);
});

test("the log never says who it was, and never holds the key", async () => {
  for (const answer of [401, 400, 500, "down", "hangs"] as const) { answers = [answer]; await sendSignupToPrime(who, quick); }
  assert.ok(log.length > 10);
  assert.doesNotMatch(log.join("\n"), /zebulon|example\.com|user-1234|test-key/);
});

test("signing up in the app does not wait for PRIME", () => {
  const routes = readFileSync(new URL("../src/routes.ts", import.meta.url), "utf8");
  assert.match(routes, /\n\s+void sendSignupToPrime\(/);
  assert.doesNotMatch(routes, /await sendSignupToPrime|prime-task-control/);
});
