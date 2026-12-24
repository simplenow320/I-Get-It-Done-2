import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { OPENAI_PRICES, openaiCostSql } from '../server/utils/aiPrices.ts'

test('each model is priced on its own, and an unknown one uses the fallback', () => {
  const sql = openaiCostSql('u', 8, 40)
  assert.match(sql, /WHEN u\.model LIKE 'gpt-6\.2-sol%' THEN \(coalesce\(u\.input_tokens, 0\) \* 2 \+ coalesce\(u\.output_tokens, 0\) \* 10\)/)
  assert.match(sql, /WHEN u\.model LIKE 'gpt-4\.1-mini%' THEN \(coalesce\(u\.input_tokens, 0\) \* 0\.4 /)
  assert.match(sql, /ELSE \(coalesce\(u\.input_tokens, 0\) \* 8 .* END$/)
})

test('every engine the app can use has a price', () => {
  const models = readFileSync(new URL('../../api-server/src/aiModels.ts', import.meta.url), 'utf8')
  const names = [...models.matchAll(/"(gpt-[^"]+)"/g)].map(m => m[1])
  assert.equal(names.length, 3)
  for (const name of names) assert.ok(OPENAI_PRICES.some(p => p.model === name), name)
})
