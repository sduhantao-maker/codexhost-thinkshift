// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

const styles = readFileSync("src/core/styles.css", "utf8");
// The rules of codexhost 0.33.0 ModelSelect.module.css that compete with the plugin's model panel styles.
const hostStyles = `
.searchRow .search { display: flex; padding: 5px 7px; border-radius: 12px; background: transparent; }
.searchRow .search input { padding: 0; font-size: 12px; }
.modelRow { display: flex; align-items: center; border-radius: 12px; }
.modelRow:hover, .modelRow:has(.optionActive) { background: rgba(38, 49, 72, 0.06); }
.modelRow .modelOption { flex: 1 1 auto; background: transparent; }
.favorite { flex: 0 0 30px; width: 30px; height: 30px; padding: 5px; background: transparent; }
.option { min-height: 34px; padding: 5px 7px; background: transparent; }
`;

afterEach(() => {
  document.body.replaceChildren();
  document.head.replaceChildren();
});

function mountModelPanel() {
  for (const css of [hostStyles, styles]) {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
  }
  const panel = document.createElement("div");
  panel.setAttribute("role", "group");
  panel.setAttribute("data-cx-ext-model-tier-picker-card", "");
  panel.innerHTML = `
    <div class="searchRow">
      <span class="wrap search"><input class="input" type="text" role="searchbox" placeholder="搜索模型..." data-cx-ext-model-tier-picker-search></span>
    </div>
    <div role="menu" id="m-models">
      <div class="modelRow" role="none">
        <button class="option modelOption optionActive" role="menuitemradio" aria-checked="true" title="GPT-6-Luna" data-cx-ext-model-tier-picker-row>GPT-6-Luna</button>
        <button class="favorite" role="menuitem" aria-pressed="false">★</button>
      </div>
      <div class="modelRow" role="none">
        <button class="option modelOption" role="menuitemradio" aria-checked="false" title="GPT-5.6-Luna" data-cx-ext-model-tier-picker-row>GPT-5.6-Luna</button>
        <button class="favorite" role="menuitem" aria-pressed="false">★</button>
      </div>
    </div>`;
  document.body.append(panel);
  const [selectedRow, otherRow] = panel.querySelectorAll<HTMLElement>(".modelRow");
  return {
    search: panel.querySelector<HTMLInputElement>("input")!,
    selectedRow: selectedRow!,
    selectedOption: selectedRow!.querySelector<HTMLElement>(".modelOption")!,
    otherOption: otherRow!.querySelector<HTMLElement>(".modelOption")!,
  };
}

describe("model panel restyled by the card mark", () => {
  it("keeps the search placeholder inset from the edge of its filled field", () => {
    const { search } = mountModelPanel();
    expect(getComputedStyle(search).paddingLeft).toBe("10px");
    expect(getComputedStyle(search).paddingRight).toBe("10px");
  });

  it("fills the whole selected row, favorite included, instead of only the model option", () => {
    const { selectedRow, selectedOption, otherOption } = mountModelPanel();
    // jsdom leaves var() unresolved, which shows which rule won without resolving light-dark().
    expect(getComputedStyle(selectedRow).backgroundColor).toContain("--mtp-selected");
    const clear = ["transparent", "rgba(0, 0, 0, 0)"];
    expect(clear).toContain(getComputedStyle(selectedOption).backgroundColor);
    expect(clear).toContain(getComputedStyle(otherOption).backgroundColor);
  });
});
