// OpenAI prices in USD per 1M tokens, by model. The app's engines are named in
// api-server/src/aiModels.ts. The old model stays so past months keep their real cost.
export const OPENAI_PRICES = [
  { model: 'gpt-6.3-astra', input: 8, output: 40 },
  { model: 'gpt-6.2-sol', input: 2, output: 10 },
  { model: 'gpt-6-luna', input: 0.1, output: 0.5 },
  { model: 'gpt-4.1-mini', input: 0.4, output: 1.6 }
] as const

/** SQL for the USD cost of one OpenAI row. A model not listed above uses the fallback prices. */
export function openaiCostSql(alias: string, fallbackInput: number, fallbackOutput: number) {
  const cost = (input: number, output: number) =>
    `(coalesce(${alias}.input_tokens, 0) * ${input} + coalesce(${alias}.output_tokens, 0) * ${output}) / 1000000.0`
  // OpenAI answers with a dated name, such as gpt-6.3-astra-2026-11-20.
  const known = OPENAI_PRICES.map(p => `WHEN ${alias}.model LIKE '${p.model}%' THEN ${cost(p.input, p.output)}`)
  return `CASE ${known.join(' ')} ELSE ${cost(fallbackInput, fallbackOutput)} END`
}
