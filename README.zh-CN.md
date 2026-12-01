<img src="assets/icon.png" width="96" alt="思考换挡图标：紫色底上的彩虹点阵滑杆">

# 思考换挡 ThinkShift

中文 · [English](README.md)

用滑杆给模型换挡，调节思考强度。

在 Codex Desktop 的外部 Harness 会话或 codexhost Web 中，用原生菜单选好模型，即可在支持的模型上用滑杆调整思考强度。拖动时可以逐档阅读说明，同时在输入框预览信号颜色和格数。松手提交一次，宿主确认后更新档位徽标。面板保持打开，可继续选档；点击面板外或按 Esc 收起。

![模拟输入框中的 GPT-6.2-Astra 六档滑杆，Ultra 已选中](assets/gpt-ultra-zh.png)

*截图来自本地模拟界面。浅色主题使用石墨灰网点；Ultra 的彩色网点沿轨道移动。系统开启「减少动态效果」时显示静态网点。*

## 操作

- 滑块随指针连续移动。轨道沿用 0.1.2 从左细到右宽的点带。拖动时波峰跟着手柄前推，往回拖时折返。停住后恢复缓慢的自动波动。所有档位的彩虹流光均为六秒一圈。滑块经过可用刻度时轻轻吸附，继续拖动即可越过。说明区按当前宽度预留最长说明需要的空间。等待宿主确认时，滑块上的三个点会依次亮起。拖动时面板右上角实时显示档位名称。也可以点按滑轨选档，或按 Esc 取消拖动。
- 滑杆获得焦点后，方向键逐档移动，Home 和 End 跳到两端。停键 400 毫秒后提交，Enter 或空格立即提交。宿主正在提交时，滑杆暂时禁用。
- 输入框的信号格按当前模型的档位从浅蓝紫过渡到亮紫，缓慢呼吸。自动档使用淡紫色，关闭推理时信号静止。「减少动态效果」保留各档颜色，关闭呼吸动画。最低档的滑块左侧也能看到一小段彩虹网点。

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
| codexhost Web / native-shell | 在当前模型的原生档位菜单中读取选项及顺序。自定义档位保留原名，选择后点击对应的原生按钮。菜单按滑杆的实际高度定位。 |

输入框直接读取模型按钮上的当前档位。在 Web 和 Codex Desktop 外部 Harness 会话中，输入框按钮统一显示规范模型名，不再因 API、订阅或代理来源而各异——例如 `claude-opus-5-5`、`Claude Opus 5.5` 和 `claude-team / claude-opus-5-5` 均显示为 `Opus 5.5`，`openai-codex / gpt-6.2-astra` 显示为 `GPT-6.2 Astra`，认不出的名字只去掉提供方路径。手机上在规范名基础上去掉开头厂商词（去掉后只剩版本号时保留厂商词，如 `Grok 4`、`GLM-4.6`），如 `6.2 Astra`、`4 Neon`、`V4.1 Flash`，并将模型简称（12.5px / 行高 15px）与档位小字徽标（10px / 行高 12px，间距 1px）上下两行叠放在原 28px 按钮高内，工具栏高度不变，避免 Codex 多一个闪电按钮时把模型名挤成单字。电脑端保持单行布局，按钮被挤窄时先缩短模型名，档位徽标保持完整。模型选择菜单、悬停提示、无障碍名称和档位缓存始终保留各来源原名，不同来源的同名模型不共享档位。同一台主机上核实过的 Harness、模型和语言的档位目录用于显示信号强度，新开对话、切回旧对话、发送首条消息后，以及页面刷新或插件重新加载后都会沿用。本机的所有会话共用一份目录，远程主机各自独立。目录只记录主机标识、Harness、模型名和档位名，不含会话内容或会话 ID。某个模型还从未展开过菜单时，信号仍为紫色：格数按同一 Harness 其他模型的档位估计，没有可参照的档位时按通用强度顺序估计；展开一次后改用该模型的实际刻度。选档期间宿主会把 Harness 图标暂时换成加载圈，插件沿用这个输入框已确认的 Harness，滑杆不会重建或闪动。[选择器依据](docs/dom-contracts.md)

## 安装

- **从插件市场安装**：在 CodexHost 的插件中心搜索「思考换挡」或 ThinkShift，安装后启用。
- **离线安装**：从 [Releases](https://github.com/sduhantao-maker/codexhost-thinkshift/releases) 下载 `model-tier-picker-<版本>.zip`，在插件中心选择导入本地 .zip。

扩展 ID 为 `model-tier-picker`。0.2.0 之前名为「模型档位选择」，旧版本可以直接升级。

若从源码打包，请在仓库根目录使用 Node.js 24 或更高版本运行以下命令。

```sh
npm ci
npm run check
npm run package
```

图标源文件是 `assets/icon.svg`，用 `python3 scripts/draw-icon.py` 重新生成 `assets/icon.png`（需要 Google Chrome 和 Pillow）。

## 隐私与许可证

插件不联网，不读取对话正文。它在本地读取模型控件，用户选档时调用对应的原生按钮。原生 Codex 控件的可选诊断默认关闭。手动开启后，只为无法识别的菜单记录脱敏结构，写入本地插件存储和调试控制台。

本项目使用 [LGPL-3.0-only](LICENSE)。
