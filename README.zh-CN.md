# 模型档位选择

中文 · [English](README.md)

在 Codex Desktop 的外部 Harness 会话或 codexhost Web 中，用原生菜单选好模型，即可在支持的模型上用滑杆调整思考强度。拖动时可以逐档阅读说明，松手提交一次。输入框胶囊用信号格和档位徽标显示宿主确认的选择。

![模拟输入框中的 GPT-6.2-Astra 六档滑杆，Ultra 已选中](assets/gpt-ultra-zh.png)

*截图来自本地模拟界面。Ultra 的彩虹网点会沿轨道移动。系统开启「减少动态效果」时显示静态网点。*

## 操作

- 点击刻度或轨道可直接选档。拖动途中取消，滑块回到宿主当前值。
- 滑杆获得焦点后，方向键逐档移动，Home 和 End 跳到两端。停键 400 毫秒后提交，Enter 或空格立即提交。宿主正在提交时，滑杆暂时禁用。
- `ultra` 和 `ultracode` 带彩虹流光、粉色徽标和四格全亮信号。即使 `max` 已是最高档，也使用普通配色。界面支持中英文和深浅色主题。

## 为什么模型的档位数不同

每个 Harness 的模型目录都可以列出思考选项，每个模型再声明自己支持的子集。插件从原生选择器读取该模型实际提供的选项，保留原有顺序。有两项以上强度可选时才画滑杆，一项显示为静态胶囊，零项保留原生界面。`auto`、`default` 和 `provider-default` 单列为「自动」，`off` 仍是一个刻度。

下表举例说明 codexhost 0.26.1 目录中的差异。实际使用时以当前目录为准。

| Harness / 模型 | 目录提供的选项 |
| --- | --- |
| Codex | GPT-6.2-Astra、GPT-6.2-Sol 有 6 档，从 `low` 到 `ultra`。GPT-6-Luna、GPT-5.6-Luna 有 5 档，最高为 `max`。 |
| Claude Code | 全量目录有 8 项，含 7 个刻度和 `auto`。部分模型没有 `off`。Haiku 4.5 只有 `off` 和 `auto`。Opus 4.5 有 `off, auto, low, medium, high`，Opus 4.6 还提供 `max`。 |
| Pi | 部分模型提供 `off, minimal, low, medium, high, xhigh, max`，也有模型仅支持 `off`。 |
| Antigravity / Gemini | 随模型不同，可以有 3 档、4 档或零档。 |
| DeepSeek Harness | `off, low, high, max`。 |
| WorkBuddy | 有的模型提供 `high, enabled`，其余示例模型没有档位。 |

Opus 4.6 的演示截图只画 `low, medium, high, max` 四档。运行时若目录还提供 `off` 和 `auto`，插件照常显示两项。

## 各界面的表现

| 使用场景 | 打开模型菜单后 |
| --- | --- |
| Codex Desktop 中的外部 Harness 会话 | 通过原生档位按钮读取和提交选择。零档和仅 `off` 两种模型直接沿用原生选择器。 |
| Codex Desktop 中的原生 Codex 会话 | Codex Framework 158.0.8127.89 的 Power 刻度可以同时切换模型和思考档位。此版本保留整套原生 Power 控件及其提交行为。 |
| codexhost Web / native-shell | 首次展开并能把每个标签唯一对应到原生 id 后启用滑杆。已覆盖 Codex、Claude Code、Pi、GitHub Copilot 和本地 Antigravity 的可核实选项。DeepSeek、WorkBuddy、远端 Antigravity，以及身份或标签有歧义的控件保留原生界面。 |

首次展开模型菜单前，Web 输入框沿用原生胶囊，不显示插件信号格。Web 将核实过的档位保存在当前会话内存中，按 Harness 和模型区分。观察到目录或 Harness 变化时会清空缓存，下一次展开时重新核实。各界面的选择器依据见 [DOM 契约](docs/dom-contracts.md)。

## 安装

在 codexhost 0.26.1 中依次打开 **设置 → 插件 → 导入插件 → 本地 .zip**，选择 `dist/model-tier-picker.zip`，确认导入并启用「模型档位选择」。

若从源码打包，请在仓库根目录使用 Node.js 24 或更高版本运行以下命令。

```sh
npm ci
npm run check
npm run package
```

版本 0.1.0 已在自动化测试及本地浏览器夹具中验证。真实宿主导入、启用和交互验收仍待进行。

## 隐私与许可证

插件不联网，不读取对话正文。它在本地读取模型控件，用户选档时调用对应的原生按钮。原生 Codex 控件的可选诊断默认关闭。手动开启后，只为无法识别的菜单记录脱敏结构，写入本地插件存储和调试控制台。

本项目使用 [LGPL-3.0-only](LICENSE)。
