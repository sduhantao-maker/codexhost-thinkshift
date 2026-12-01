// Unify model names across API, subscription and proxy sources for display only.
// Unrecognized names keep everything after the provider path untouched.
const vendor = /^(?:claude|gpt|gemini|deepseek|grok|kimi|glm|minimax)[-_ ]+(.+)$/iu;
const claudeCloudPrefix = /^(?:[a-z0-9-]+\.)?anthropic\.(?=claude(?:[-_ ]|$))/iu;
const claudeNew = /^claude[-_ ]+(opus|sonnet|haiku|fable)(?:[-_ ]+(\d{1,3}(?:[-.]\d{1,3})*))?$/iu;
const claudeOld = /^claude[-_ ]+(\d{1,3}(?:[-.]\d{1,3})*)[-_ ]+(opus|sonnet|haiku|fable)$/iu;
const claudeBare = /^(opus|sonnet|haiku|fable)[-_ ]+(\d{1,3}(?:[-.]\d{1,3})*)$/iu;
const gptModel = /^gpt[-_ ]+(\d+(?:\.\d+)?[a-z]?)(?:[-_ ]+([a-z0-9.]+(?:[-_ ]+[a-z0-9.]+)*))?$/iu;
const glmModel = /^glm[-_ ]+(\d+(?:\.\d+)?)(?:[-_ ]+([a-z0-9.]+(?:[-_ ]+[a-z0-9.]+)*))?$/iu;
const namedVendor = /^(gemini|deepseek|grok|kimi)[-_ ]+([a-z0-9.]+(?:[-_ ]+[a-z0-9.]+)*)$/iu;
const vendorCasing: Record<string, string> = {
  gemini: "Gemini",
  deepseek: "DeepSeek",
  grok: "Grok",
  kimi: "Kimi",
};

function titleWord(word: string): string {
  return word ? word[0]!.toUpperCase() + word.slice(1).toLowerCase() : "";
}

function titleWords(text: string): string {
  return text.split(/[-_ ]+/u).filter(Boolean).map(titleWord).join(" ");
}

function extractVariants(input: string): { base: string; suffixes: string[] } {
  let base = input;
  const suffixes: string[] = [];
  for (;;) {
    let match: RegExpExecArray | null;
    if ((match = /(?:\s*~fast|\s*\(\s*fast\s*\))$/iu.exec(base))) {
      suffixes.unshift("(Fast)");
      base = base.slice(0, match.index);
    } else if ((match = /\s*(?:\[\s*(\d+[km])\s*\]|\(\s*(\d+[km])\s*\))$/iu.exec(base))) {
      const tag = (match[1] ?? match[2])!.toUpperCase();
      suffixes.unshift(`(${tag})`);
      base = base.slice(0, match.index);
    } else if ((match = /\s*(\([^()]+\))$/u.exec(base))) {
      suffixes.unshift(match[1]!);
      base = base.slice(0, match.index);
    } else {
      break;
    }
  }
  return { base: base.trim(), suffixes };
}

function canonicalClaude(base: string): string | undefined {
  const stripped = base.replace(claudeCloudPrefix, "");
  const hadCloud = stripped !== base;
  if (!hadCloud && !/^(?:claude|opus|sonnet|haiku|fable)[-_ ]/iu.test(stripped)) return;
  const cleaned = stripped.replace(/-v\d+:\d+$/iu, "").replace(/(?:@|[-_ ]+)\d{8}$/u, "");
  let match = claudeNew.exec(cleaned);
  if (match) {
    const series = titleWord(match[1]!);
    return match[2] ? `${series} ${match[2].replace(/-/g, ".")}` : series;
  }
  match = claudeOld.exec(cleaned);
  if (match) return `${titleWord(match[2]!)} ${match[1]!.replace(/-/g, ".")}`;
  if (!hadCloud && (match = claudeBare.exec(cleaned))) {
    return `${titleWord(match[1]!)} ${match[2]!.replace(/-/g, ".")}`;
  }
}

export function canonicalModelName(name: string): string {
  const model = name.slice(name.lastIndexOf("/") + 1).trim() || name.trim();
  if (!model) return "";
  const { base, suffixes } = extractVariants(model);
  let canonical = canonicalClaude(base);
  if (!canonical) {
    let match = gptModel.exec(base);
    if (match) {
      const version = match[1]!.toLowerCase();
      canonical = match[2] ? `GPT-${version} ${titleWords(match[2])}` : `GPT-${version}`;
    } else if ((match = glmModel.exec(base))) {
      canonical = match[2] ? `GLM-${match[1]!} ${titleWords(match[2])}` : `GLM-${match[1]!}`;
    } else if ((match = namedVendor.exec(base))) {
      canonical = `${vendorCasing[match[1]!.toLowerCase()]!} ${titleWords(match[2]!)}`;
    }
  }
  if (!canonical) return model;
  return suffixes.length ? `${canonical} ${suffixes.join(" ")}` : canonical;
}

// A phone composer has room for a few characters of the model name. A leading vendor word
// repeats what the Harness icon beside the button already shows, so it goes first and the specific model stays.
export function specificModelName(name: string): string {
  const canonical = canonicalModelName(name);
  const rest = vendor.exec(canonical)?.[1];
  const core = rest?.replace(/\([^)]*\)/gu, "");
  // "Grok 4" and "GLM-4.6" would leave only a version number, which names nothing on its own.
  return rest && core && /\p{L}/u.test(core) ? rest : canonical;
}
