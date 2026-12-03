<img src="assets/icon.png" width="96" alt="ThinkShift icon: a rainbow dotted slider on a violet tile">

# ThinkShift

[中文](README.zh-CN.md) · English

Shift a model’s reasoning effort with a slider.

In external Harness sessions in Codex Desktop and in codexhost Web, choose a model in the native menu and use the slider to adjust its reasoning effort when supported. Drag to preview the tier’s description, signal color and bar count. Release to submit. The composer badge shows the tier confirmed by the host. The picker stays open for further adjustments. Click outside or press Escape to dismiss it.

![A local demo of the six-stop GPT-6.2-Astra slider with Ultra selected](assets/gpt-ultra-light-en.png)

*Local demo with synthetic data. The rainbow dots move along the Ultra track and stay still when Reduce Motion is enabled.*

## Using the slider

- The thumb follows the pointer. The dotted band has the 0.1.2 taper. Dragging pushes the crests along the track. Reversing the drag pulls them back. When the thumb holds still, the slower idle wave resumes. The rainbow cycles every six seconds at every stop. The thumb catches gently at each available notch. Text can wrap within the space reserved for this model’s longest description. Three dots pulse while the host confirms the selection. The upper-right badge previews each tier as you drag. You can also click the track to select a tier or press Esc to cancel a drag.
- With the slider focused, use the arrow keys to step through the tiers or Home and End to jump to an endpoint. The selection is submitted 400 ms after the last arrow or endpoint key. Enter and Space submit immediately. The slider is disabled while the host is applying a selection.
- The composer signal breathes slowly and changes from periwinkle to violet across the current model’s tiers. Auto uses a muted purple. Off is still. Reduce Motion preserves the colors and stops the pulse. A short stretch of rainbow remains visible to the left of the thumb even at the lowest tier.

## Why the number of stops varies

Each Harness advertises reasoning options in its catalog, and each model declares the subset it supports. The picker reads the options exposed by the native control in their original order. Two or more strength levels get a slider. One gets a static chip. With no levels, the native picker remains in place. The `auto`, `default` and `provider-default` options appear separately as Auto. When present, `off` is a stop on the scale.

These examples come from codexhost 0.26.1. The active catalog determines what appears at runtime.

| Harness / model | Options in the catalog |
| --- | --- |
| Codex | GPT-6.2-Astra and GPT-6.2-Sol have six levels from `low` to `ultra`. GPT-6-Luna and GPT-5.6-Luna have five, ending at `max`. |
| Claude Code | The full catalog has eight options, seven stops plus Auto. Some models omit `off`. Haiku 4.5 has only `off` and `auto`. Opus 4.5 offers `off, auto, low, medium, high`. Opus 4.6 also offers `max`. |
| Pi | Some models offer `off, minimal, low, medium, high, xhigh, max`. Others offer only `off`. |
| Antigravity / Gemini | Depending on the model, there are three, four or zero levels. |
| DeepSeek Harness | `off, low, high, max`. |
| WorkBuddy | One example offers `high, enabled`. Other models in the sample have no levels. |

The Opus 4.6 demo screenshot shows only `low, medium, high, max`. The live picker also shows `off` and `auto` when the model advertises them.

## Host behavior

| Surface | What to expect |
| --- | --- |
| External Harness in Codex Desktop | The picker reads and activates the host’s own tier buttons. Models with no levels or only `off` keep their native controls. |
| Native Codex session in Codex Desktop | In Codex Framework 158.0.8127.89 a Power stop can change both the model and its reasoning effort. The entire Power picker stays native. |
| codexhost Web / native-shell | The current model’s native menu supplies the options and their order. Custom tiers keep their labels and submit through their original buttons. The menu uses the slider’s measured height for positioning. |

The composer reads the current tier from its native button. Across Web and external Harness sessions in Codex Desktop, the composer button shows a unified canonical model name regardless of API, subscription or proxy naming — for example, `claude-opus-5-5`, `Claude Opus 5.5` and `claude-team / claude-opus-5-5` all read `Opus 5.5`, `openai-codex / gpt-6.2-astra` reads `GPT-6.2 Astra`, and unrecognized names drop only their provider path. On phones the leading vendor word is dropped when a model word remains (`6.2 Astra`, `4 Neon`, `V4.1 Flash`, while `Grok 4` and `GLM-4.6` stay whole), and the short name stacks above a compact tier badge inside the 28px button height without changing toolbar height. Phone toolbar width is allocated dynamically from the actual remaining space: the model button keeps its full name first (hiding the redundant signal bars only when needed while the tier badge still shows the tier), then a bound Role button yields in order — dropping its avatar, switching Chinese role titles to a short name, and truncating down to at least two Han characters or three letters — without ever collapsing to avatar-only; the chevron is restored when room remains, and the model button always keeps at least the 15px signal bars so it stays tappable. Desktop keeps its single-row layout where a squeezed button shortens the model name first and keeps the tier badge whole, leaving bound Role buttons unchanged. Model menus, tooltips, accessible names and cached tier directories always keep each source’s and role’s original names, so different sources with the same canonical name never share tiers. Options verified on the same Host for the Harness, model and language set its signal strength in new conversations, after the first message, on return to a conversation, and after a page reload or extension reload. Local conversations share one directory; each remote Host has its own. The stored directory holds only Host, Harness, model and tier names, never conversation content or IDs. Before a model’s menu has been opened, its signal stays purple: the bars are estimated from the same Harness’s other models, or from the usual strength order when none applies. Opening the menu once switches to the model’s own stops. While a selection is pending the host briefly shows a spinner instead of the Harness icon; the picker keeps the Harness this composer already confirmed, so the slider is not rebuilt and does not flicker. [DOM contracts](docs/dom-contracts.md)

## Install

- **From the extension market**: In the CodexHost extension center, search for ThinkShift or 思考换挡, install it and enable it.
- **Offline**: Download `model-tier-picker-<version>.zip` from [Releases](https://github.com/sduhantao-maker/codexhost-thinkshift/releases) and import it as a local .zip in the extension center.

The extension ID is `model-tier-picker`. Before 0.2.0 it was called Model Tier Picker; earlier installs upgrade in place.

To build the package from source, run these commands from the repository root with Node.js 24 or later.

```sh
npm ci
npm run check
npm run package
```

The icon source is `assets/icon.svg`. Run `python3 scripts/draw-icon.py` to regenerate `assets/icon.png` (requires Google Chrome and Pillow).

## Privacy and license

The extension makes no network requests and does not read conversation text. It inspects the model controls locally and activates the corresponding native button when you select a tier. Optional diagnostics for the native Codex picker are off by default. When explicitly enabled, they record a redacted outline of an unrecognized menu in local extension storage and the debug console.

[LGPL-3.0-only](LICENSE)
