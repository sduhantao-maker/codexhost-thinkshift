// A phone composer has room for a few characters of the model name. The provider path and a leading vendor word
// repeat what the Harness icon beside the button already shows, so they go first and the specific model stays.
const vendor = /^(?:claude|gpt|gemini|deepseek|grok|kimi|glm|minimax)[-_ ]+(.+)$/iu;

export function specificModelName(name: string): string {
  const model = name.slice(name.lastIndexOf("/") + 1).trim() || name.trim();
  const rest = vendor.exec(model)?.[1];
  // "grok-4" would leave only a version number, which names nothing on its own.
  return rest && /\p{L}/u.test(rest) ? rest : model;
}
