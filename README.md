# Model Tier Picker

[中文](README.zh-CN.md) · English

In external Harness sessions in Codex Desktop and in codexhost Web, choose a model in the native menu and use the slider to adjust its reasoning effort when supported. Drag to preview each tier’s description and release to select it. Signal bars and a badge on the composer button show the tier confirmed by the host.

![A local demo of the six-stop GPT-6.2-Astra slider with Ultra selected](assets/gpt-ultra-light-en.png)

*Local demo with synthetic data. The rainbow dots move along the Ultra track and stay still when Reduce Motion is enabled.*

## Using the slider

- Click a label or the track to select a tier immediately. Cancelling a drag restores the host’s current value.
- With the slider focused, use the arrow keys to step through the tiers or Home and End to jump to an endpoint. The selection is submitted 400 ms after the last arrow or endpoint key. Enter and Space submit immediately. The slider is disabled while the host is applying a selection.
- Only `ultra` and `ultracode` have the rainbow fill, pink badge and four pink bars. A model that tops out at `max` keeps the standard colors. The picker supports English and Chinese, light and dark themes, and reduced motion.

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
| codexhost Web / native-shell | Open the menu once so the picker can match each label to a unique native id. The verified mappings cover Codex, Claude Code, Pi, GitHub Copilot and local Antigravity. DeepSeek, WorkBuddy, remote Antigravity and ambiguous controls keep the native menu. |

Before the model menu first opens, the Web composer keeps its native chip and shows no extension signal bars. The Web adapter caches verified options in memory for the current session, keyed by Harness and model. It clears the cache when it observes a Harness or catalog change and checks the options again when the menu opens. [DOM contracts](docs/dom-contracts.md)

## Install

In codexhost 0.26.1, open **Settings → Plugins → Import plugin → Local .zip**, select `dist/model-tier-picker.zip`, confirm the import and enable **Model Tier Picker**.

To build the package from source, run these commands from the repository root with Node.js 24 or later.

```sh
npm ci
npm run check
npm run package
```

Version 0.1.0 has been checked with automated tests and local browser fixtures. Import, activation and interaction in the installed host still await verification.

## Privacy and license

The extension makes no network requests and does not read conversation text. It inspects the model controls locally and activates the corresponding native button when you select a tier. Optional diagnostics for the native Codex picker are off by default. When explicitly enabled, they record a redacted outline of an unrecognized menu in local extension storage and the debug console.

[LGPL-3.0-only](LICENSE)
