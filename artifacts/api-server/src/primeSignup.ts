import { setTimeout as sleep } from "node:timers/promises";

const PRIME_SIGNUP_URL = "https://prime-task-control.replit.app/api/webhooks/igetitdone-signup";
const TRY_AGAIN_AFTER_MS = [5_000, 30_000, 120_000];
const ANSWER_WAIT_MS = 10_000;

type Signup = { email: string; externalUserId: string };
type Outcome = "sent" | "no key" | "needs a look" | "gave up";

/**
 * Tells PRIME that someone signed up. Call it without waiting for it: it never
 * throws, so it can't slow down or break a signup in the app. The log says what
 * happened and never who it was about. PRIME welcomes the same person only once,
 * so trying again is safe.
 */
export async function sendSignupToPrime(signup: Signup, { waits = TRY_AGAIN_AFTER_MS, answerWait = ANSWER_WAIT_MS } = {}): Promise<Outcome> {
  const key = process.env.PRIME_WEBHOOK_SECRET?.trim();
  if (!key) {
    console.error("[PRIME] Signup not sent: PRIME_WEBHOOK_SECRET is not set.");
    return "no key";
  }
  const tries = waits.length + 1;
  for (let attempt = 1; attempt <= tries; attempt++) {
    let problem: string;
    try {
      const response = await fetch(PRIME_SIGNUP_URL, {
        method: "POST",
        signal: AbortSignal.timeout(answerWait),
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
        body: JSON.stringify({ name: null, email: signup.email, phone: null, variant: "ios", externalUserId: signup.externalUserId }),
      });
      await response.body?.cancel().catch(() => {}); // Its text can repeat the person's details.
      if (response.ok) return "sent";
      problem = response.status === 401 || response.status === 403
        ? `PRIME refused the key (HTTP ${response.status}). PRIME_WEBHOOK_SECRET must match PRIME's`
        : `PRIME answered HTTP ${response.status}`;
      // PRIME read this one and said no, or saved it and could not finish. Sending it again would not help.
      if (response.status >= 400 && response.status < 500 && ![401, 403, 408, 429].includes(response.status)) {
        console.error(`[PRIME] Signup needs a look: ${problem}. Not sending it again.`);
        return "needs a look";
      }
    } catch (error: any) {
      problem = `PRIME could not be reached (${error?.cause?.code || error?.name || "Error"})`;
    }
    const last = attempt === tries;
    console.error(`[PRIME] Signup try ${attempt} of ${tries}: ${problem}. ${last ? "Giving up." : "Trying again."}`);
    if (!last) await sleep(waits[attempt - 1], undefined, { ref: false });
  }
  return "gave up";
}
