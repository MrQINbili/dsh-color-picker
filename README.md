# DSH 取色器 / Color picker

从截图里读**真实像素颜色**的 DeepSeek Harness 插件。给模型一双不会看走眼的眼睛：不是「这大概是浅蓝」，而是 `#C1EBFF`。

> 这个项目以中文为主：文档、代码注释、提交信息都是中文。英文只出现在两处——给模型读的工具描述与报错，以及给机器读的标识符。

![取色面板：图片、HEX/RGB/HSL、放大镜、区域平均与完整调色板](docs/preview.png)

> A DeepSeek Harness plugin that reads real pixel colors out of screenshots — for both the model (`pick_color` tool) and you (an eyedropper popup above the composer, opened from the design studio button's menu when that plugin is installed). Works on macOS, Windows, and Linux; supports DeepSeek Harness `^0.2.3 || ^0.3.0-rc.2 || ^0.4.0-rc.2`.

## 为什么

模型看截图给色是**估**的：浅蓝答成 `#B8E0F0`、深底上的字差出二十个色阶都很正常。做 UI 还原、对设计稿、核品牌色时，这点偏差就是"不像"的来源。

这个插件把「看」换成「读」。

## 两个入口

| | 入口 | 谁用 |
| --- | --- | --- |
| 面板 | 输入框工具栏两颗吸管按钮；空间不够时自动收进「设计台」按钮的上拉菜单 | 你：拖入 / 粘贴剪贴板截图，鼠标取色，区域平均，全部颜色调色板；保持原有布局与交互，仅在选中颜色处显示近似色名；菜单里打开取色面板或吸取屏幕颜色 |
| 工具 | `pick_color` | 模型：按坐标或区域读取精确 HEX / RGB / HSL，用 `location` 记录完整位置描述，返回「位置描述、颜色名称、HEX、RGB、HSL」完整表格；显式图片路径绝不回退到最新附件 |

## 安装

插件以本地 bundle 目录的形式安装：

1. **Plugins** → **Add plugin** → 选择本目录（含 `package.json` 与 `cordis.patch.yml`）；
2. 启用 `取色器`；
3. 新开一个对话，输入框工具栏出现两颗取色按钮；空间够时「设计台」按钮保持原样，一次点击直接切换设计台。横向空间放不下时两颗取色按钮自动收进「设计台」按钮的上拉菜单，按钮右侧出现箭头，菜单里包含设计台开关和两个取色入口。没有装设计台插件时，收起状态下显示一个兜底的「取色器菜单」按钮。

也可以直接从 GitHub 安装：`dsh plugin add <仓库地址>`。支持 macOS、Windows、Linux，DeepSeek Harness 兼容范围为 `^0.2.3 || ^0.3.0-rc.2 || ^0.4.0-rc.2`（写在 `package.json` 的 `engines.dsh` 里）。

`package.json` 还声明了 DSH 0.4 的 `dsh.manifestVersion`、第三方插件目录使用的 `dsh.catalog`（分类 `tool`、双语摘要和能力声明），并在根目录的 `screenshots.json` 中声明市场展示截图；`exports` 也暴露了 `./package.json`，供插件管理器读取清单回退信息。

也可以用 `plugin_manager` 的 `install_bundle`，`target` 指向本目录。

## 面板用法

- **拖入 / 粘贴剪贴板 / 选择图片** —— 图片只在本机读取，不上传。面板只监听 Esc 收起，聊天框的 ⌘V / Ctrl+V 照常可用。
- **上拉菜单**：空间够时两颗取色按钮直接显示在工具栏，「设计台」按钮没有箭头，点击直接切换设计台开关；空间不够时两颗按钮收进菜单，「设计台」按钮右侧出现箭头，点开后可以切换设计台，或选择「打开取色器面板」「吸取屏幕上的颜色」。
- **像素模式**：移动读色，放大镜放大 15×15 像素并标出命中格；点击锁定。
- **区域模式**：拖一个矩形，松开得到平均色、中位色和色差 `spread`。
- **调色板**：不再只取前 8 个主色；未锁定时显示整张图的全部颜色，锁定区域时显示该选区全部颜色，锁定取色点时显示该点颜色。平坦截图保留全部精确色；照片等颜色极多时自动把相近颜色合并为自适应量化色块（最多 512 个），保证整张图/选区的每个可见像素都被覆盖。每次锁定、解锁都会自动刷新。
- **悬浮窗**：面板挂在 `conversation.input.overlay` 槽位上，贴着输入框卡片顶部上方弹出（弹窗形式），打开时不会挤压对话和排版。
- **AI 调用**：`pick_color` 默认始终注册，供 Agent 按用户请求取色；取色面板内不再单独放 Agent 开关，外部「设计台」按钮负责对应工具权限。
- 面板保留原有样式、布局、快捷键与取色 / 区域平均 / 主色板 / 复制交互；仅在两处补充近似颜色名称：当前选中的 HEX 旁，以及主色色块的原生悬停提示（如悬停显示 `亮青蓝 #05AED5 · rgb(5, 174, 213) · 6.1%`）。色块可见文本、按钮形态和面板尺寸都不变，不增加位置输入框或表格按钮；完整颜色表格与关系型位置描述只用于 `pick_color` 返回给 AI 的结果和 AI 向用户的汇报。
- 有图时右上角浮着「换图」和「清空」，底部不再占一行按钮。

## 工具用法

```jsonc
// 精确取一个点；屋顶上的小书用完整位置描述，不只写「书」或「屋顶」
{ "image": "/tmp/house.png", "points": [{ "x": 120, "y": 64, "location": "屋顶上那本书" }] }

// 也接受显式 path 对象；无扩展名的规范化附件路径可直接传入
{ "image": { "path": "/Users/…/.dsh/attachments/v1/objects/1e/1e8719…" }, "points": [{ "x": 64, "y": 95, "location": "烟囱旁那棵树" }] }

// 区域平均（拿不准像素位置时用相对坐标），location 可写在 region 内
{ "image": "/tmp/house.png", "mode": "region", "coords": "relative",
  "region": { "x": 0.12, "y": 0.05, "width": 0.2, "height": 0.04, "location": "屋顶" } }

// 整图主色：location 说明整个取样对象；完全省略 image 才读取当前会话最近上传的截图
{ "mode": "palette", "count": 8, "location": "整栋房子" }

// 8×8 网格色图，先定位再精确取点
{ "image": "/tmp/shot.png", "mode": "grid", "columns": 8, "rows": 8 }
```

返回示例：

```
Image 2124×220 WEBP (latest uploaded image, 12s ago)
/Users/…/.dsh/attachments/v1/objects/3e/3ef9a7…
SHA-256 3ef9a7…（64 位十六进制）

| Location description | Color name | HEX | RGB | HSL |
| --- | --- | --- | --- | --- |
| 色卡第1块（左起） | 深海军蓝 (deep navy) | #292D3E | rgb(41, 45, 62) | hsl(228.6, 20.4%, 20.2%) |
| 色卡第5块（左起） | 亮橙色 (vivid orange) | #FF6800 | rgb(255, 104, 0) | hsl(24.5, 100%, 50%) |
| 背景 | 白色 (white) | #FFFFFF | rgb(255, 255, 255) | hsl(0, 0%, 100%) |
```

### 显式路径规则

- `image` 可传字符串路径，也可传 `{ "path": "…" }`；对象还支持 `{ "attachmentId": "sha256:<64 位十六进制 id>" }`（也兼容不带前缀的 64 位摘要），但 `path` 与 `attachmentId` 不能同时给出。
- 绝对路径、相对会话工作目录的路径、无扩展名的规范化附件路径都按文件内容识别 PNG / JPEG / WebP / GIF，不靠扩展名。
- **只有完全省略 `image` 才读取当前会话最近上传的图片。** 插件在每一步从真实用户消息记录每个会话的最新图片，不会串用其他会话的附件；当前会话没有上传过图片时返回 `NO_LATEST_IMAGE`。显式路径为空、不存在、不是普通文件、不可读、不是支持的图片或解码失败时，直接返回带稳定错误码的 JSON 错误文本，不尝试其他路径，不回退最新附件。
- 返回的 `image` 同时包含兼容字段 `path` 与校验字段 `resolved_path`、`sha256`、`width`、`height`、`format`；原有颜色、区域、主色、网格字段不变，网格额外给出真实像素边界 `columnEdges` / `rowEdges`，覆盖最右和最下像素。模型应核对路径、尺寸和 SHA；不一致时按失败处理。
- 坐标越界会明确报错（像素点在图像范围内、相对点在 0–1 内）；相对区域边界使用同一套比例映射，相邻区域不会重叠或漏格。JPEG 会按 EXIF Orientation 自动旋正到显示方向。
- 工具执行不再用固定关键词硬拦截。用户明确要求取色，或明确要求用取色器测试附件（例如“你来测试吧”配一张色卡），模型即可调用；仅描述画面内容的附件不会被自动当成取色请求。

### 颜色名称与汇报规则

点采样、区域统计和主色返回完整位置描述、近似颜色名称与精确色值：位置来自 `points[i].location`、`region.location` 或顶层 `location`；点采样名称是 `colorName` / `colorNameEn`，区域统计是 `meanName` / `medianName`，主色是 `colorName`。主色和区域统计保留半透明 alpha（`hexA` / `alpha`），区域还输出均值/中位数的 `hexA`。这些模式包含统一结构的 `report` 数组，每行有 `location`、`colorName`、`colorNameEn`、`hex`、`rgb`、`hsl`（半透明时附加 `hexA` / `alpha`）；模型看到的这些结果直接渲染成一个五列 Markdown 表格：`Location description | Color name | HEX | RGB | HSL`。`grid` 只是粗略定位色图，返回每个单元的 HEX 与色名（`names` / `namesEn`），不含逐格 RGB/HSL 或 `report` 行；定位目标后应再用 point / region / palette 获取完整颜色报告。

工具说明与系统提示都明确要求模型：先看图片，再按「参照物 + 方位/空间关系 + 目标物体（+ 必要时补充特征）」组织完整位置描述。屋顶上的小书不能只说「书」或「屋顶」，要说「屋顶上那本书」；如果图中有多本相似的书，还要补充区分特征或相对位置，如「屋顶左侧那本红色封面的书」。类似情况同样处理：「烟囱旁那棵树」「门左边那扇窗」「屋檐下那只风铃」，英文则是「the book on the roof」。只有当目标本身就是主要部位时，才直接说「屋顶」。这些完整短语通过 `points[i].location`、`region.location` 或顶层 `location` 传入 `pick_color`，不能用像素坐标或颜色名代替。画面有多个明显目标时，优先分别取点或取区域。纯色卡等没有物体结构的图片用「第2个色块（左起）」「背景」「左上区域」等自然位置。

汇报时先查验所有采样，再用五列表格向用户呈现：位置描述、近似颜色名称、HEX、RGB、HSL（面向中文用户使用“位置描述 | 颜色名称 | HEX | RGB | HSL”表头）。每种颜色单独一行，位置描述、名称和三项精确编码必须在同一行，不能省略 RGB 或 HSL；正文也要用完整指代，例如“屋顶上那本书的颜色是红色”（或“屋顶上那本书是红色”），不能缩写成“屋顶是红色”来指书，同时表格不能省略。坐标不进表格，只有用户明确要求定位、复核或排错时才给。人工面板保持原样，只在当前选中的颜色旁显示近似色名，不改变样式或交互。颜色名称由 `lib/color-name.js` 在 CIE Lab 空间选择最接近的日常色名，名称只是近似辅助，HEX / RGB / HSL 才是精确值。

### 自动附件元数据上下文

当用户消息里带有图片附件时，插件会在 `agent/pre-step` 阶段读取 DSH 的 `ImageBlock` 引用，并在当前步骤的运行时 snapshot 之前追加一条 `color-picker` 通知。通知包含每条图片的：

- `path`（DSH 附件服务返回的规范化对象路径，缺失时省略）
- `attachmentId`（`sha256:<hex>`）和裸 `sha256`
- `width`、`height`、`mediaType`、`bytes`
- 可选的 `name` 与 `originalDimensions`

模型可以直接复制这份元数据调用 `pick_color`，不必猜路径或补扩展名；若没有 `path` 就使用 `attachmentId`。通知只取真实用户消息里的图片块并去重，不会把工具图片、技能目录或运行时快照误当成用户附件，也不会读取或上传图片内容。`originalDimensions` 表示 DSH 规范化前的原始尺寸；工具读取的是规范化后的存储副本。

## 实现

- **`lib/png.js`** —— 零依赖 PNG 解码器：调色板、灰度、RGB、Alpha、16 位、Adam7 隔行都支持，`node:zlib` 解压后按 PNG 规范反滤波。
- **`lib/image.js`** —— 统一解码入口。PNG 走内置解码器；JPEG / WebP / GIF 使用宿主自带的 `sharp`（自动探测 macOS、Windows、Linux 桌面版的 `app.asar` 与 `app` 目录，也会从 `node_modules` 解析），macOS 另有 `sips` 兜底。
- **`lib/color.js`** —— 色彩换算与统计。区域均值忽略全透明像素，主色用 5-bit 分桶投票后取桶内均值。
- **`lib/color-name.js`** —— 把 RGB 映射到最接近的中英文日常近似色名；不依赖外部服务，结果确定可复现。
- **`index.js`** —— 注册 `pick_color`（合法 JSON Schema 入参，含语义 `location`）和对应提示词；返回精确像素、来源路径、SHA-256、统一 `report` 行和模型可见的五列 Markdown 表格；不再注册任何 HTTP 路由。
- **`lib/image-source.js`** —— 严格解析 `image` 字符串或对象；显式来源只读指定文件，保留真实路径中的空格，失败时不查找其他附件；相对路径按会话工作目录解析，目录解析失败返回 `WORKSPACE_UNAVAILABLE`；只有省略 `image` 才用当前会话记录的最新上传图片，无会话上下文时兼容回退附件仓库最新图片；当前会话无图返回 `NO_LATEST_IMAGE`。
- **`lib/attachment-context.js`** —— 从真实用户消息的图片块生成当前步骤的元数据通知；支持 `sha256:` 附件 id 与附件服务路径回退。
- **`client.js`** —— 面板与集成的上拉菜单。面板注册在 `conversation.input.overlay` 悬浮层；工具栏按钮根据实际测量出的组件宽度动态显隐，放不下时收进挂在「设计台」按钮上的上拉菜单（菜单贴合按钮正上方）；Canvas 读像素，`image-rendering: pixelated` 放大镜，主题只用 `--dsw-alias-*` token。浏览器端内联了与宿主同源的 Lab 近似色名算法，只在原版面板当前选中的 HEX 旁和主色色块的原生悬停提示 `title` 里显示近似色名，不改布局、样式和交互。

解码正确性用宿主的 `sharp` 做过逐字节对照：PNG / JPEG / WebP 三张真实截图，RGBA 字节差异为 0。

## 限制

- 16 位 PNG 降到 8 位读取。
- 全透明像素不参与区域平均与主色统计（避免透明背景把颜色拉黑）；半透明像素保留其 alpha。区域或主色样本全部为全透明像素时返回 `NO_VISIBLE_PIXELS`，网格中的全透明单元格记为 `------`。16 位 PNG 按高字节降为 8 位，并支持灰度和真彩色的 `tRNS` 透明色键；PNG 会校验关键数据 CRC、输出长度并限制最大 1 亿像素。JPEG/WebP/GIF 的 sharp 解码会按 EXIF Orientation 自动旋正，坐标与显示方向一致。
- 面板不列历史截图，只处理当前拖入 / 粘贴的图。
- JPEG / WebP / GIF 依赖宿主自带的 `sharp`（桌面版三端都带）；macOS 上还可用系统 `sips` 兜底。
- 附件元数据描述的是 DSH 规范化后的存储副本；若曾压缩或缩放，原始尺寸只在存在 `originalDimensions` 时可见。
- 会话审计只覆盖已写入磁盘的 DSH v4 日志，不评价模型是否应该调用 `pick_color`，只评价调用后的路径是否正确。
- macOS 已在本机验证；Windows、Linux 使用同一套路径探测与平台无关的 API，未在这两个系统做实机验证。

## 开发

```bash
npm run check      # 在模拟宿主里执行 client 并逐个渲染组件
npm test           # 宿主工具、人工面板色名、附件元数据注入与真实会话审计器测试
npm run check:all  # 以上两项一起跑
npm run audit      # 只读扫描本机 DSH 会话，统计真实带图轮次首次传参准确率
node --check index.js
```

没有构建步骤：`client.js` 直接以 `window.__ModuleLoader__` 工厂形式加载，React 由宿主提供。

### 真实会话路径准确率审计

`npm run audit` 只读扫描 `<DSH_HOME>/sessions` 下的 `session.v4.jsonl.zstd`，不联网、不修改日志，也不输出用户提示词和颜色。它按“用户图片附件引用 → pick_color 入参 → 返回的路径 / SHA-256”比较，统计带图轮次首次调用是否一次传对、读错图、报错或省略 `image`。

```bash
npm run audit -- --verbose
npm run audit -- --workspace 颜色拾取插件
npm run audit -- --session session-xxxxxxxx --json
```

核心指标的分母是“带用户图片且调用过 `pick_color` 的轮次”，分子是首次调用显式传入路径 / 附件 id，且工具成功读取的正是该轮用户附件。审计只解析 v4 zstd 日志，需 Node.js 支持 `zstdDecompressSync`（本机 Node 26 已验证）。

## License

本项目采用 [Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International (CC BY-NC-ND 4.0)](https://creativecommons.org/licenses/by-nc-nd/4.0/) 许可：

- **署名（BY）**：使用或分享时须保留作者署名及来源链接。
- **非商业性使用（NC）**：不得将本项目用于商业盈利目的。
- **禁止演绎（ND）**：不得修改、改编本项目后再进行分享或发布。

完整条款见仓库内 [LICENSE](LICENSE) 或 [官方许可文本](https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode)。
