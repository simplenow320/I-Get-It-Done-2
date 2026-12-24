// A pretend OpenAI for tests. It refuses what the real one refuses, so a request
// that passes here is shaped the way the real service wants it. No key, no cost.
const CURRENT = ["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6-luna"];

function refusal(body) {
  if (!CURRENT.includes(body.model)) return [404, "model_not_found"];
  for (const name of ["temperature", "top_p", "presence_penalty", "frequency_penalty", "logprobs", "max_tokens"]) {
    if (name in body) return [400, "unsupported_parameter"];
  }
  if (!["low", "medium", "high", "xhigh"].includes(body.reasoning_effort)) return [400, "unsupported_value"];
  const format = body.response_format;
  if (format?.type === "json_schema") {
    const strict = (node) => {
      if (node.type === "object" && (node.additionalProperties !== false ||
        Object.keys(node.properties).some((key) => !node.required?.includes(key)))) return false;
      return [...Object.values(node.properties || {}), ...(node.items ? [node.items] : [])].every(strict);
    };
    if (!format.json_schema?.name || !format.json_schema.strict || !strict(format.json_schema.schema)) return [400, "invalid_json_schema"];
  }
  return null;
}

/**
 * Answers one Chat Completions request. `mode` maps a model to how it should
 * misbehave: "down", "slow", "empty", "cut", "declined", "words", "shape", "denied".
 */
export async function fakeOpenAI(body, res, tasks, mode = {}) {
  const send = (status, data) => {
    if (res.destroyed) return;
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  const refused = refusal(body);
  if (refused) return send(refused[0], { error: { message: `Refused: ${body.messages?.at(-1)?.content}`, type: "invalid_request_error", code: refused[1] } });
  const how = mode[body.model];
  if (how === "down") return send(500, { error: { message: "down", type: "server_error" } });
  if (how === "denied") return send(401, { error: { message: "no", type: "invalid_request_error", code: "invalid_api_key" } });
  if (how === "slow") await new Promise((done) => { res.on("close", done); setTimeout(done, 60_000).unref(); });
  const good = JSON.stringify({ tasks });
  const content = how === "empty" ? "" : how === "words" ? "Sure! Here are your tasks." : how === "shape" ? '{"tasks":["Call mom"]}' : how === "cut" ? good.slice(0, 12) : good;
  send(200, {
    model: `${body.model}-2026-11-20`,
    choices: [{ finish_reason: how === "cut" ? "length" : "stop", message: { role: "assistant", content: how === "declined" ? null : content, refusal: how === "declined" ? "I can't help with that." : null } }],
    usage: { prompt_tokens: 480, completion_tokens: 210 },
  });
}
