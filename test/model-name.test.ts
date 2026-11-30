import { expect, it } from "vitest";
import { specificModelName } from "../src/core/model-name";

it.each([
  ["claude-opus-5-5", "opus-5-5"],
  ["claude-fable-5-2", "fable-5-2"],
  ["claude-team/claude-opus-5-5", "opus-5-5"],
  ["openai-codex/gpt-6.2-astra", "6.2-astra"],
  ["GPT-6.2-Astra", "6.2-Astra"],
  ["Claude Opus 5.5", "Opus 5.5"],
  ["Gemini 4 Carbon", "4 Carbon"],
  ["gemini-4-neon", "4-neon"],
  ["deepseek-flash", "flash"],
  ["deepseek-v4.1-flash", "v4.1-flash"],
  ["DeepSeek V4.1 Flash", "V4.1 Flash"],
  ["kimi-k2", "k2"],
])("drops the vendor word from %s", (name, specific) => {
  expect(specificModelName(name)).toBe(specific);
});

it.each([
  // Nothing but a version would remain, so the vendor word is the model.
  "grok-4", "glm-4.6",
  // These first words carry the version or the product line themselves.
  "o4-mini", "qwen3-coder-plus", "codex-mini-latest",
  "Example", "混元-T1",
])("keeps %s whole", name => {
  expect(specificModelName(name)).toBe(name);
});
