# 更新日志 / Changelog

## 0.1.0

### 中文

- Desktop 的两个适配器共用一个观察器。对话流式更新和输入框编辑不会触发模型控件扫描。
- 在 Codex Desktop 的外部 Harness 会话和 codexhost Web / native-shell 中，为可核实的原生思考选项提供滑杆。刻度随当前模型变化，自动模式有独立开关。
- 支持点击选档、拖动预览、松手提交和键盘操作。胶囊显示已选档位与信号格。`ultra` 和 `ultracode` 使用彩虹网点与粉色徽标。提供深浅主题、中英文说明和减少动态效果支持。
- Web 首次展开菜单后核实档位映射，遇到重复标签或无法识别的目录时使用原生控件。Codex Desktop 原生会话继续使用同时选择模型与档位的 Power 控件。

### English

- The two Desktop adapters share one observer. Streaming replies and typing in the composer no longer trigger picker scans.
- Added a slider for verified native reasoning options in external Harness sessions in Codex Desktop and in codexhost Web / native-shell. Stops follow the current model, with a separate Auto switch where available.
- Added click and keyboard selection, live drag previews and a single commit on release. The composer shows the confirmed tier and signal bars. The `ultra` and `ultracode` tiers have rainbow dots and a pink badge. Light and dark themes, English and Chinese descriptions, and reduced motion are supported.
- Web verifies tier mappings on first opening. Ambiguous labels and unrecognized catalogs keep their native controls. Native Codex Desktop sessions retain the Power picker that selects model and effort together.
