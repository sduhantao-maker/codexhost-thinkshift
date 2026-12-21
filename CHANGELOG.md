# 更新日志 / Changelog

## 0.2.7

- 修复 CodexHost 0.51.0 起打开模型菜单时不显示滑杆、仍是原生「思考强度」列表的问题（[#2](https://github.com/sduhantao-maker/codexhost-thinkshift/issues/2)）。0.51.0 在档位列表和模型列表开头各加了一个空的滑动高亮指示条，插件现在会跳过它，滑杆和模型列表样式恢复正常。感谢 @zhouxin916336322-glitch 的详细报告和定位。
- 适配 CodexHost 0.52.0 的手机工具栏：宿主把角色按钮固定在发送按钮旁、只显示头像。插件不再改动这个角色按钮，模型按钮按实际剩余宽度显示名字和档位。
- Fixed the slider missing from the model menu since CodexHost 0.51.0, which still opened the native thinking list ([#2](https://github.com/sduhantao-maker/codexhost-thinkshift/issues/2)). CodexHost 0.51.0 starts the tier list and the model list with an empty sliding highlight indicator; the plugin now skips it, so the slider and the model list styles are back. Thanks to @zhouxin916336322-glitch for the detailed report and diagnosis.
- Adapted to the CodexHost 0.52.0 phone toolbar, which pins the Role button beside the send button and shows only its avatar. The plugin leaves that Role button alone, and the model button sizes its name and tier to the space actually left.

## 0.2.6

- 修复 Web 模型列表的两处显示问题（[#1](https://github.com/sduhantao-maker/codexhost-thinkshift/issues/1)）：选中行的高亮只盖住模型名，右侧星标另有一块浅色底；搜索框的占位文字贴着输入框左边缘。现在选中和悬停的底色铺满整行，星标和模型名在同一块高亮里；搜索框保留左右留白，不再被宿主样式清零。
- Fixed two display problems in the Web model list ([#1](https://github.com/sduhantao-maker/codexhost-thinkshift/issues/1)): the selected row's highlight covered only the model name while the star on the right sat on a separate lighter patch, and the search placeholder touched the left edge of the field. Selected and hover fills now span the whole row, star included, and the search field keeps its side padding instead of having it reset by the host's styles.

## 0.2.5

- 修复 codexhost 0.33.0 加入“角色”后插件失效：绑定角色时，输入框曾只剩宿主原样的模型名。现在电脑和手机上的信号格、规范模型名、档位徽标和滑杆都恢复正常。
- 手机工具栏改为按实际剩余空间自动分配：
  - 先保证模型完整名字。必要时去掉信号格，档位徽标仍显示档位。
  - 再让角色按钮依次让位：去掉头像，然后改用简称（例如“总控工程师”显示为“总控”），最后截断。角色按钮不会只剩头像。
  - 有空余时补回箭头。
  - 模型按钮至少保留信号格宽度，保证点得到。
- 角色按钮的悬停提示和无障碍名称保持完整角色名。电脑端单行布局不变。Codex Desktop 不受影响。
- Fixed ThinkShift stopping on codexhost 0.33.0 when a session is bound to a Role, where the composer fell back to the host’s plain model name. Signal bars, canonical model names, tier badges and the slider now work again on both desktop and phones.
- The phone toolbar now allocates width automatically from the actual remaining space:
  - Keeps the full model name first, hiding the signal bars only when needed while the tier badge still shows the tier.
  - Steps the Role button down in order: drops its avatar, switches to a short name (such as “总控” for “总控工程师”), and finally truncates. The Role button never collapses to avatar-only.
  - Restores the chevron when room remains.
  - Keeps at least the signal bar width on the model button so it stays tappable.
- The Role button’s tooltip and accessible name keep the full role name. Desktop keeps its single-row layout. Codex Desktop is unchanged.

## 0.2.4

- 输入框上的模型按钮现在统一显示规范模型名，不再随 API、订阅或代理来源各写各的：Web 电脑端和 Codex Desktop 外部 Harness 会话显示规范全名（例如 `claude-opus-5-5`、`Claude Opus 5.5`、`claude-team / claude-opus-5-5`、`us.anthropic.claude-opus-5-5-v1:0` 与 `claude-opus-5-5@20261001` 均显示为 `Opus 5.5`，`claude-opus-5-5[1m]` 显示为 `Opus 5.5 (1M)`，`openai-codex / gpt-6.2-astra` 显示为 `GPT-6.2 Astra`，`gpt-5.6-luna~fast` 与 `openai-codex / gpt-5.6-luna (Fast)` 均显示为 `GPT-5.6 Luna (Fast)`，`DeepSeek / DeepSeek-V4.1-Flash` 显示为 `DeepSeek V4.1 Flash`，`gemini-2.5-pro` 显示为 `Gemini 2.5 Pro`，`grok-4`、`kimi-k2`、`glm-4.6` 分别显示为 `Grok 4`、`Kimi K2`、`GLM-4.6`）。认不出的名字只去掉提供方路径，其余原样保留。
- 手机上模型名和档位徽标改为上下两行叠放：简称在上（在规范全名基础上去掉开头厂商词，去掉后只剩版本号时保留厂商词，如 `Grok 4`、`GLM-4.6`；例如 `GPT-6.2 Astra` 显示为 `6.2 Astra`、`DeepSeek V4.1 Flash` 显示为 `V4.1 Flash`、`Opus 5.5` 保持不变），档位小字徽标在下。原因是 Codex 在工具栏多一个闪电按钮时，原来的单行排法只剩约 10px 给模型名，名字会被挤成「6…」。改为上下两行后，名字和徽标不再争抢同一行的宽度：宽 430 时，对照的六种组合名字都完整显示；宽 393 加闪电按钮时，模型按钮只剩 65px，名字仍会截断。工具栏高度不变，电脑单行布局与让位顺序不变。
- 仅改动输入框按钮的显示文字：模型选择菜单、搜索框、思考卡入口、按钮悬停提示与无障碍名称、以及 `modelKey` 和本地档位缓存均继续保留宿主原名，不同来源的同名模型不共享档位。无法核验结构或回退原生控件时，宿主原名照常显示。Codex Desktop 原生 Codex 会话不变。
- Unified composer model button names across API, subscription and proxy sources: desktop Web and external Harness sessions in Codex Desktop now show canonical full names (such as `Opus 5.5` for `claude-opus-5-5`, `Claude Opus 5.5`, `claude-team / claude-opus-5-5`, `us.anthropic.claude-opus-5-5-v1:0` and `claude-opus-5-5@20261001`; `Opus 5.5 (1M)` for `claude-opus-5-5[1m]`; `GPT-6.2 Astra` for `openai-codex / gpt-6.2-astra`; `GPT-5.6 Luna (Fast)` for both `gpt-5.6-luna~fast` and `openai-codex / gpt-5.6-luna (Fast)`; `DeepSeek V4.1 Flash` for `DeepSeek / DeepSeek-V4.1-Flash`; `Gemini 2.5 Pro` for `gemini-2.5-pro`; and `Grok 4`, `Kimi K2`, `GLM-4.6` for `grok-4`, `kimi-k2`, `glm-4.6`). Unrecognized names drop only their provider path and stay verbatim.
- On phones, the model name and tier badge now stack in two rows inside the same button and toolbar height: the short name on top (dropping the leading vendor word from the canonical name unless only a version would remain, keeping `Grok 4` and `GLM-4.6`, so `GPT-6.2 Astra` reads `6.2 Astra`, `DeepSeek V4.1 Flash` reads `V4.1 Flash`, and `Opus 5.5` stays `Opus 5.5`) with a smaller tier badge underneath. In the previous single-row layout, adding Codex’s lightning Fast button left only about 10px for the model name, cutting it down to “6…”. With the stacked layout, all six comparison combinations show their full names at 430 width; at 393 width with the Fast button, the model button is down to 65px so the name still truncates. Toolbar height is unchanged, and desktop keeps its single-row layout and squeeze order.
- Display only: model menus, search, thinking card entries, button tooltips, accessible names, `modelKey`, and stored tier directories keep the host’s original names so sources with different tier sets stay isolated. When falling back to native controls, the host’s original name remains visible. Native Codex sessions in Codex Desktop are unchanged.

## 0.2.2

- 修复手机上输入框的档位徽标被挤成半个字母的问题（例如 Max 只剩一截 M）。模型按钮放不下时，现在先缩短模型名，档位徽标保持完整。以 Claude Code 的 Max 为例，宽 384 点及以上的屏幕都能完整显示。更窄的屏幕连模型名都放不下，徽标才在按钮内加省略号，不会压到旁边的 Harness 按钮。电脑上模型按钮被挤窄时也按这个顺序让位，宽度足够时显示不变。
- 手机上的模型名改为显示具体型号：去掉提供方路径和开头的厂商名，例如 claude-opus-5-5 显示为 opus-5-5，GPT-6.2-Astra 显示为 6.2-Astra。放不下时从末尾省略，型号的开头始终可见。手机上档位徽标的左右留白从 6 像素减为 4 像素，宽 440 点的屏幕能完整显示 opus-5-5 和 Max。电脑上仍显示完整名称，按钮的悬停提示和无障碍名称不变。
- Fixed the composer tier badge being squeezed to a sliver on phones, with Max showing only part of the M. When the model button runs out of room, the model name now shortens first and the tier badge stays whole. With Claude Code’s Max, screens 384 points wide and up show it in full. Only on narrower screens, where the model name no longer fits at all, does the badge ellipsize, and it stays inside the button instead of running into the Harness button. A squeezed model button on desktop yields in the same order; with enough room nothing changes.
- On phones the model name now shows the specific model. The provider path and a leading vendor name are dropped, so claude-opus-5-5 reads opus-5-5 and GPT-6.2-Astra reads 6.2-Astra. When even that does not fit, it is cut from the end, so the start of the model name stays visible. The tier badge’s side padding on phones goes from 6 to 4 pixels, which fits opus-5-5 beside Max on a 440-point screen. Desktop keeps the full name, and the button’s tooltip and accessible name are unchanged.

## 0.2.1

- 修复新对话中切换档位时面板闪动：宿主在选档期间会把 Harness 图标换成加载圈，插件不再因此重建滑杆，滑块不再跳回旧档位，说明文字和面板高度保持不变。
- 输入框信号格不再显示灰色：还没展开过菜单的模型（例如 Antigravity 的 Gemini 4 Carbon）按同一 Harness 其他模型的档位或通用强度顺序估计格数，仍为紫色；展开一次后改用实际刻度。
- 已记住的档位只增不清：刷新模型目录、换用其他模型都不再清空其他模型的记录。使用常见档位名称的提供方（如 DeepSeek）也显示档位说明。
- Fixed the panel flickering when changing tiers in a new conversation: the host shows a spinner instead of the Harness icon while a selection is pending, and the picker no longer rebuilds its slider, snaps the thumb back or drops the description.
- The composer signal is no longer gray: models whose menu has not been opened yet, such as Gemini 4 Carbon in Antigravity, are ranked from the same Harness’s other models or the usual strength order and stay purple until their own stops are read.
- Remembered tiers only grow or get corrected: a model directory reload or reading another model no longer clears them. Providers that use the usual tier names, such as DeepSeek, also show tier descriptions.

## 0.2.0

- 更名为「思考换挡」（ThinkShift），换用新图标，补充插件市场的详情介绍，并上架 CodexHost 插件市场。扩展 ID 仍为 `model-tier-picker`，已安装的版本可以直接升级，已记住的档位也会保留。
- Renamed to ThinkShift with a new icon and store details, and listed in the CodexHost extension market. The extension ID stays `model-tier-picker`, so existing installs upgrade in place and keep their remembered tiers.

## 0.1.22

- 修复新开对话、发送首条消息后或页面刷新后，输入框的信号格和档位徽标变灰，需要重新展开模型菜单才恢复紫色的问题。已核实的档位目录改为按主机共享，并保存在浏览器本地；本机所有对话共用，远程主机各自独立。Harness 标识短暂变化或菜单暂时无法核实时，也不再清空已记住的档位。
- Fixed the composer signal and tier badge turning gray in new conversations, after the first message or after a reload until the model menu was opened again. Verified tier directories are now shared per Host and kept in local browser storage: local conversations share one, remote Hosts stay separate. Brief Harness identity changes and menus that cannot be verified no longer erase remembered tiers.

## 0.1.21

- 每个滑杆档位都有彩虹波浪。最低档也会在滑块左侧露出一段彩色网点，开启「减少动态效果」时保留静态彩虹。
- Every slider stop shows the rainbow wave, including a short visible band at the lowest stop. Reduce Motion keeps the colors still.

## 0.1.20

- 移除滑杆下方的档位按钮行。拖动时，面板右上角实时显示当前经过的档位；松手提交。
- Removed the tier buttons beneath the slider. The upper-right badge previews each tier as you drag. Release to select it.

## 0.1.19

- 滑杆下方的档位名称统一排成一行。空间充足时水平显示，拥挤时一同倾斜，各档仍对齐自己的刻度。
- Tier labels share a single row. They stay horizontal when space permits and tilt together in narrower pickers.

## 0.1.18

- 滑轨按当前模型的档位顺序，在最高可选档显示彩虹流光。例如，DeepSeek 的 Max 和六档 GPT 的 Ultra 都会点亮彩虹。
- The slider shows its rainbow at each model’s highest selectable tier, including DeepSeek Max and six-tier GPT Ultra.

## 0.1.17

- 「思考强度」面板右上角的档位标签也使用首字母大写，打开面板和拖动预览时均显示 Ultra、Max 等名称。
- Capitalized the tier badge in the picker header, including while dragging between tiers.

## 0.1.16

- 左侧信号灯使用四根固定 3 像素宽的柱子和 1 像素等距留白，修正加粗后柱间空隙看起来一宽一窄的问题。
- Fixed uneven-looking gaps in the composer signal with four fixed 3-pixel bars spaced 1 pixel apart.

## 0.1.15

- 模型名称左侧的每根信号条从 2.5 像素加宽至 3 像素，格间距仍为 1.5 像素。
- Widened each composer signal bar from 2.5 to 3 pixels with the same 1.5-pixel gap.

## 0.1.14

- 模型名称右侧的档位徽标首字母大写，例如 Ultra 和 Max。
- Capitalized the first letter of the tier badge beside the model name, including Ultra and Max.

## 0.1.13

- 移除模型名称左侧信号格的紫色外发光，颜色和呼吸效果只显示在各根信号条内。
- Removed the outer glow from the composer signal so its color and breathing effect stay inside the bars.

## 0.1.12

- 输入框信号格和档位徽标恢复 0.1.10 的配色与呼吸效果。浅色菜单中的普通档改用更深的石墨灰网点，Ultra 的彩点也加深，左端波纹更清楚。
- Restored the 0.1.10 composer signal and badge. The light picker uses darker graphite dots for ordinary tiers and deeper rainbow dots at Ultra, with more contrast toward the left of the band.

## 0.1.11

- 浅色主题下，输入框的已点亮信号格和已知档位徽标使用更深的紫色。高光从左到右经过亮格，再扫过徽标底色。开启「减少动态效果」后保留静态深色。
- In the light theme, the composer uses deeper purple for lit signal bars and ranked badges. A highlight travels across the lit bars and the badge. Reduce Motion keeps the high-contrast colors static.

## 0.1.10

- 松手提交档位后可以在同一面板继续调整。点击面板外或按 Esc 可关闭菜单。滑块经过每个可用刻度时会短暂吸附。说明区按当前菜单宽度预留本模型最长说明所需的高度。
- Tier changes keep the picker open for further adjustments. Click outside or press Escape to dismiss it. The thumb catches gently at each available notch. The panel reserves enough room for the longest description at its current width.

## 0.1.9

- 修复模型菜单打开时滑杆先在高处闪现、随后贴回按钮的问题。首次显示前检查宿主实际提交的菜单位置；校准期间仍可测量菜单尺寸。
- Fixed a flash above the model button on opening. The picker checks the host’s committed placement before showing the slider and keeps the menu measurable during that update.

## 0.1.8

- 独立桌面和 Web 菜单按滑杆实际高度定位。首次展开、切换模型子菜单或文字换行时，菜单会跟随输入框按钮。
- 模型的可选档位和顺序取自当前菜单。自定义档位沿用宿主名称并通过原生按钮提交。切回对话时，输入框直接显示当前档位；此前核实过的目录也会恢复相应的信号强度。
- The native shell and Web picker remeasure the open menu after the slider changes its size. The current model’s native menu supplies the tier order and custom labels. Returning to a conversation restores its badge immediately and reuses its verified tiers when available.

## 0.1.7

- 修复 CodexHost 0.28.1 独立桌面和 Web 中打开思考强度菜单后仍显示逐项列表的问题。更新了菜单结构识别，继续使用宿主的档位按钮提交选择。
- Fixed the tier list remaining visible in the CodexHost 0.28.1 native shell and Web UI. The picker now recognizes the updated menu structure and commits through the host’s native tier controls.

## 0.1.6

- 拖动时，波峰跟随手柄的位移推进，往回拖时也跟着折返。停手后平滑回到 0.1.5 的缓慢波动。点带仍是左细右宽，Ultra 沿用原有的六秒彩虹和柔光。
- The wave follows the thumb’s travel and reverses on the return stroke. When the pointer stops, the band eases back into the 0.1.5 idle flow. The taper, Ultra colors and six-second glow cycle are preserved.

## 0.1.5

- 采用 0.1.2 的点阵、点带宽度、Ultra 彩虹和柔光，仅让原轮廓中的波峰向前移动。开启「减少动态效果」时显示原静态轮廓。
- Restored the 0.1.2 dot spacing, tapered band, Ultra palette and glow. A traveling wave moves the two band edges together. Reduce Motion uses the original static outline.

## 0.1.4

- 恢复细点阵轨道，普通档显示银白亮带，极限档显示柔和彩色。拖动时点距固定，亮部随手势移动，停手后继续流过已填充的区域。开启「减少动态效果」时显示静态点阵。
- Restored the fine dotted track. A silver wave passes through the grid at ordinary tiers and takes on soft colors at the extreme tiers. Dragging shifts the wave while dot spacing stays fixed. Reduce Motion keeps the grid still.

## 0.1.3

- 拖动滑块会在轨道里推起水波。慢拖时波纹较浅，快速折返时可看到前后两道波相遇。停手后余波逐渐平息。「减少动态效果」使用静态轨道。
- Dragging sends a ripple through the track. Slow movements produce a smaller wave, and reversing direction sends a second wave through the first. The wake settles when the pointer stops. Reduce Motion uses the still track.

## 0.1.2

- 输入框信号格随档位从浅蓝紫过渡到亮紫。拖动时预览颜色和格数，松手后档位徽标在宿主确认时更新。开启「减少动态效果」时用静态颜色显示各档。
- The composer signal changes from periwinkle to violet across each model’s tiers. Dragging previews the color and bar count. The badge updates on confirmation. Reduce Motion keeps the tier colors steady.

## 0.1.1

- 滑块和网点随指针连续移动，松手吸附到最近一档。等待宿主确认时保留所选位置，以三个光点提示进度。输入框在宿主确认后更新信号格。
- The thumb and dotted track follow the pointer continuously and snap to the nearest tier on release. Three dots indicate a pending selection. The composer bars update when the host confirms the tier.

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
