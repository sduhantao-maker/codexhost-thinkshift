import { describe, expect, it } from "vitest";
import { canonicalModelName, specificModelName } from "../src/core/model-name";

describe("canonicalModelName and specificModelName", () => {
  it.each([
    // Claude: new order, aliases with provider paths, date stamps, cloud IDs, old order, variants
    ["claude-opus-5-5", "Opus 5.5", "Opus 5.5"],
    ["Claude Opus 5.5", "Opus 5.5", "Opus 5.5"],
    ["claude-team / claude-opus-5-5", "Opus 5.5", "Opus 5.5"],
    ["anthropic/claude-opus-5-5", "Opus 5.5", "Opus 5.5"],
    ["Fable 5.2", "Fable 5.2", "Fable 5.2"],
    ["claude-fable-5-2", "Fable 5.2", "Fable 5.2"],
    ["claude-team / claude-fable-5-2", "Fable 5.2", "Fable 5.2"],
    ["claude-fable-5", "Fable 5", "Fable 5"],
    ["claude-opus-4-20250514", "Opus 4", "Opus 4"],
    ["claude-opus-4-1-20250805", "Opus 4.1", "Opus 4.1"],
    ["claude-team / claude-opus-4-5-20251101", "Opus 4.5", "Opus 4.5"],
    ["claude-sonnet-4-5-20250929", "Sonnet 4.5", "Sonnet 4.5"],
    ["claude-haiku-4-5-20251001", "Haiku 4.5", "Haiku 4.5"],
    ["Haiku 4.5", "Haiku 4.5", "Haiku 4.5"],
    ["claude-3-7-sonnet-20250219", "Sonnet 3.7", "Sonnet 3.7"],
    ["claude-3-5-haiku-20241022", "Haiku 3.5", "Haiku 3.5"],
    ["claude-opus-5-5[1m]", "Opus 5.5 (1M)", "Opus 5.5 (1M)"],
    ["us.anthropic.claude-opus-5-5-v1:0", "Opus 5.5", "Opus 5.5"],
    ["claude-opus-5-5@20261001", "Opus 5.5", "Opus 5.5"],
    ["us.anthropic.claude-sonnet-4-5-20250929-v1:0", "Sonnet 4.5", "Sonnet 4.5"],

    // GPT (Pi openai-codex and Codex)
    ["openai-codex / gpt-6.2-astra", "GPT-6.2 Astra", "6.2 Astra"],
    ["gpt-6.2-astra", "GPT-6.2 Astra", "6.2 Astra"],
    ["GPT-6.2-Astra", "GPT-6.2 Astra", "6.2 Astra"],
    ["openai-codex / gpt-5.6-luna (Fast)", "GPT-5.6 Luna (Fast)", "5.6 Luna (Fast)"],
    ["gpt-5.6-luna~fast", "GPT-5.6 Luna (Fast)", "5.6 Luna (Fast)"],
    ["gpt-6-sol", "GPT-6 Sol", "6 Sol"],

    // Gemini (Antigravity)
    ["Gemini 4 Neon", "Gemini 4 Neon", "4 Neon"],
    ["gemini-4-neon", "Gemini 4 Neon", "4 Neon"],
    ["Gemini 4 Carbon", "Gemini 4 Carbon", "4 Carbon"],
    ["gemini-2.5-pro", "Gemini 2.5 Pro", "2.5 Pro"],

    // DeepSeek
    ["DeepSeek / DeepSeek-V4.1-Flash", "DeepSeek V4.1 Flash", "V4.1 Flash"],
    ["deepseek-v4.1-flash", "DeepSeek V4.1 Flash", "V4.1 Flash"],
    ["deepseek-v4-pro", "DeepSeek V4 Pro", "V4 Pro"],
    ["deepseek-flash", "DeepSeek Flash", "Flash"],

    // Other named vendors
    ["grok-4", "Grok 4", "Grok 4"],
    ["kimi-k2", "Kimi K2", "K2"],
    ["glm-4.6", "GLM-4.6", "GLM-4.6"],
  ])("formats %s as %s (phone: %s)", (raw, full, short) => {
    expect(canonicalModelName(raw)).toBe(full);
    expect(specificModelName(raw)).toBe(short);
    expect(canonicalModelName(full)).toBe(full);
  });

  it.each([
    // Claude bare aliases and host labels
    "Opus", "Sonnet", "Haiku", "Fable", "Default (recommended)",
    // Non-GPT OpenAI / Codex names
    "o4-mini", "codex-mini-latest",
    // Non-Gemini Antigravity label
    "Orchestrator (Neon)",
    // Unrecognized vendors / custom names
    "Example", "混元-T1", "qwen3-coder-plus",
  ])("keeps %s unchanged", name => {
    expect(canonicalModelName(name)).toBe(name);
    expect(specificModelName(name)).toBe(name);
  });

  it.each([
    ["custom / Example", "Example"],
    ["tencent / 混元-T1", "混元-T1"],
    ["dashscope / qwen3-coder-plus", "qwen3-coder-plus"],
  ])("only strips the provider path from unrecognized %s", (raw, expected) => {
    expect(canonicalModelName(raw)).toBe(expected);
    expect(specificModelName(raw)).toBe(expected);
  });

  it("keeps distinct variants distinguishable", () => {
    const claudeVariants = [
      "claude-opus-5-5",
      "claude-opus-5-5[1m]",
      "claude-opus-5-5~fast",
      "claude-opus-5-5[1m] (Fast)",
    ].map(canonicalModelName);
    expect(claudeVariants).toEqual([
      "Opus 5.5",
      "Opus 5.5 (1M)",
      "Opus 5.5 (Fast)",
      "Opus 5.5 (1M) (Fast)",
    ]);
    expect(new Set(claudeVariants).size).toBe(claudeVariants.length);

    expect(canonicalModelName("gpt-5.6-luna")).toBe("GPT-5.6 Luna");
    expect(canonicalModelName("gpt-5.6-luna~fast")).toBe("GPT-5.6 Luna (Fast)");
    // Variant tag alone does not count as a model name after stripping the vendor word.
    expect(specificModelName("grok-4 (Fast)")).toBe("Grok 4 (Fast)");
  });
});
