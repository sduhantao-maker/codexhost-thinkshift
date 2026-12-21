# 模型选择器 DOM 契约

适用版本为 codexhost `v0.26.1`，提交 `a416aa48e66f2bfa5e5c3ce0e0146fc72ecde8f6`。以下记录上游源代码和适配器可采用的读取方式，尚待宿主实机验证。行号均对应此版本。

## A · Codex Desktop 外部 Harness

主要依据为 [renderer-model-picker.ts](https://github.com/BytePioneer-AI/codex-host/blob/a416aa48/packages/renderer-extension/src/renderer-model-picker.ts)。表中行号均指该文件。

| 对象 | 原生结构与读取方式 | 源码行号 |
| --- | --- | --- |
| 输入框与触发器 | `[data-codexhost-model-control]` 是包裹层，其属性值为 composerId。只选该层直接子级中有 `aria-controls` 的唯一 `button[aria-haspopup="menu"]`。同层还可能有独立的 Fast 按钮。切回 Codex 会话时，宿主把包裹层设为 `display:none`，随后关闭两层菜单；此时跳过 A。 | 426–444、773–775、957–975、1031–1036 |
| 胶囊内容 | 原生按钮按顺序包含模型名 span、`span[data-codexhost-model-thinking]`、选择失败标记。模型名还在第一个原生 span 的 title 中。第二个 span 也可能显示 `resolvedModelLabel`，只有确定其为原生档位时才用 mark 隐藏。末端是错误标记；这里没有 Web 版的箭头或提交转圈。 | 446–483、1005–1030 |
| 主菜单与子菜单 | 先按触发器的 `aria-controls` 通过 `getElementById` 取主菜单，再按其中 `button[data-open-model-menu][role="menuitem"]` 的 `aria-controls` 取模型子菜单。核对两个目标均为 `[role="menu"][popover="manual"]`，且 ID 分别等于该 composerId 加 `-model-menu`、`-model-submenu`。两者都是 body 子节点，关闭时仍在 DOM。 | 485–525、619–650、769–775 |
| 档位 | 读取主菜单的直接子级 `button[data-thinking-option-id][role="menuitemradio"]`，保留 DOM 顺序。原生 id 在 data 属性，label 在首个 span，第二个 span 是勾。按 `aria-checked="true"` 取当前值。根节点还写入 `data-catalog-signature`，其中 `thinkingOptions` 已按当前模型可选 id 从目录过滤；缺少 supported 列表时返回空。跳档时可以出现有效序列而没有选中项，此时 currentIndex 为 −1。 | 208–215、277–304、833–865、989–1003、1052–1058 |
| 0 与 1 档 | 0 档和仅含 `off` 都没有思考标题、档位按钮或空提示，按触发器会直接开模型子菜单。签名中的空数组和单元素数组可以区分这两类，但签名不含当前选中的档位 id。其他单档有原生按钮，按钮 disabled。Haiku 的 `off` 加 `auto` 有两个原生按钮，仍可分别代点。 | 277–304、641–650、844–865、989–994、1052–1058 |
| 模型行、搜索与收藏 | 在子菜单内找 `[data-codexhost-model-row] > button[data-model-id][role="menuitemradio"]`。行容器只带 row 标记；按钮上的 `data-model-id` 才是选择键，可能含 serviceTier 分隔符。用按钮的 `aria-checked` 读当前模型，首个 span 的 title 是名称。同行 `button[data-favorite-model-id]` 对应原始模型 id，`aria-pressed` 表示收藏，不能作模型选择键。搜索为 `input[type="search"]`，模型总数 ≤4 时隐藏，过滤只改变行可见性，收藏可改变行序。 | 386–414、526–534、837–842、878–912、1042–1051 |
| 忙碌、错误与提交 | `trigger[aria-busy="true"]` 表示加载或提交。另查 `trigger.disabled`、当前目标按钮的 `disabled`、重试标记 `data-codexhost-retry-models`。刷新按钮的 `data-refreshing` 仅表示刷新目录。每次用户提交重新在关联菜单查找同 id 的按钮，确认可用且当前值不同，再点击一次。原生委托先关两层菜单、恢复触发器焦点，再发出档位或模型选择。失败沿用原生错误提示。 | 217–249、651–685、691–695、730–738、925–947、979–987、1013–1057 |

触发器再次点击、菜单外 pointerdown 或 Esc 都可关闭。Esc 还会恢复焦点。鼠标移到主菜单的模型入口会打开子菜单。主菜单和子菜单分别发出 toggle；单独打开模型子菜单时，触发器仍可为 `aria-expanded="true"`。挂载前要核对实际打开的是哪一层（135–137、619–685、739–768）。

切换 Harness 会关闭菜单并清除目录签名。模型目录、当前模型名或已过滤的档位变化时，宿主移走旧模型行，对主菜单调用 `replaceChildren()`，然后重新创建按钮。主菜单已打开时，idle/loading 过渡态可能暂留旧内容（833–845、950–1003）。观察子节点与签名变化后，重新取原生按钮和挂载位置；老按钮即使还持有 JS 引用也不能用于提交。

需要按 Harness 区分最近模型时，可在同一 composer 内查找 composerId 相同的 `[data-codexhost-agent-control]`，读它直接子级触发器内的 `span[data-agent]`。模型选择键须保留完整字符串。胶囊要沿用宿主已有压缩宽度，模型触发器最大为 `min(280px, 36vw)`。[renderer-agent-picker.ts L212–270、727–739](https://github.com/BytePioneer-AI/codex-host/blob/a416aa48/packages/renderer-extension/src/renderer-agent-picker.ts#L212) · [harness-models.ts L40–58](https://github.com/BytePioneer-AI/codex-host/blob/a416aa48/packages/shared-contracts/src/harness-models.ts#L40) · [renderer-trigger-chip-style.ts L31–80](https://github.com/BytePioneer-AI/codex-host/blob/a416aa48/packages/renderer-extension/src/renderer-trigger-chip-style.ts#L31)

## C · Web 与 native-shell

主要依据为 [ModelSelect.tsx](https://github.com/BytePioneer-AI/codex-host/blob/a416aa48/apps/web-ui/packages/client/ui-model-selection/src/client/ModelSelect.tsx)。表中行号均指该文件。

| 对象 | 原生结构与读取方式 | 源码行号 |
| --- | --- | --- |
| 输入框与触发器 | 在可见的 `[data-composer-card]` 内筛选 `button[aria-haspopup="menu"][aria-expanded][aria-busy][title]`。核对本地化模型选择 aria-label 及按钮直属结构：图标、模型名 span、可选档位 span、箭头或忙碌指示。Harness 菜单也有相似的 ARIA 属性。展开后必须再按 `aria-controls` 精确关联 portal；仅凭菜单按钮或其相对位置不能接管。 | 604–618、633–695 |
| 主菜单 | 展开时按钮的 `aria-controls` 等于 `<useId>-menu`，由 `getElementById` 定位 body 下的 portal 根。该根有本地化 aria-label 和 aria-busy。其直属的 `[role="menu"]` 思考卡内同时有档位容器及 `button[role="menuitem"][aria-expanded]` 模型入口。关闭时控件移除 `aria-controls`，React 卸载整个 portal。 | 645–695、932–1006 |
| 档位及当前值 | 只遍历思考卡内的 `button[role="menuitemradio"]`。每行第一个 span 的子 span 是 label；`aria-checked` 表示已选值。重建时保留原生顺序。无档位时思考卡保留原生提示。非 Codex 且 provider 未指定默认强度时，可能先插入一项 `Default`，提交值为 undefined；Codex 认识的 id 使用宿主本地化。按钮的 React key 和实际 effort id 均未写入 DOM。 | 206–244、932–979 |
| 模型子面板 | 用户点击或悬停模型入口后才渲染 `[role="group"]` 子面板，其 `[id="<useId>-models"][role="menu"]` 与模型入口展开时的 `aria-controls` 对应。目录超过四项时才有 `input[role="searchbox"]`，其 `aria-controls` 也指向同一模型列表。每个 `[role="none"]` 行内，模型按钮是 `[role="menuitemradio"][id][aria-checked]`，星标是 `[role="menuitem"][aria-pressed]`。模型按钮 id 内的序号随搜索和排序变化，title 是显示名称，DOM 未提供 provider/model 唯一键。 | 153–204、390–411、696–712、741–770、839–918、980–1003 |
| 忙碌与提交 | 触发器的 `aria-busy` 表示存在 pending selection；`disabled` 表示输入框锁定。portal 的 `aria-busy` 还包含目录加载；档位按钮在 pending 时 disabled。实际提交只代点已核实且可用的行。原生先把焦点放回触发器，成功回执到达时，若用户仍处在原来的菜单才关闭；拒绝时显示 toast。同值的原生点击也会关菜单，插件应直接忽略同值提交。 | 243–244、529–589、645–675、681–695、950–976、1007–1016 |

定位触发器要排除同一输入框里的 Fast 和角色/Harness 按钮。上游把三者放在同一个 `conversation.input.model` 插槽，并在模型控件不可用时返回 null。独立的角色/Harness 按钮也有 `aria-haspopup="menu"`、`aria-busy`。中文/英文触发器标签分别来自 `trigger.aria` 系列。Codex 本地化把 xhigh 显示为「超高」或「Extra High」，max 显示为「最大」或「Max」，ultra 显示为「极致」或「Ultra」。这些映射属于 **宿主输入**；插件输出的短标签见 [i18n.ts](../src/core/i18n.ts)。[InputBar.tsx L905](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-conversation/src/client/skeleton/InputBar.tsx#L905) · [ModelControls.tsx L10–26](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-model-selection/src/client/ModelControls.tsx#L10) · [HarnessSelect.tsx L507–581](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-model-selection/src/client/HarnessSelect.tsx#L507) · [locales.ts L32–55、103–126](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-model-selection/src/client/locales.ts#L32)

模型已经选定时，打开菜单先显示思考卡；尚未选定时直接打开模型面板。窄窗可能隐藏仍挂载的思考卡。菜单外 mousedown、焦点离开输入框控件和 portal 都可关闭；Esc 会先从模型子面板返回。原生 root 还处理方向键和 Tab，并可能试图聚焦已被 mark 隐藏的原生按钮。Phase 3 的键盘测试须从触发器进入：验证可以抵达滑杆，滑杆的方向键只移动一次，Esc 仍按宿主方式关闭（251–263、272–298、358–389、413–527、633–644）。[ModelSelect.module.css L143–155、520–540](https://github.com/BytePioneer-AI/codex-host/blob/a416aa48/apps/web-ui/packages/client/ui-model-selection/src/client/ModelSelect.module.css#L143)

0.28.1 的原生 ModelSelect 用触发器位置和 portal 高度设置坐标。插件收起原生档位列表后，在已关联的 portal 上通知宿主重新测量。后续只监听打开菜单的有效尺寸变化，关闭后释放监听。左右子菜单、窄屏替换及顶边避让继续由宿主决定。

0.1.9 在发现新 portal 或目录刷新完成的 DOM 通知中立即接管。若新高度已经生效而宿主尚未提交相应坐标，菜单及其专属背板只参与测量，等提交的位置与触发器对齐后显示。目录刷新时，仍能核实的旧档位可用于显示禁用滑杆，在新目录就绪前不接受提交，也不写入缓存。

0.1.10 在档位提交期间保留面板。Web 端沿用原生选项的提交回调；在确认前将焦点临时移到插件自己的状态提示，确认后把焦点交回当前滑杆。原生的点击外部关闭行为仍然有效。Desktop 外部 Harness 同步收起手动弹层时，插件在同一次选档事件中恢复原弹层。

### 已实现的 Web 映射和缓存

在 0.28.1 的发行包中，`ui-model-selection/client.js` 用 `MenuSurface` 渲染思考卡。`web/assets/index-BJq8mT6r.js` 中的这个组件会在标题前插入一个空的、带 `aria-hidden="true"` 的材质层。适配器识别这层装饰后，再检查标题、原生档位按钮和模型入口。0.1.6 按三个直属子元素解构思考卡，遇到这第四项会回退到原生列表。

0.51.0 起，思考卡的档位容器和模型列表都由 `SlidingListHighlight` 渲染，容器的第一个子节点是一个空的 `<span aria-hidden="true">` 滑动指示条。适配器读取档位按钮、无档位提示和模型行时跳过这类空的装饰节点（`aria-hidden="true"`、无 role、无 tabindex、无内容），不给它加任何标记。`nativeChildren()` 不做这层过滤，因为模型按钮里的图标和箭头也可能带 `aria-hidden`，而触发器按位置读取这些子节点。[ModelSelect.tsx L911–1071](https://github.com/BytePioneer-AI/codex-host/blob/v0.52.0/apps/web-ui/packages/client/ui-model-selection/src/client/ModelSelect.tsx#L911) · [SlidingListHighlight.tsx](https://github.com/BytePioneer-AI/codex-host/blob/v0.52.0/apps/web-ui/packages/client/ui-primitives/src/SlidingListHighlight.tsx)

C 按当前输入框所属会话识别 Harness。普通会话中，会话列表行键与输入框的会话标识精确对应时读取其 `data-harness-id`，相邻 Harness 按钮也可提供带 id 的原生图标路径，两处证据冲突时保留原生控件。0.33.0 起，绑定角色的会话在侧栏改由 `SessionHarnessIcon` 渲染 `RoleAvatar`（`[data-role-avatar]`），不再输出 `[data-harness-id]`；输入框相邻的角色/Harness 触发器切为 `.roleTrigger`（`max-width: 168px`、`gap: 6px`、`padding: 0 8px 0 2px`），按钮内为 `RoleAvatar`（`[data-role-avatar]`，24×24）加角色名 `<span class="roleTriggerName">`，`title` 为 `{角色名} · {Harness 名}`，`aria-label` 为中文 `选择角色或 Harness，当前角色 {name}（{harness}）` 或英文 `Select Role or Harness, current Role {name} ({harness})`。适配器在同一 `" · "` 边界同时核对 `title` 和 `aria-label`（兼容名称自身含分隔符或括号的情况），提取角色名和 Harness 展示名，并把已知展示名映射回对应的 provider id；格式不匹配或出现 `[data-role-avatar]` 却不匹配角色模板时退回原生控件。[HarnessSelect.tsx L507–581](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-model-selection/src/client/HarnessSelect.tsx#L507) · [HarnessSelect.module.css L121–138](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-model-selection/src/client/HarnessSelect.module.css#L121) · [locales.ts L32–33、103–104](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-model-selection/src/client/locales.ts#L32) · [RoleAvatar.tsx L38–48](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-primitives/src/RoleAvatar.tsx#L38) · [SessionHarnessIcon.tsx L114–144](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-codexhost/src/client/SessionHarnessIcon.tsx#L114)

| 可见档位的来源 | C 的处理 |
| --- | --- |
| Codex | 按宿主中英文本地化表还原 id，例如「超高」与 Extra High 对应 `xhigh`。 |
| Claude Code、Pi | 只采用相应适配器在此版本中明确列出的 label/id 对照。 |
| Copilot | 目录直接以原始 id 作 label。逐行核验，保留能够唯一对应的 id。 |
| 本地 Antigravity | Web 目录来自 CLI 检查，`parseAntigravityModels` 有 Low、Medium、High、XHigh 的明确映射。刻度取本次目录实际提供的项。 |
| DeepSeek、WorkBuddy、远程及自定义提供方 | 对有原生行但无公开 effort id 的选项，用本菜单中唯一的原生标签关联按钮，保留顺序和标签；提交交给该按钮自身的处理器。 |

当前菜单的选项标签须可唯一区分；有歧义时保留原生选择器。识别到宿主的默认项及提供方自己的 Auto 时，两者仍可分别选择。0.1.22 起目录按主机、提供方、Harness 名称、语言和模型隔离，不再按会话。`ui-model-selection` 让所有本机会话共用同一个模型目录，只有 `web-remote:` 会话使用各自远程主机的目录；插件据此让本机会话共享已核实的档位，远程会话按会话 ID 中编码的主机隔离，无法解出主机的远程草稿仍只用于自身。核实结果写入同源 `localStorage` 的 `model-tier-picker:web-catalogs`，只含模型名、档位 id 与原生标签，不含会话 ID。页面刷新或扩展重新激活后同步读回，首帧即可显示已知档位。元素引用和点击目标只存在于当前打开的菜单中。切回会话时重新读取触发器，重新打开时再次核验可选项。0.2.1 起已核实的数据只增不清：读到某个模型的菜单只替换该模型的刻度，模型目录变化只删除目录里已不存在的模型，目录重新加载（portal 在非提交状态下进入 `aria-busy`）期间读到的行既不写入也不清空已有数据；Harness id 或名称变化会直接换用另一份目录，暂时无法核实的打开菜单只退回原生控件。收起状态的徽标在没有该模型刻度时，先按同一提供方最近核实的其他模型刻度估计位置，再按通用强度顺序（Low → Ultra，含中文标签）估计；估计只决定颜色和格数，不参与选择。

ModelSelect 在任一选择未完成时（`pending !== null`）把 HarnessSelect 的图标换成 `StateDot`。新对话没有侧栏行，位图图标是唯一的 Harness id 来源；0.2.1 前插件会因此在每次选档时把身份切到“仅名称”再切回，滑杆被销毁重建两次，表现为闪动。现在同一输入框、同一会话、Harness 名称不变时沿用已确认的 id，打开中的滑杆按主机范围和模型名保持同一实例。[Web 适配器](../src/adapters/web-dsh.ts) · [会话目录缓存](../src/adapters/web-catalog.ts)

### 手机工具栏中的徽标、模型名与角色按钮

AppFrame 在视口窄于 640 时设置 `data-phone`。此时输入框工具栏的 `+` 和发送按钮固定在两端，中段 `[data-toolbar-scroll]` 改为可横向滚动的区域；原生模型按钮高 28px、模型名最宽 100px 且隐藏原生档位文字（保留在菜单和无障碍标签中），插件的档位徽标替代这段文字。

Web（电脑与手机）和 Codex Desktop 外部 Harness 会话（A）都给宿主的模型名节点加 `name` 标记将其隐藏，并在 `.mtp-trigger-group` 中徽标之前挂载插件自有的规范名称（均设 `aria-hidden="true"`）。Web 电脑端（非 `[data-phone]`）保持单行：`.mtp-trigger-group` 为 `display: contents`，显示 `.mtp-model-name`（规范全名），沿用宿主 `.triggerLabel` 的 `display: var(--dsh-composer-model-text-display, block); flex: 0 1 auto; min-width: 0` 与省略号，不设 100px 上限；徽标左右内边距 6px，按钮被挤窄时由模型名先让位，徽标不收缩（`flex-shrink: 0`），按 `border-box` 取上限 `calc(100% - 37px)` 在按钮内加省略号（37px 是信号格 15px、箭头 14px 和三处 4px 间距之和，扣除箭头可占用的 4px 按钮右内边距）；角色按钮在电脑端保持原样。Codex Desktop 外部 Harness 在 `[data-codexhost-model-control]` 内同样给原生 `span[title]` 加 `name` 标记并显示 `.mtp-model-name`，样式照宿主原生 `display: block; flex: 1 1 auto; min-width: 0` 与省略号，同样先由名称让位；当第二个 span 显示 `resolvedModelLabel` 而未加 `hidden` 标记时，对其加 `tail` 标记以保持在模型名之后。只改输入框显示文字：模型菜单、思考卡入口、按钮 `title` 和 `aria-label`、以及 `modelKey` 和 `model-tier-picker:web-catalogs` 缓存键都保留宿主原名；无法核验结构或回退原生控件时撤回 `name` 标记，宿主原名照常显示。Codex Desktop 原生 Codex 会话（B）不变。

Web 手机端（`[data-phone]`）将模型简称（规范名去掉开头厂商词，去掉后除括号变体外不含字母则保留厂商词，如 `Grok 4`、`GLM-4.6`；字号 `12.5px` / 行高 `15px`，`max-width: 100px`）与档位小字徽标（字号 `10px` / 行高 `12px`，间距 `1px`，彩色胶囊左右内边距 `3px`）上下两行叠放在原 28px 按钮高度内，模型按钮置 `padding-inline: 0`，其外层容器在信号格存在时保留 `min-width: 15px`，工具栏高度不变。

手机工具栏不按视口宽度写死断点，由 [web-chip-size.ts](../src/adapters/web-chip-size.ts) 和纯函数 [web-chip-layout.ts](../src/adapters/web-chip-layout.ts) 按实际剩余宽度动态分配：从 `[data-toolbar-scroll]` 内宽沿祖先 flex 链减去其他可见同级项和间距得到与模型/角色当前内容无关的总预算（绑定角色时为模型可用宽加角色当前宽，无角色时模型独占预算），文本宽度通过同源 Canvas 2D `measureText` 实测（不靠先展开再收起试探，保证同一预算从任意当前状态出发得到同一结果），按三步分配：

1. **模型核心级别**（假设角色已缩到最小宽度）：依次尝试 `完整名字 + 信号格` → `完整名字，去掉信号格`（仅在保住完整名字需要时去掉，档位徽标仍显示档位）→ `截断名字（至少 48px），无信号格` → `仅档位徽标，无信号格` → `仅 15px 信号格`（保底可点，中段溢出时交给宿主工具栏横向滚动）。
2. **角色级别**（在 `总预算 - 模型核心宽度` 内分配，永不收成只剩头像）：依次尝试 `原样（头像 + 完整名）` → `去掉头像的完整名`（对称 `padding-inline: 6px`）→ `简称`（先整段去掉 `工程师`/`设计师`/`负责人`/`开发者`/`专家`/`助手`/`顾问`/`经理`/`主管`，未命中时若以 `员`/`师` 结尾再去掉末字，均要求剩余 ≥ 2 字；拉丁名不做简称）→ `截断简称`（至少保留 2 个汉字或 3 个字母加 `…`）。
3. **补回箭头**：模型处于带信号格的完整名字级别且剩余空间够放箭头与间距时，补上原生箭头。

角色按钮让位时，插件只通过 `api.dom.mark(..., "role-hidden")` 隐藏宿主的 `[data-role-avatar]`（去掉头像及以上级别）和宿主角色名 `<span>`（简称与截断简称级别），并在后两级用 `api.dom.mount(roleButton, "append")` 挂载自有的 `<span class="mtp-role-name" aria-hidden="true">` 显示简称与截断上限；宿主角色按钮的 `title` 和 `aria-label` 始终不动。空间恢复、切回非 `[data-phone]` 桌面宽度、宿主切换角色重建按钮或插件停用时，均自动撤回 `role-hidden` 标记并卸载 `.mtp-role-name`（重建按钮时按新节点重新挂载）。

宿主的 `observeControlRow` 在测量工具栏溢出（决定是否收起相机等扩展按钮到 `[data-actions-overflow]`）期间会同步给工具栏挂上 `data-toolbar-measuring` 属性。插件的所有手机隐藏/紧凑规则及 `role-hidden`、`.mtp-role-name` 均带 `:not([data-toolbar-measuring] *)` 条件，确保宿主测量时始终看到完整的叠放模型和原生角色按钮，避免插件收缩后反向触发宿主溢出状态来回切换。[control-row-layout.ts L35–65、115–129](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-conversation/src/client/skeleton/control-row-layout.ts#L35) · [InputBar.module.css L549–606](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-conversation/src/client/skeleton/InputBar.module.css#L549) · [ModelSelect.module.css L89–106](https://github.com/BytePioneer-AI/codex-host/blob/v0.33.0/apps/web-ui/packages/client/ui-model-selection/src/client/ModelSelect.module.css#L89) · [renderer-model-picker.ts L446–452](https://github.com/BytePioneer-AI/codex-host/blob/a416aa48/packages/renderer-extension/src/renderer-model-picker.ts#L446)

0.52.0 起，手机工具栏把角色/Harness 按钮所在的 `.harnessSeat` 用绝对定位固定在发送按钮左侧，不占中段宽度，并隐藏 `.roleTriggerName`，只留头像。角色按钮（或其祖先，直到工具栏行）不在文档流中时，插件不改动角色按钮，预算也不计入它的宽度，模型按钮只按中段的剩余宽度分级。[HarnessSelect.module.css](https://github.com/BytePioneer-AI/codex-host/blob/v0.52.0/apps/web-ui/packages/client/ui-model-selection/src/client/HarnessSelect.module.css)

## B · Codex Desktop 原生 Codex 会话

**Codex Framework 158.0.8127.89 的 B 使用原生选择器。** 普通刻度表示模型与推理档位的组合。逐档调用 `.click()` 所需的原生档位按钮和档位 id 并未出现在这些刻度上。该版本由宿主负责显示、选择和提交，插件对 B 的 DOM 挂载和标记数均为零。

上游在 `[data-codex-composer-root]` 内查找 `button[aria-haspopup="menu"]` 和 `button[data-composer-navigation-target="reasoning"]`，排除其他输入框、外部 Harness 控件、加载和重试按钮。插件只使用公开 DOM 属性识别模型触发器。[renderer-composer-dom.ts L247–289、352–366](https://github.com/BytePioneer-AI/codex-host/blob/a416aa48/packages/renderer-extension/src/renderer-composer-dom.ts#L247)

| 发行包中的位置 | 可核查的结构与行为 |
| --- | --- |
| `Contents/Resources/app.asar` 内的 `webview/assets/async/79584.e0d24f5cb0.js`，SHA-256 前缀 `5c2f7e304cd2a73f` | 正常触发器有 `data-composer-navigation-target="reasoning"`、`aria-haspopup="menu"`、`aria-expanded` 和 `data-selected-reasoning-effort`。展开标签里可见 `data-model-selection-label`。组件把当前选择表示成模型与 effort 的组合，并将 power 选项的 model 和 reasoningEffort 一起传给选择逻辑。 |
| 同一归档中的 `webview/assets/async/564125.bd853473f6.js`，SHA-256 前缀 `f59160d396622264` | `[role="group"][data-model-picker-view]` 包含 `simple` 与 `advanced` 两种视图。`simple` 的 `[data-model-picker-power-slider]` 内，普通刻度是带 `data-selected` 的 span。它们以选项 id 作为 React key，DOM 中没有逐档 id 或点击处理器。末端显式选项才生成带 `aria-pressed` 的按钮。滑杆以数值索引预览和提交组合预设。`advanced` 的 `[role="menuitemradio"][aria-checked]` 包含模型行和 Default 行，模型选中标志为 `data-model-selected`。 |

上述两份静态资源的内容散列已逐一匹配 ASAR 目录。夹具测试覆盖已识别视图的零改动、陌生变体的单次告警，以及调试开启后的脱敏输出。它们验证插件行为，实机上的界面外观留待安装验收。

### 未知 B 变体的本地诊断

只有排查新版宿主时才需要采集。用户可在 Codex 渲染器开发者工具的 Console 执行 `localStorage.setItem("model-tier-picker:debug", "1")`，然后打开原生模型菜单。探针要求同一输入框中只有一个符合条件的模型触发器，且其 `aria-controls` 明确指向一个菜单。关联缺失或目标位于其他输入框时跳过。已识别的原生视图始终沿用宿主控件。

在 Console 的 Debug 级别下筛选 `[model-tier-picker] nativePickerSkeleton` 即可查看最近一次输出。宿主提供 storage 时，同一结构写入插件自己的 `nativePickerSkeleton` 键。每次开菜单最多采集一次，未识别提示每个适配器实例最多一次。结构仅保留有限深度的控件树、白名单中的角色、状态、类名前缀和档位词。模型标识、自由文本和任意属性值经过省略或脱敏，输入框和会话区域不参与遍历。检查完执行 `localStorage.removeItem("model-tier-picker:debug")` 即可关闭后续采集。已核实的 158 版本无需提供诊断记录。

## 挂载、更新与退路

Desktop 的 `api.dom.mount(node, parent, position)` 接收自有节点。Web 的 `api.dom.mount(parent, position)` 在原地新建容器，返回 `{container, dispose}`；在该容器内渲染插件内容。两端都通过 `dom.mark/unmark` 标记原生节点，但属性名前缀分别为 `data-cx-model-tier-picker-` 和 `data-cx-ext-model-tier-picker-`。卸载时宿主撤回 mark 和挂载；通过 `api.track` 或 `api.signal` 回收插件自己的 observer、事件、计时器和待执行帧。插件只能借用户操作代点本次快照中的原生选项。API 没有公开模型目录及模型设置方法。[desktop-extension-api.ts L56–72、193–201、258–283、366–394](https://github.com/BytePioneer-AI/codex-host/blob/a416aa48/packages/renderer-extension/src/desktop-extension-api.ts#L193) · [web-native-extensions.ts L26–51](https://github.com/BytePioneer-AI/codex-host/blob/a416aa48/packages/shared-contracts/src/web-native-extensions.ts#L26) · [Web api.ts L121–142、183–239、330–357](https://github.com/BytePioneer-AI/codex-host/blob/a416aa48/apps/web-ui/packages/client/ui-codexhost/src/client/native-extensions/api.ts#L183)

Desktop 的 A、B 共用一个 MutationObserver，Web 的 C 使用独立的观察器。文档层发现控件和菜单的挂载、替换及身份变化。A 在模型控件、agent control 和两个菜单内观察选项文字与状态。C 在输入工具卡片内定位模型和 Harness 按钮，只观察这两个控件、关联 portal 及会话和 Harness 的身份属性。B 只观察推理触发器的 `aria-expanded`、`aria-controls`。对话流式输出和输入框编辑不会触发扫描；每个适配器将同一帧的相关变化合并处理。每次协调先比对原生节点身份，忽略自有节点和 mark 引起的变更；关联失效就撤掉对应挂载和 mark。正常的菜单关闭、0 档或目录加载不报告结构错误；已识别到模型控件但无法验证结构时保留原生界面，同一适配器每次会话最多告警一次。

检查点 1 确认了以下接管条件。

1. A 遇到零档或仅有 `off` 的模型时，整个选择器沿用原生表现。保留原生胶囊和菜单，跳过插件的静态行、信号格和徽标。
2. 0.1.8 起，C 可以在菜单关闭时显示触发器已确认的档位文字。打开菜单后，以原生按钮校准真实档位数。0.1.22 起，新开对话、首条消息后获得正式 ID 的对话及切回的旧对话，都按主机、提供方、模型及语言查找已核实的档位目录；目录跨页面刷新保留。
