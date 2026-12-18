# MornheIsland Board 桌面端 · P0 调查报告与架构设计方案

> 文档状态：**P0 评审稿 v2.0** · 2026-12-18（v1.0 为同日首版；本版并入用户对 Q1–Q5 的答复与追加要求，逐条见 §0.2）
> 代码基线：前端 `L:\MornheIsland` @ `0700b6a`（master）、后端 `L:\MornheIsland-Backend` @ `cc2e688`（0.6.0）
> 依据：《MornheIsland Board 桌面端工程实施任务书》+ 用户 2026-12-18 第二轮指示（§0.2）
> 本阶段边界：**只做了调查与设计**。没有修改任何业务代码、没有新增依赖、没有写库、没有开始 P1。
> 本阶段新增的只有本文档（`docs/board-desktop/`）。

---

## 0. 一页纸结论

| # | 议题 | 结论（v2.0：已按用户答复更新） |
|---|---|---|
| 1 | 技术路线 | **Tauri v2（Rust 壳 + 系统 WebView2）**，前端复用 Vue 3；不用 Electron、不做纯 PWA、不做原生 UI 重写 |
| 2 | 代码放哪、怎么复用 | `pages/board.vue`（1622 行）里的**展示模板 + 纯展示计算**抽成 `board-core/`，网页看板与桌面端共用同一份内核。**代码放进主仓库，但 `board-core/` 与 `desktop/` 各有独立 `package.json`、可独立安装依赖，不进根 `package.json`**；i18n 词条、类型、样式与主库共享（§5.1） |
| 3 | 设备身份 | 新集合 `board_devices`，服务端签发 `boardDeviceId`（UUID）+ 设备令牌（32 字节随机，库里只存 SHA-256）；配对码 `XXXX-XXXX` 一次性消费。**不用 classId 当身份**；不复用 `ci_clients` / `cc_devices`；`classId` 只来自服务端绑定关系。**另采集看板设备的多网卡 MAC**（只用于"同一台物理机"匹配，不作鉴权；§9.3） |
| 4 | 通道与协议 | P1：**HTTPS 短轮询 sync**（10 s，沿用 CW2 已验证的"配对码 + 设备令牌 + revision"模型；回执走 `acks` 字段与独立 `acks` 端点），命令随 sync 响应下发；P2：加 **SSE 单向唤醒**（带 Bearer 头，Rust 侧 `reqwest` 流式读），失败自动退回轮询。不用 WS / MQTT / gRPC 做 Board 通道，**不把 CI 的 `SendNotification` 当成 Board 协议** |
| 5 | 通知 | 新 `board_notifications` + `board_notification_deliveries` + 路由层 `util/notify_router.ts`。通道适配器：`board`（新）、`ci_grpc`、`cw2`。状态机 `queued → sent → received → displayed / expired / failed`；"写入 gRPC 流成功"只算 `sent`。**控制台不选通道时默认 `board_first`：莫宁岛看板 → CI（gRPC）→ CW2**；**同一物理机（MAC 相同）视为同一设备，只命中一个通道**；看板端 **全屏浮层 + 提示音 + TTS 语音播报**（§9） |
| 6 | 配置 | 服务端**五层合并**：系统默认（代码常量）< **学校（新增）** < 账号默认 < 班级展示 < 设备配置（同一套 `BoardConfig`）；服务端算好"生效配置"整包下发；每班一个单调递增 `configRevision`。**学校 owner/admin 可下发学校层配置，并可锁定字段**（`lockedKeys`：被学校锁定的字段，账号/班级/设备层不能覆盖）——类比你提到的"希沃锁屏屏保由集控下发"（§7.1） |
| 7 | 离线 | 本地缓存目录存"带信封的 JSON"（schemaVersion / fetchedAt / serverUpdatedAt / revision / hash / payload）+ 壁纸文件；**临时文件 → fsync → rename** 原子写 + 上一份 `.bak`；无效/损坏数据绝不覆盖最后有效数据；启动先渲染缓存再后台 sync |
| 8 | 图片背景 | **上传到 MinIO（endpoint `https://coss.crabapi.cn`，IAM 凭证后补），不存服务器磁盘、不存 Mongo**：`board_assets` 只存元数据；对象 key `board/assets/<sha256>.<ext>`；`GET /v1/board/assets/:id` 由服务端重定向/代理到 MinIO。桌面端按 sha256 缓存到本地；网页看板直接用同一 URL（§7.2、§8.4、§10.2） |
| 9 | 规模与阶段 | P1 = 后端设备身份/同步/五层配置/MinIO 资产 + `board-core` 抽取 + Tauri 桌面壳（主屏 + **独立设置窗口**、全屏、自启、恢复、离线缓存、日志）+ 控制台「看板」单页；P2 = 实时通道、通知路由/全屏提示音播报/回执/去重、**MAC 匹配**、**扫码通知**、**本地临时换课覆盖层**；P3 = 远程运维、诊断上传、自动更新、多屏、模板等 |
| 10 | 现有数据影响 | **零迁移**：只新增集合；不改现有集合文档、不改 CI/CW2 协议、不改现有接口语义。唯一的"改旧代码"是两处小改：白名单加一条、`request_log` 跳过 sync 高频路径（见 §10.4） |
| 11 | 换课 / 停课 | **不上服务器。** 现网 ClassIsland / ClassWidgets 2 自带临时换课；看板桌面端另做一个**本地覆盖层**（只影响本机看板显示：临时停课 / 替换 / 互换；存本机、不同步、网页看板无感知），归 P2（§11） |
| 12 | 控制台入口 | **单独一页「看板」（路由 `/boards`，`/board` 仍是网页大屏）**：设备 / 配置下发 / 素材库 / 通知（P2）/ 扫码通知设置；不再塞进看板设置抽屉（§7.4） |
| 13 | 设置界面 | 看板桌面端有**独立的设置窗口**（第二个 WebviewWindow，非全屏普通窗口），主屏始终是 kiosk 看板；托盘 / 快捷键 / 角落手势打开（§4.5、§5.4） |

### 0.1 第一轮 5 个问题——用户已拍板（原推荐保留，落点更新）

| 编号 | 问题 | 用户拍板（2026-12-18） | 文档落点 |
|---|---|---|---|
| **Q1** | 代码放哪 | **放主仓库；最好有独立 `package.json`，能独立安装依赖，其他和主库共享** | §5.1（已改） |
| **Q2** | 壁纸/图片背景 | **可以做上传；但不要放服务器 → 接 MinIO（`https://coss.crabapi.cn`），IAM 凭证做完后向用户索取** | §7.2、§8.4、§10.2（已改） |
| **Q3** | 通知阶段 | **"随意"** → 仍按 P2；补充要求：默认通道顺序 看板 → CI/CW2、采集 MAC 同设备去重、全屏提示 + 语音播报 + 提示音 | §9（已改） |
| **Q4** | 控制台配置 UI | **不塞进看板设置；控制台单独开一页** | §7.4（已改） |
| **Q5** | 学校能否下发 | 补充：**学校可以分发看板设置**（学校 owner/admin 管学校层、可锁定字段） | §7.1、§7.3、§6.5（已改） |

### 0.2 第二轮新增 / 变更的决定（v2.0 相对 v1.0 的改动摘要）

1. **换课不上服务器**：按你的判断，ClassIsland / CW2 已自带临时换课；看板桌面端只做**本地覆盖层**（本机 JSON，只影响本机显示）。v1.0 里设想的服务端 `ci_schedule_overrides` 模型**删除**（§11）。
2. **通知默认顺序**：控制台通知编辑器若未选通道 → 默认 `board_first`（看板 → CI gRPC → CW2，逐级回退）。**MAC 匹配**：看板设备采集多网卡 MAC；同 MAC 的看板设备 / CI 客户端 / CW2 设备视为同一台物理机，同一通知对该机只命中一个通道（优先级 看板 > CI > CW2），避免一块屏被反复全屏+播报（§9.3）。
   - ⚠ 实测：**CI 已有 MAC**（`ci_clients.mac`，65 台里 62 台有、54 个不同值、12 位大写 hex）；**CW2 当前协议不上报 MAC**（`cc_devices` 无 mac 字段，`L:\_ref\cw2` / `cw2cc` 源码也没有采集 MAC）→ 需要 CW2 集控客户端补报（§13 R25）。未补报前，CW2 设备按"无 MAC 的独立设备"处理，只是不能与看板/CI 去重。顺带确认：`coss.crabapi.cn` 已出现在 `config.ts` 的 `bootstrap_plugin_url` 里（同域对象存储）。
3. **全屏 + 提示音 + 播报**：看板通知由"浮层"升级为**全屏提示**（覆盖整个看板、`durationSeconds` 默认 10 s、到时自动关闭）；同时**提示音** + **TTS 语音播报**（开关/音量/试听在独立设置窗口），见 §9.5。
4. **学校可下发**：配置加学校层 + 锁定键（§7.1/§7.3）；学校 owner/admin 可写学校层；被锁定的字段账号/班级/设备层不能覆盖（值仍保留，解锁后恢复）。学校升级（`ci_schools` 绑定）后该校班级的 revision 需要 +1。
5. **独立设置窗口**：桌面端第二个窗口（普通窗口，非全屏），主屏始终看板；设置窗口装本地设置、声音/播报、同步状态、本地换课覆盖、重新绑定、日志与关于（§4.5、§5.4）。
6. **扫码通知怎么露出——我的建议（需要你拍板）**：

   > 你问：老师不知道能扫码发通知的话，是把二维码常驻屏幕右上角、还是做二级页面（校验管理员身份或二级密码）、还是干脆不要？

   **建议：不常驻大二维码；保留能力，但"默认关闭 + 二级页面 + 二级密码 + 短时动态二维码"。**

   | 方案 | 评价 |
   |---|---|
   | A. 二维码常驻屏幕右上角 | ❌ 不推荐。免登录令牌长期贴在屏幕上 = 教室里的任何人（包括学生）都能扫码发通知，还能紧急 + 置顶 + 全屏播报；拍张照外传就成了永久泄漏。 |
   | **B. 二级页面 + 二级密码 + 短时动态二维码（推荐）** | ✅ 默认关闭。班级 owner 在控制台「看板 → 扫码通知」里开启、设 6 位二级密码（可随时重置/关闭）；开启后看板右上角只多一个**很小的入口**（图标，不显示二维码）；点击 → 二级页面 → 输入二级密码（错 5 次锁 5 分钟）→ 才显示二维码；二维码 **120 s 有效、单次使用**，倒计时结束自动关闭回到看板；二维码页与扫码页都写"请勿外传"。 |
   | C. 干脆不要 | 可接受，略可惜：扫码通知已有现成能力（`/n?t=` 静态页 + `NotifyPanel` + 每班 notifyToken），且"老师没有账号也能发一条通知"是真实需求。若嫌二级密码维护麻烦，可以 P2 先只做控制台发通知、扫码入口不做。 |

   - 二级密码防的是"随手乱发"，不是防本班同学恶意；密码由班级 owner 掌握并告知电教委员/老师。
   - 实现落点见 §9.7（复用 `notify_router` 与桌面全屏展示；新增二级密码表 + 短时 token 表 + 3 个端点），约 +1–1.5 人日（P2）。
   - **请你回复：选 B（推荐）/ A / C？** 以及 §0.2 的 1–5 是否照此定稿。

---

## 1. 目标、约束与调查方法

### 1.1 目标（任务书摘要）

- 项目代号 **MornheIsland Board**：独立教室数字展示终端，复用现有看板的展示能力（时钟 / 当前科目 / 下一节 / 进度 / 天气 / 预警 / 公告 / 考试安排 / 背景）。
- 定位：**稳定的教室展示终端**，不是一个新平台；将来可接入 MornheIsland Pro 的统一终端管理体系。
- 分阶段：**P0 调查与架构设计（本文档）→ 确认后 P1 MVP → P2 → P3**。第一阶段只做稳定展示，不堆功能。
- 红线：不破坏网页看板；不破坏 CI / CW2 集控与通知；不复制课表业务模型；不绕过 IAM / 组织 / 资源权限；不把客户端上报身份当可信；不把"发送成功"当"展示成功"；不把本地缓存当权威；无迁移方案不改现有库；不强行重构后端；不以构建成功当验收。

### 1.2 调查方法

- 静态走读：`pages/board.vue`、`composables/useMarkdownLite.ts`、`nuxt.config.ts`、`middleware/*`、`i18n/locales/*`；后端 `router/ci/board.ts`、`router/ci/exams.ts`、`router/public/weather.ts`、`router/console/ci/central.ts`、`router/device/central.ts`、`router/console/ci/grpc.ts`、`router/public/notify.ts`、`util/cw2_central.ts`、`util/ci_public.ts`、`util/account_status.ts`、`middleware/router_whitelist.ts`、`server.ts`。
- 全仓 grep：`board`、`WebSocket`、`event-stream`、对象存储/上传、`ci_clients` / `cc_devices` 等集合的使用点。
- 工具链核实：本机 `node` / `yarn` / `rustc` / `cargo` / `rustup` / WebView2 / VS Build Tools；crates.io 与 npm 元数据（查询时间 2026-12-18）。
- **没有**对线上数据库做写操作/探针；**没有**跑构建或安装；**没有**改任何现有文件。
- **v2.0 第二轮补充调查（2026-12-18 晚，只读）**：按用户答复追加：① `apply_patch` 全文修订本文档；② 只读统计 `ci_clients.mac`（65 台里 62 台有、54 个不同值、12 位大写 hex，可作 MAC 匹配的现成来源）；③ 确认 `cc_devices` 无 mac 字段、`L:\_ref\cw2` 与 `L:\_ref\cw2cc` 源码无 MAC 采集（→ R25 需 CW2 客户端补报）；④ 确认 `coss.crabapi.cn` 已出现在 `config.ts` 的 `bootstrap_plugin_url`（同域对象存储）；⑤ 确认 `pages/` 无 `boards.vue`，`/board` 已被网页看板占用 → 控制台新页路由定为 **`/boards`**。本轮同样没有改业务代码、没有新增依赖、没有写库。

### 1.3 基线事实（本次实测）

| 项 | 实测值 |
|---|---|
| Node | v24.13.0 |
| 包管理 | yarn 1（项目规则：不用 pnpm） |
| Rust | rustc/cargo 1.79.0（rustup 1.27.1，stable-x86_64-pc-windows-msvc） |
| Tauri 最新稳定 | crates.io `tauri` **2.13.1**（2026-12-12 发布），其 crate 元数据 `rust_version = 1.92`；npm `@tauri-apps/cli` 2.13.1 |
| 结论 | 用最新 Tauri 2 需先 `rustup update stable`（≥1.92）；或钉旧版 Tauri（2 早期 MSRV 1.77.2）。**建议更新工具链**，不做版本回退 |
| MSVC | VS 2022 Community 已装（`vswhere` 可查） |
| WebView2 Runtime | 已装 `150.0.4078.99` |
| 前端框架 | Nuxt 3.21.10 / Vue 3.5.38 / Element Plus 2.14.x / vue-i18n 11.4.24（经 @nuxtjs/i18n 10.6.0 安装） |
| 部署 | 线上 `https://mornheisland.heycrab.xyz`；OpenResty + EdgeOne CDN 在前，单 Node 进程；本地后端 `127.0.0.1:7000`（`/api` 代理） |
| 前端 CI | 只有 `.github/workflows/eslint.yml`（lint）与飞书通知；**没有**构建/发布流水线，发布靠手工 `yarn run generate` + 上传（用户要求：不擅自 generate） |

---

## 2. 现有看板实现调查

### 2.1 前端：`pages/board.vue`（1622 行，单体）

| 维度 | 现状（位置） | P1 处置 |
|---|---|---|
| 页面模式 | `definePageMeta({ layout:false, title:"pageTitle.board" })`，整页独立渲染 | 保持不变；抽取展示区到 `board-core` |
| 结构 | template 1–468（时钟、当前科目、下一节、进度条、天气、预警跑马灯、公告、考试/课表列表、设置抽屉、编辑拖拽层）；script setup 469–1134；style 1136+ | 模板与样式 → `BoardView.vue`；页面壳保留 |
| 组件 | 无自定义子组件，仅 `ClientOnly` + Element Plus；用到的 EP 标签 14 类：`el-form-item`×12、`el-button`×9、`el-radio-button`×8、`el-checkbox`×6、`el-input`×5、`el-radio-group`×4、`el-slider`×2、`el-date-picker`/`el-drawer`/`el-form`/`el-option`/`el-popover`/`el-radio`/`el-select` 各 1 | 展示区尽量**去 EP 依赖**（桌面端不需要设置抽屉的 EP 表单）；设置表单单独抽为 `BoardSettingsForm.vue`（仅网页/控制台用） |
| i18n | 113 处 `t(...)` 引用；`pages.board.*` 44 个直接键 + 借用 `components.classplaneditor.*`（星期名）、`components.cw2centralpanel.*` 等 | 三语 JSON 原样复用；桌面端用同一套 `i18n/locales/*.json` |
| 全局状态 | 无 Pinia；全部 `ref/computed` 在页面内 | 抽取为 `useBoardModel(source, settings)` |
| 本地设置 | `localStorage["mi-board-settings-v1"]`（`STORAGE_KEY` L475；`loadSettings` L524；`saveSettings` L538 返回 bool）；`defaultSettings()` L484 | 网页端保留 localStorage；桌面端改为服务端分层配置 + 机器本地设置 |
| 设置字段 | `identity, termStart, showClock, showSubject, showWeather, showNotice, showSeconds, showHints, warningSpeed(4), theme("light"\|"dark"), textShadow("auto"\|"dark"\|"light"\|"none"), scale(100), bgType("gradient"\|"image"), bgValue(""), weatherLocation(""), weatherLocationName(""), notice(默认 markdown), layout({clock:{x:50,y:26},subject:{x:50,y:58},weather:{x:20,y:30},notice:{x:80,y:32}})`（`DEFAULT_LAYOUT`） | 成为 `BoardConfig` 的字段来源（见 §7.2） |
| 背景 | `rootStyle`：fontSize = scale%；背景 = `url(bgValue)` 或 gradient；`onPickBackground` L1008 用 canvas 压缩（2560/0.85 → 1280/0.7）成 base64 dataURL 存 localStorage | 桌面端：渐变 / 远程 URL / 资产 URL；图片落盘缓存（§8） |
| 数据加载 | `loadBoard` L835 → `GET /api/v1/ci/{id}/board.json`；`loadWeather` L850 → `/api/v1/public/weather.json?location=`；`loadExams` L634 → `/api/v1/ci/{id}/exams.json`（失败当空）；`loadClassList` L905 读 `localStorage.token` 调 `/api/v1/console/ci/class/list`（仅下拉选班用） | 桌面端**不读用户 JWT**、不调 console 接口；改走新 `/v1/board/sync`；`loadClassList` 仅网页端保留 |
| 定时刷新 | onMounted L1073 起：时钟 1 s、board 5 min、weather 10 min、exams 10 min | 桌面端 sync 10 s（P1）/ SSE（P2）；天气缓存 10–30 min；时钟仍本地 1 s |
| 数据入口 | `identity` computed L579：`?id=` / `?identity=` 优先于 `settings.identity` | 桌面端没有 `?id=` 语义；identity 来自绑定（服务端决定） |
| 纯展示计算 | `currentWeek` L568（`termStart` 本地日期 floor(days/7)+1）；`todayEntries` L589（`weekDays` 含 JS `getDay()`、`weekDiv` 0/1/2 奇偶兜底 `weeks.includes`、按 start–end 去重排序）；`todayExams` L655；`effectiveEntries` L683（标准课表剔除与考试半开区间重叠项 + 考试项合并排序）；`currentEntry` L694（`start <= HH:MM < end`）；`nextEntry` L700（`start > HH:MM`）；`progress` L708；`remainMinutes` L718；`currentMain` L727；`nextMain` L737；`noticeHtml` L745（`renderMarkdownLite`）；`weatherEmoji` L822；`warningItems` L932 / `warningScrollSeconds` L937–956 | **原样抽成纯函数**（输入 `{settings, board, exams, now}` → 输出模型），以现有实现为唯一真值；抽完给这些函数补单测（见 §12） |
| 交互 | `E` 键切编辑模式（onKeydown L1115）；拖拽布局 onPointerDown/Move/Up L757–775；`resetLayout` L777；`copyIframe` L812；`backToConsole` L897；`openExamsPage` L654；`searchCity` L868；`onPickClass` L925 | 仅网页登录态显示；桌面端用 `props.editable=false` / 能力开关关闭 |
| 依赖 | `useMarkdownLite()`（`composables/useMarkdownLite.ts`，先转义 HTML 再渲染、链接仅允许 `https?://`、`/`、`#`、`mailto:`）、`$fetch`、`ElMessage` | Markdown 渲染器原样复用（已在 core 之外的通用 composable） |

**结论**：看板是"一个页面文件包含全部"的实现。要做到"复用展示逻辑、不复制课表模型"，必须把 **①纯展示计算** 与 **②展示模板/样式** 从页面里抽出来；`localStorage`、`$fetch`、console 链接、Element Plus 设置表单留在网页壳里。这是 P1 最需要提前做、也最容易回归的一步。

### 2.2 可直接复用 / 需抽象 / 需替换

| 分类 | 内容 |
|---|---|
| **可直接复用（原样）** | i18n 词条与 `useMarkdownLite`；三语 JSON；样式变量与视觉；天气预警 → 跑马灯映射（阈值/文案逻辑）；考试叠加的语义（半开区间、以考试为准）；`weekDiv` 双周判定；`termStart` 周次算法 |
| **需抽象为 `board-core`** | 上述全部纯展示计算 → `schedule.ts`（纯 TS）；模板 + 样式 → `BoardView.vue`；`useBoardModel` 把 `BoardData / BoardExamEntry / BoardConfig / WeatherState / now` 变成响应式模型；拖拽布局的坐标换算（`layout` 仅数据） |
| **桌面端替换** | 配置来源（localStorage → 服务端 `BoardConfig` + 机器本地设置）；数据来源（3 个公开接口 → 1 个带设备令牌的 `/v1/board/sync` + 天气）；错误提示（ElMessage → 页面内状态条）；console 入口（隐藏） |
| **保留不动（网页）** | 设置抽屉、拖拽编辑、班级下拉、复制 iframe、返回控制台、打开考试页、`?id=`/`?identity=` 入口、`mi-board-settings-v1` 键名与数据格式（不能破坏老用户的本地设置） |

### 2.3 现有后端接口（直接调查结果，**非假设**）

| 接口 | 鉴权 | 输入 | 返回 / 语义 | 桌面端能否直接用 |
|---|---|---|---|---|
| `GET /v1/ci/:classIdentity/board.json` | 公开（白名单 `/^\/v1\/ci\/.*/`） | 路径参数：班级 ObjectId，或**全局唯一**的 identity（重复则 null fail-closed，`util/ci_public.ts` `findClass`） | `{identity, className, orgName, weekCountDivTotal, days:[{weekDays: JS 0–6, weeks, weekDiv(0/1/2), entries:[{name,type,start,end,subject,teacher}]}], warnings, updatedAt}`；无课表/时间表 → **409**「该班级还没有关联课表或时间表」；`loadClassBundle` 取 classplan 自己的 timelayout/subjects（含 uuid 重映射与空壳兜底），`buildCw2Schedule` 生成 | ⚠ **不建议直接用**：①`updatedAt` 是**响应生成时间**（`new Date().toISOString()`），**不是内容版本**，不能做变更检测；②它不知道设备是谁，无法做设备级配置/权限/回执；③需要单独再调 exams；④匿名可被任意人轮询 |
| `GET /v1/ci/:classIdentity/exams.json` | 公开 | 班级 | `{identity, className, entries:[{date,start,end,subject}], updatedAt: doc.updatedAt \| null}` | 仅当"复用后端接口"方案：可复用其数据语义（账号级 `ci_exams`），但桌面端走 sync 一并下发 |
| `GET /v1/public/weather.json?location=<LocationID>` | 公开 | `location` 必须为数字 LocationID 且在 `qweather_locations` 允许表内，否则 400/403；无参用默认 | `{code:0, location, now:{temp,feelsLike,text,icon,windDir,windScale,humidity,obsTime}, today:{tempMax,tempMin,textDay,textNight,iconDay,sunrise,sunset}\|null, provider, providerUrl, warnings:[{id,title,typeName,level,severityColor,sender,pubTime,endTime,text}], updatedAt, cached, degraded?}` | ✅ **直接复用**（离线时用本地缓存） |
| `GET /v1/public/weather/lookup?q=` | 公开 | 城市名（≥2 字符） | GeoAPI 城市候选（24h 缓存） | 仅控制台选城市用，桌面端不需要 |
| `GET /v1/console/ci/class/list` | JWT | — | 本账号可管理班级列表 | ❌ 桌面端不存用户 JWT，不用；绑定流程代替 |

**几处容易踩的事实（已核代码）**

1. `board.json` 的 `updatedAt` 不是版本号 → 本方案在 sync 中另算 `scheduleVersion`（内容哈希 + 资源更新时间，见 §7.3）。
2. 所有路由都在**动态注册**（`loadRoutes()` 未 `await`，每个 router 文件自己写完整路径、`app.use('/', router)`），新增文件只要放在 `router/board/` 或 `router/console/board/` 下即自动挂载，不需要改 `server.ts`；**但 `/v1/board/*` 需要加进 `middleware/router_whitelist.ts`**（现有白名单只覆盖 `ci`、`client`、`device`、`public`、`mcp` 等）。
3. `accountGuard` 在 `req.auth` 为空时 `return next()`（`util/account_status.ts:133-134`）→ 设备令牌请求（白名单跳过 express-jwt、`req.auth` 为空）不受账号状态守卫影响；设备端自己的鉴权由新中间件做。
4. `express-jwt` 的未授权返回 HTTP 200 + `{code:401}`（历史约定）；**新设备端点不要沿用该约定**，直接用 HTTP 状态码 + `{code, msg, error}`（见 §10.1）。
5. 路由响应约定：成功 `{code:0, msg:"ok", data}`；失败 `{code:<http status>, msg}`（见 `router/console/ci/central.ts` 的 `ok()`/`fail()`）。新控制台端点沿用。
6. `siteBaseUrl(req)`（`util/site_url.ts`）可用于生成配对/资产绝对地址；优先级 config → env → 代理头。

### 2.4 现有身份 / 权限体系

| 体系 | 集合 | 主标识 | 凭据与存储 | 谁管理 | Board 是否复用 |
|---|---|---|---|---|---|
| 用户账号 | `users` 等 | `userId` (ObjectId) | 登录 JWT（localStorage `token`） | 自己 | ❌ 桌面端不存 JWT（终端是共享设备，不能挂个人账号） |
| CI gRPC 设备 | `ci_clients` | `cuid`（GUID） | PGP 握手 + 内存 stream；`classId` 固化 | 班级 owner（按 cuid 归属） | ❌ 不合并；CI 设备是 ClassIsland 客户端，与 Board 终端是两种东西 |
| CW2 设备 | `cc_devices` | `device_id` | `pairing code` → `device_token`（32B base64url，存 sha256）；`revoked` + 轮换 `tokenHash` | 班级 owner ∪ 受托（`accessibleClassIds`） | ✅ **模式照抄**（概念/安全设计），**不复用集合**，避免混淆与误操作 |
| 班级二维码通知 | `ci_classes.notifyToken` | 32 hex token | URL 里的 token（无鉴权） | owner 可重置/吊销 | ❌ 与设备无关，不动 |
| 个人访问令牌 | `api_tokens` | `mi_…` PAT | sha256 + scopes(read/write) | 用户自己 | ❌ 不用（PAT 代表用户；设备令牌代表设备） |
| 学校/受托 | `ci_schools` / `ci_grant` | `schoolId` / grant | — | 学校角色 / owner | 仅复用"可管理班级集合"的判定（`accessibleClassIds`：自己名下 ∪ 受托） |
| 公开资源 | `ci_*` 资源 | ObjectId | 无 | — | 课表/时间表/科目/策略数据仍由现有 `ci_resources`/`ci_data` 提供；Board 只读、不新造业务模型 |

### 2.5 现有通知能力与缺口

| 通道 | 实现位置 | 现状 | 回执/持久化 |
|---|---|---|---|
| CI gRPC `SendNotification` | `grpc/server.ts` `sendNotification(cuid, {MessageContent, IsEmergency, IsSpeechEnabled, IsEffectEnabled, IsSoundEnabled, IsTopmost, DurationSeconds, RepeatCounts})` → `pushCommand`（`stream.write` 返回 bool） | 控制台 `POST /v1/console/ci/grpc/notification`（`{cuid\|cuids\|all,...}`，`ownCuidSet` 防越权，返回 `{sent,total,failed,rejected}`）；扫码通知 `POST /v1/public/notify/:token` 也只发这一条路 | **无落库、无回执**：写成功 ≠ 收到 ≠ 展示。审计 `Audit.LogEvent` 直接回 Success 不落库 |
| CW2 `show_notification` | `cc_commands` + `cc_acks`；设备 10 s 轮询 sync 取命令，`acknowledgements[]` 回报 accepted/running/succeeded/failed | 10 种命令之一；有 cursor/过期/灰度 | 有持久化与回执（ack 状态），可作路由层 `cw2` 通道 |
| 平台公告 | 中台 bootstrap notices（控制台弹窗） | 与看板无关（`PlatformNoticePopup.vue`，仅控制台） | — |
| 看板自身公告 | `settings.notice`（markdown，存 localStorage） | 只是本地静态文本，不是"通知" | — |

**缺口**：没有"通知"实体与投递记录；没有路由层；没有 Board 通道；没有统一状态机。→ §9。

---

## 3. 能力缺口清单（目前不存在，必须新建）

| # | 缺口 | 必要性 | 阶段 |
|---|---|---|---|
| G1 | Board 设备身份（`board_devices`、`boardDeviceId`、设备令牌、在线状态） | P1 核心 | P1 |
| G2 | 配对码签发 / 消费 / 配额与限流 | P1 核心 | P1 |
| G3 | `/v1/board/sync`：一次拿配置 + 课表 + 考试 + 命令 | P1 核心 | P1 |
| G4 | 分层 Board 配置存储、合并、revision、校验 | P1 核心 | P1 |
| G5 | 控制台 Board 配置编辑页 | P1（最小） | P1 |
| G6 | `board-core/` 看板内核抽取 | P1 核心 | P1 |
| G7 | Tauri 桌面壳（窗口、自启、单实例、看门狗、日志、本地设置、维护入口） | P1 核心 | P1 |
| G8 | 桌面端本地缓存（信封、原子写、降级、离线指示） | P1 核心 | P1 |
| G9 | 壁纸/资产存储与公开读取（后端当前**没有任何**通用文件/图片上传基础设施） | P1（Q2 已定：上传到 MinIO） | P1 |
| G10 | `board_notifications` + `board_deliveries` + 状态机 | P2 | P2 |
| G11 | 通知路由层 `util/notify_router.ts`（4 种策略） | P2 | P2 |
| G12 | Board 实时通道（SSE）+ 回执 | P2 | P2 |
| G13 | 控制台「Board 设备管理」「看板通知」页面 | P2 | P2 |
| G14 | 远程命令（刷新 / 重载 / 重启） | P3 | P3 |
| G15 | 日志上传 / 诊断包 | P3 | P3 |
| G16 | 自动更新（签名、灰度） | P3 | P3 |
| G17 | 多屏管理 / 看板模板 / 设备级配置 UI 完善 | P3 | P3 |
| G18 | **课表临时调整**：现状**没有**按日期的服务端覆盖资源模型；CI/CW2 自带临时换课（用户确认）→ v2.0 定为**桌面端本地覆盖层**（不上服务器、只影响本机看板，P2；见 §11），不是服务端能力 | P2（桌面端本地） | P2 |

---

## 4. 桌面端技术选型

### 4.1 需求 → 能力映射

| 需求 | Tauri v2 对应能力 |
|---|---|
| 展示现有看板（Vue 3 SFC） | 系统 WebView2 直接渲染；前端 Vite 构建，复用 `board-core` 与 Vue 3 / vue-i18n |
| 全屏、无边框、指定显示器 | `WebviewWindowBuilder` / `Window` API：`fullscreen(true)`、`decorations(false)`、`set_position` 到目标 monitor、`set_always_on_top` 可选 |
| 开机自启 | `tauri-plugin-autostart`（HKCU Run） |
| 单实例 | `tauri-plugin-single-instance` |
| 异常退出自动恢复 | 自建 **`--watchdog` 子进程监护**（同一 exe 的监护模式）+ 维护模式标志文件；详见 §4.4 |
| 本地缓存/原子写 | Rust `std::fs` + `tempfile`/手动 tmp+rename；JSON `serde` |
| 设备凭据安全 | `keyring` crate → Windows Credential Manager（DPAPI 保护）；不落盘明文、不进日志 |
| HTTP/同步/SSE | `reqwest`（rustls 或 native-tls），tokio task |
| 日志 | `tauri-plugin-log` 写滚动日志；Rust `tracing`/`log` |
| 多分辨率/DPI | WebView2 跟随系统 DPI；布局用相对坐标 + `scale`；测试 100/125/150% |
| 安装包 | `tauri build` → NSIS（`.exe`）与 MSI；WebView2 bootstrapper（旧 Win10 兜底） |
| 自动更新（P3） | `tauri-plugin-updater`（签名 manifest） |

### 4.2 候选对比

| 方案 | 体积/内存 | 复用 Vue 看板 | 系统能力（自启/全屏/监护/日志） | 离线缓存可控性 | 本机可行性 | 结论 |
|---|---|---|---|---|---|---|
| **Tauri v2** | 安装包 ~5–10 MB，内存省（共享 WebView2） | ✅ SFC 直接复用（Vite） | ✅ 插件齐 + Rust 完全可控 | ✅ 自管文件 | 需 `rustup update`（1.79→≥1.92）；VS 已装；WebView2 已装 | **推荐** |
| Electron | 150 MB+ 安装包，内存高 | ✅ | ✅ | ✅ | ✅ 立刻可用 | 备选：更重、与"轻量教室终端"定位不符、安全面更大 |
| 纯 PWA / 浏览器 kiosk | 0 | ✅ | ❌ 不能自启/无边框/监护/凭据管理；依赖浏览器策略 | 受浏览器存储策略限制 | — | 满足不了"稳定展示终端" |
| 原生（WPF/Avalonia/Flutter） | 中 | ❌ 全部重写 | ✅ | ✅ | 需新语言栈 | 重复实现展示逻辑，违反"复用" |
| WebView2 自写壳（Win32/C#） | 小 | ✅ | ✅ 但自建大量胶水 | 自建 | 需额外 Win32 代码 | Tauri 已覆盖 |

**选型：Tauri v2**。理由：复用现有 Vue 资产且构建产物小；系统级需求（自启、全屏、监护、凭据、日志、更新）都有成熟路径；Rust 侧可精确控制离线缓存与安全边界。主要代价是工具链与 WebView2 依赖（见 §13 风险 R2/R3/R4）。

### 4.3 版本与构建

- `@tauri-apps/cli` / `@tauri-apps/api` 2.13.x；Rust crate `tauri` 2.13.x；`rust-version` 需 1.92 → **P1 第 0 天先执行 `rustup update stable`**（或钉旧版 2.x）。`Cargo.lock` 入库锁定。
- 桌面端是**独立 Vite + Vue 工程**（`desktop/`），不经过 Nuxt 构建：
  - `desktop/package.json`（private）：`vue`、`vue-i18n@11.4.24`、`@vitejs/plugin-vue`、`vite`、`@tauri-apps/api`、`@tauri-apps/cli`。用 yarn 1（与仓库一致）。
  - 源码通过相对路径 alias 引用 `../board-core/src`、`../i18n/locales/*.json`、`../composables/useMarkdownLite.ts`（不复制词条）。
  - `tauri.conf.json`：`frontendDist: "../dist"`、`devUrl: http://localhost:1420`、`beforeDevCommand`/`beforeBuildCommand: "yarn build"`（只构建 desktop 的 Vite 工程，**不会触发 `nuxt generate`**）。
  - 产物：`desktop/src-tauri/target/release/bundle/{nsis,msi}`；发布走独立 GitHub Release（P1 可先手动出包）。
- Nuxt 侧不受影响：`board-core/` 是普通 TS/SFC 目录，Nuxt 不会把它当页面；新增后跑一遍 `vue-tsc`，基线保持（当前 1475 条，应用代码 2 条历史错误）。**必须整个排除 `desktop/`**（含 `desktop/src`、`desktop/node_modules`、`src-tauri/target` 等）——在 `nuxt.config.ts` 的 `typescript.tsConfig.exclude` 加 `"../desktop/**"`（或 `"desktop"` 相对路径按 Nuxt 解析实测），否则 Vite 工程的 DOM/Node 类型与主工程混检会污染基线。

### 4.4 桌面进程结构与"异常退出自动恢复"

```
MornheIslandBoard.exe            ← 正常模式：Tauri 窗口 + 前端 + 同步循环
MornheIslandBoard.exe --watchdog ← 看门狗模式：不建窗口，只监护子进程
```

- 自启项（HKCU Run，登录后启动）：`MornheIslandBoard.exe --watchdog`。
- **单实例注册顺序（避免看门狗与子进程互抢）**：
  - `--watchdog` 进程**不注册** Tauri 的 single-instance 插件，改用自己命名的互斥量（`Global\\MornheIslandBoard.Watchdog`）；已有看门狗 → 新 watchdog 立即退出 0。
  - 正常模式（用户双击或 watchdog 的 `spawn`）注册 `tauri-plugin-single-instance`：已有正常实例 → 回调把已有窗口置前并退出维护屏，新进程退出 0。用户双击拉起的进程不是 watchdog 的子进程，看门狗不受影响。
  - watchdog 看到子进程"启动 <3 s 且退出码 0、无新 `maintenance.flag`" → 判定为"已有实例接管/重复启动"，watchdog 自身退出 0，不重启。
- **`maintenance.flag` 生命周期**：文件内容 `{createdAt, reason:"exit_to_desktop"|"rebind"|"quit"}`（`%LOCALAPPDATA%\MornheIsland Board\maintenance.flag`）。
  - 维护屏的"退出到桌面 / 重新绑定 / 退出程序"：先写 flag 再 `exit(0)`；watchdog 读到 **≤120 s 内**的 flag → 视为有意退出 → 删 flag 并**退出看门狗**（不拉起）。
  - 启动时（watchdog 启动、或正常模式手动启动）发现 flag 已过期（>120 s）→ 直接删除（防"上次维护后又被手动启动，崩溃时被误判为正常退出"）。
  - 子进程退出码 0 但无 flag（或 flag 过期）→ 按异常退出处理（重启）；退出码非 0 → 异常退出。
- 看门狗重启策略：1 s 后重启；60 s 内连续 ≥3 次异常退出 → 退避 30 s（防崩溃风暴），每次写日志（事件 `watchdog_restart` + 退出码 + 子进程存活时长）；子进程连续稳定运行 ≥60 s 后清零计数。
- **进程内自愈阶梯**（不是只有 reload）：
  1. 前端 bridge 每 5 s 向 Rust 发心跳；Rust 30 s 未收到 → 尝试 `window.eval("location.reload()")`（或重新创建 WebView 窗口），并计 `reloadCount`；WebView `process_failed`/`render_process_terminated` 事件同样触发重建窗口。
  2. 3 分钟内 reload/重建 ≥3 次仍未恢复心跳 → `std::process::exit(3)`，由 watchdog 拉起整个进程（比反复 reload 更彻底）。
  3. 冷启动时从有效缓存恢复（§8），不依赖上次运行的内存状态。
- 若看门狗本身被杀：下次登录/重启由自启恢复（P1 不注册 Windows 服务/计划任务；"看门狗也被杀仍恢复"列为可选计划任务，不在 P1）。

### 4.5 窗口 / 显示 / 本地设置（v2.0：主屏 + 独立设置窗口）

- **两个窗口**（用户要求「看板桌面端应该有独立的设置页面，这是个独立的窗口」）：
  - **主窗口 `board`**：无边框、全屏（`fullscreen: true`）、铺在选定显示器上；`alwaysOnTop` 本地可开；隐藏光标可选；禁用右键/文本选择；始终只显示看板 / 绑定 / 阻塞界面，**不承载设置表单**。
  - **设置窗口 `settings`**：第二个 `WebviewWindow`，**普通窗口**（标题栏、约 1000×760、可缩放、独立任务栏项、可最小化；`visible:false`，首次打开时创建或按需创建）。标签页：**显示**（显示器、全屏、置顶、隐藏光标、缩放微调）｜**外观与内容预览**（只读显示当前生效 `BoardConfig` 及来源层："学校/账号/班级/设备/默认"；要改请到控制台）｜**声音与播报**（提示音开关/音量/试听；TTS 开关/语音/语速/试听）｜**同步与设备**（在线状态、revision、最近同步时间、立即同步、设备 ID、重新绑定、复制设备 ID）｜**本地换课覆盖**（P2 覆盖层管理）｜**日志与关于**（打开日志目录、版本、检查更新）。
  - 打开方式：主窗口右下角热区（默认 24×24 px，单击）、全局热键（默认 `Ctrl+Shift+M`）、托盘菜单「设置」。**主窗口始终是 kiosk**，不会切到普通窗口态；关闭设置窗口只关那个窗口，不退出应用、不影响看板。
  - 设置窗口的持久项走 Rust 命令 `local_settings_get/set`（写本机 `local-settings.json`），**不经服务端**。声音/播报的**默认值**可由服务端 `BoardConfig.presentation`（§7.2）统一下发；本机可覆盖开关/音量（属"本机运行能力"的偏好，不影响其他设备）。
  - 托盘菜单：打开设置 / 重新加载看板 / 退出；`Alt+F4` 只关设置窗口，退出必须走托盘「退出」或设置窗口里的按钮并确认。v1.0 的"维护模式窗口态"（`maintenance` 状态）**删除**——见 §5.4。
- 显示器选择：设置窗口里选「主屏 / 指定显示器」（列出 `available_monitors` 及分辨率）；本地设置存 `{ monitorName, width, height, x, y, dpiScale }`；启动时按名称+分辨率匹配，找不到回退主屏并记日志。P1 做"记忆选择 + 指定屏"；多屏同时展示（一机多屏各看不同内容）留 P3。
- **机器本地设置**（`%LOCALAPPDATA%\MornheIsland Board\local-settings.json`，不进服务端）：
  `monitorId/name, fullscreen(默认 true), alwaysOnTop(false), autostart(true), hideCursor(true), settingsHotkey(默认 Ctrl+Shift+M), apiBaseUrl(默认线上；开发可改), logLevel, localScaleAdjust? (默认 0，不叠加), sound:{enabled,volume}, tts:{enabled,voice,rate}`。
- **内容字段一律由服务端 BoardConfig 决定**（含主题/缩放/布局/公告/天气城市/背景/通知展示等）；本地设置**不覆盖**内容字段。"设备级覆盖"通过服务端配置层的 `scope=device` 实现（由有权限的账号在控制台 `/boards` 按设备编辑），避免"同一台机器两处配置打架"。
- 首次启动（无令牌）：主窗口显示"绑定"屏（大字配对码输入框 + 设备名 + 本机信息），可用键盘/鼠标操作；绑定成功后进入全屏展示；此时可随时打开设置窗口。

### 4.6 日志与隐私

- 滚动文件日志：`%LOCALAPPDATA%\MornheIsland Board\logs\board.log`（按天/大小滚动，保留 7 天，单文件 ≤5 MB）；级别 info，调试可开 debug。
- 记录：启动/退出/看门狗重启、配对结果、sync 成败与耗时、revision 变化、缓存写入/降级、命令执行结果、错误堆栈；**不记录** `Authorization`、`deviceToken`、配对码明文、完整响应体。
- 设备令牌只存 Windows Credential Manager（`keyring`），服务名 `MornheIsland Board`；缓存目录不含令牌。
- P3 的"日志上传/诊断"会先做本地脱敏并提示用户。

---

## 5. 模块划分与仓库结构

### 5.1 推荐布局（同一前端仓库，各子包独立 `package.json`）

> Q1 已拍板：**放主仓库**；**`board-core/` 与 `desktop/` 各有独立 `package.json`，能独立安装依赖**；其余（i18n 词条、类型、样式、工具）与主库共享。根 `package.json` **不加**桌面端依赖；`desktop/package.json` 用 `"@mornheisland/board-core": "file:../board-core"` 引用内核；i18n 词条与内核源码用相对路径 / Vite alias 共享（不复制、不发 npm 包）。

前端（`L:\MornheIsland`）：

```
L:\MornheIsland
├─ board-core/                     ← 新增：看板内核（纯展示；零 Nuxt / 零 Tauri / 零 localStorage）
│  ├─ package.json                 ← 独立（name `@mornheisland/board-core`；`vue` 为 peer/devDependency）
│  ├─ tsconfig.json
│  ├─ src/types.ts                 ← BoardData / BoardDay / BoardEntry / BoardExamEntry / BoardConfig / BoardWeather / BoardNotice（P2）
│  ├─ src/schedule.ts              ← 纯函数：currentWeek / todayEntries / mergeExamEntries / currentEntry / nextEntry / progress / remainMinutes / applyLocalOverrides（P2）
│  ├─ src/weather.ts               ← weatherEmoji / warning items
│  ├─ src/useBoardModel.ts         ← Vue 响应式封装（输入 settings/board/exams/now/termStart）
│  ├─ src/BoardView.vue            ← 从 board.vue 抽出的展示模板 + 样式（时钟/科目/进度/天气/跑马灯/公告/列表；P2 加全屏通知层）
│  ├─ src/BoardSettingsForm.vue    ← 设置抽屉表单（网页端 + 控制台编辑页复用；桌面端不用）
│  ├─ src/notice.ts / src/tts.ts   ← P2：全屏通知渲染 + TTS 适配接口（Web Speech API 封装；桌面端可换 Rust 侧）
│  └─ src/index.ts
├─ desktop/                        ← 新增：Tauri 桌面应用（独立 Vite 构建；两个入口 / 两个窗口）
│  ├─ package.json                 ← 独立：`@mornheisland/board-desktop`；`@mornheisland/board-core: file:../board-core`；`@tauri-apps/api`、`vue`、`vite` …；**不改根 package.json**
│  ├─ vite.config.ts / tsconfig.json
│  ├─ index.html（主窗口） / settings.html（设置窗口）
│  ├─ src/board.ts、src/settings.ts     ← 两个 Vite 入口
│  ├─ src/App.vue                       ← 主窗口：unpaired → pairing → board / blocked
│  ├─ src/settings/SettingsApp.vue      ← 设置窗口（§4.5 的 6 个标签页）
│  ├─ src/bridge.ts                     ← invoke/event 封装（唯一调 Tauri API 的地方）
│  ├─ src/i18n.ts                       ← 从 `../i18n/locales/*.json` 取同一份词条（Vite alias `@locales` → `../i18n/locales`）
│  ├─ src/styles/board-shell.css
│  └─ src-tauri/
│     ├─ Cargo.toml / Cargo.lock / tauri.conf.json / capabilities/*.json
│     └─ src/{main.rs, lib.rs, paths.rs, local_settings.rs, credentials.rs, cache.rs, api.rs,
│               sync.rs, pairing.rs, commands.rs, windowing.rs, logging.rs, media.rs（P2 提示音/TTS）, watchdog.rs}
├─ pages/board.vue                 ← 改为薄壳：仍保留全部网页交互；内部用 board-core 的 BoardView / useBoardModel
├─ pages/boards.vue                ← 新增：控制台「看板」单页（设备 / 配置下发 / 素材库 / 通知(P2) / 扫码通知设置）——路径 `/boards`（`/board` 已是网页大屏，不能占用）
├─ components/BoardConsole*.vue    ← 控制台看板页的组件（设备表、配置表单、素材库）
├─ tests/board-core.*.test.mjs     ← 纯函数单测（node --test，沿用仓库现有 vm/stripTypeScriptTypes 风格）
└─ docs/board-desktop/P0-architecture.md
```

后端（`L:\MornheIsland-Backend`）：

```
util/board_identity.ts        ← 常量、设备 ID/令牌/配对码生成与哈希、对外设备视图（复用 cw2_central 的 sha256Hex 等）
util/board_config.ts          ← BoardConfig 字段表（类型/范围/枚举/默认/三语文案键）、五层合并、锁定键、校验
util/board_payload.ts         ← 复用 loadClassBundle + buildCw2Schedule + exams 读取，产出 sync payload 与版本
util/board_assets.ts          ← MinIO 客户端（S3 签名：P1 定 `@aws-sdk/client-s3` 或 `minio`）、sha256、对象 key、预签名/代理读取
middleware/board_device.ts    ← requireBoardDevice（Bearer 设备令牌 → req.boardDevice）
router/board/pair.ts          ← POST /v1/board/pair
router/board/sync.ts          ← POST /v1/board/sync（心跳 + 增量 + acks + runtime.macs）
router/board/acks.ts          ← POST /v1/board/acks（独立回执，通知/命令的即时确认）
router/board/events.ts        ← P2 SSE：GET /v1/board/events
router/board/assets.ts        ← GET /v1/board/assets/:id（签名代理/302 到 MinIO 对象；公开只读、不可猜）
router/console/board/         ← pairing.ts / devices.ts（列表/停用/改班/解绑）/ config.ts（学校·账号·班级·设备各层读写 + 生效配置查询）/ assets.ts（MinIO 上传/列表/删除）/ notify.ts（P2）/ qr.ts（P2 扫码通知设置）
util/notify_router.ts / util/notify_deliveries.ts ← P2
```

> 备选：独立仓库（`mornheisland-board-desktop`），被 Q1 否决（用户选放主仓库）。独立 `package.json` 使桌面端依赖可单独安装、不污染 Web 的安装；代价是仓库略大、CI 需多一条桌面流水线。

### 5.2 边界原则

1. `board-core` 不认识 Nuxt、路由、Tauri、localStorage、`$fetch`；它的输入是数据对象，输出是模型与事件。
2. `desktop/src/` 只通过 `bridge.ts` 调 Rust；`src-tauri` 只通过 HTTP 调 `/v1/board/*`，**不直接访问数据库**。
3. 课表业务模型（ClassPlan / TimeLayout / 科目 / 考试编辑）**不进桌面端**——桌面只消费 `board.json` 同构的视图数据（`BoardData`）与考试条目；没有"课表编辑器"、不向服务端写课表。P2 的**本地换课覆盖层**只是本机展示层的临时替换（§11），不同步、不上传。
4. 现有课表/时间表/资源业务逻辑一行不改；`util/board_payload.ts` 只**调用**现有的 `loadClassBundle` / `buildCw2Schedule`。

### 5.3 `board-core` 对外契约（草案）

```ts
// 输入（字段名与现有 board.json / exams.json 完全一致，不新造业务模型）
interface BoardEntry { name: string; type: string; start: string; end: string; subject?: string; teacher?: string }
interface BoardDay   { weekDays: number[]; weeks?: number[]; weekDiv?: number; entries: BoardEntry[] }
interface BoardData  { identity: string; className: string; orgName?: string; weekCountDivTotal?: number; days: BoardDay[]; warnings?: string[]; updatedAt?: string }
interface BoardExamEntry { date: string; start: string; end: string; subject: string }
interface BoardConfig {  // §7.2 的 17 个字段；与现有 localStorage 设置同名
  termStart?: string; showClock: boolean; showSubject: boolean; showWeather: boolean; showNotice: boolean;
  showSeconds: boolean; showHints: boolean; warningSpeed: number; theme: "light" | "dark";
  textShadow: "auto" | "dark" | "light" | "none"; scale: number;
  bgType: "gradient" | "image"; bgValue: string;
  weatherLocation: string; weatherLocationName: string; notice: string;
  layout: { clock: XY; subject: XY; weather: XY; notice: XY };
}

// 纯函数（导出以便单测，行为以现 board.vue 为准）。t = 注入的翻译函数（如 "早读"/"上课"/"放学"/星期几 等文案），
// 内核不依赖 vue-i18n 实例；Nuxt 侧传 useI18n().t，桌面侧用同一份 i18n/locales/zh-CN.json 构造轻量 t。
type TFn = (key: string, params?: Record<string, unknown>) => string
buildBoardView(input: { settings: BoardConfig; board: BoardData | null; exams: BoardExamEntry[]; now: Date; t: TFn }): BoardViewModel
```

`BoardView.vue` props：`model`、`settings`、`weather`、`noticeHtml`、`editable`（网页 true / 桌面 false）、`showConsoleEntry`；emits：`layout-change`、`pick-class` 等网页壳需要的事件。桌面端不传 `editable`。

> 边界细节：`board.vue` 里若干标签（`早读`/`上课`/`课间`/`放学`/`周日…`/`第 N 节`）来自 i18n；抽取时一律改成 `t("…")` 调用并沿用现有键名。桌面端打包时把 `i18n/locales/zh-CN.json`（及 en/zh-TW，按需）随 `board-core` 引入，默认 zh-CN，不依赖 Nuxt i18n 运行时。

### 5.4 桌面端前端状态机

| 状态 | 进入条件 | 界面 |
|---|---|---|
| `booting` | 进程启动 | 读本地状态/缓存（<100 ms，不白屏闪烁）；有令牌→`board`，无→`pairing` |
| `pairing` | 无令牌 / 已解绑 | 绑定屏：输入配对码、设备名、显示 `boardDeviceId`（已绑定时）；调用 `pair` |
| `board` | 有令牌（缓存可先渲染） | 全屏看板 + 轻量状态点（在线/离线/待同步）；首次无缓存显示"正在同步…" |
| `pairing`（重绑） | 设置窗口点"重新绑定" | 清令牌与缓存 → 配对屏 |
| `blocked` | sync 返回 revoked / disabled / 401 | 全屏提示"设备已解绑/已停用，请联系管理员" + 设备 ID；不再展示缓存内容 |
| （无 `maintenance`） | 设置是**独立窗口**，不是状态 | 主窗口始终处于 `booting`/`pairing`/`board`/`blocked` 之一；设置窗口可同时打开 |

---

## 6. 设备身份与绑定

### 6.1 概念

| 名称 | 定义 | 生成方 | 存放 | 用途 |
|---|---|---|---|---|
| `boardDeviceId` | 服务端签发的设备公开 ID（UUID v4 字符串，`crypto.randomUUID()`）；对外展示/日志/接口用 | 服务端（pair 时） | 服务端 `_id` 旁；客户端本地状态 | 设备的主标识；**不是秘密** |
| `installationId` | 每次安装随机生成的 UUID；仅用于排障/重复注册去重，不参与鉴权 | 客户端首次运行 | 本地 `local-state.json` | 分析/支持；可省略 |
| `deviceToken` | 32 字节随机 `base64url`；`Authorization: Bearer <token>` | pair 时服务端签发一次 | 客户端：Windows 凭据管理器；服务端：只存 `sha256` | 设备鉴权 |
| `pairingCode` | 8 字符 `XXXX-XXXX`（沿用 CW2 的 32 字符字母表与格式） | 控制台签发 | 服务端存 `sha256`；控制台显示一次 | 首次绑定/重绑；一次性、短时有效 |
| `pairing code id` | 配对码记录 `_id` | 服务端 | `board_pairing_codes` | 审计、消费标记 |
| `classId` | 该设备当前展示的班级（ObjectId） | 控制台绑定时选择 | 只在 `board_devices.classId` | 数据范围由服务端据此决定；**客户端上报的 classId 一律忽略** |
| `macs`（多网卡） | 设备本机所有物理网卡的 MAC（规范化 `AA:BB:CC:DD:EE:FF`），由设备在 pair/sync 的 `runtime.macs[]` 自报；**只用于"同一台物理机"匹配（通知去重），不作身份、不作鉴权**（可伪造；服务端只存哈希 `macHashes`） | 客户端采集 | 服务端只存 `macHashes: sha256("mi-board-mac:"+mac)`；设备本地 `local-state.json` 存明文清单 | §9.3 通知路由：与 `ci_clients.mac` 哈希比对，同一物理机只命中一个通道 |

> 明确：**`boardDeviceId` 由服务端生成**，不采用"客户端自报 ID 当身份"；`classId` 不作为身份，也不能通过 URL `?id=` 或客户端传入字段影响设备看到的班级（sync 只按 `req.boardDevice.classId` 取数）。这与"不复用现有用户 JWT / 不用 `?id=` 选班"一致。

### 6.2 新集合（MongoDB）

#### `board_devices`

```jsonc
{
  "_id": ObjectId,
  "boardDeviceId": "b8f6…-uuid-v4",        // 公开 ID（唯一索引）
  "userId": ObjectId,                       // 绑定操作人（班级 owner；用于账号级配置、审计）
  "classId": ObjectId,                      // 当前展示班级（唯一数据范围来源）
  "name": "高一(3)班 门口看板",               // 控制台可改，≤64
  "tokenHash": "sha256 hex",                // 只存哈希；唯一索引
  "tokenIssuedAt": Date,
  "tokenRotatedAt": Date | null,
  "revoked": false, "revokedAt": Date | null, "revokedBy": ObjectId | null,
  "disabled": false, "disabledAt": Date | null, "disabledBy": ObjectId | null,
  "lastSeen": Date | null,
  "onlineSince": Date | null,               // 由离线→在线转换时写，便于“已在线 2 小时”
  "installationId": "uuid",                 // 可选，仅排障
  "appVersion": "0.1.0", "webviewVersion": "150.0.4078.99", "osVersion": "Windows 11 23H2",
  "screen": { "width": 1920, "height": 1080, "scaleFactor": 1, "monitorName": "DISPLAY1" },
  "macHashes": ["3f9c…", "a1d2…"],          // 设备自报 MAC 的加盐哈希（去重/匹配用）；不落明文，控制台只显示哈希前 8 位
  "appliedConfigRevision": 12,              // 客户端回报，控制台展示“已应用”
  "lastConfigError": null,
  "pairedBy": ObjectId, "pairCodeId": ObjectId,
  "createdAt": Date, "updatedAt": Date
}
```

索引：`{boardDeviceId: 1}` unique；`{tokenHash: 1}` unique；`{classId: 1, revoked: 1}`；`{userId: 1}`。  
在线判定：`!revoked && !disabled && lastSeen && (now - lastSeen) <= 3 * pollInterval`（默认 35 s，沿用 CW2 的 35 s 口径）。**不存 online 布尔字段**（重启不会留脏在线态；与 `ci_clients` 的 `online` 落库不同）。

#### `board_pairing_codes`

```jsonc
{
  "_id": ObjectId,
  "codeHash": "sha256(normalizedCode)",      // 唯一索引（码统一大写、去连字符后再哈希）
  "userId": ObjectId, "classId": ObjectId,   // 绑定目标班级
  "note": "东教学楼 2 楼",                     // 可选，仅控制台显示
  "createdBy": ObjectId,                       // 可能为受托人
  "createdAt": Date, "expiresAt": Date,        // 默认 10 分钟，范围 60–1800 s
  "consumedAt": Date | null, "consumedByDeviceId": ObjectId | null
}
```

索引：`{codeHash: 1}` unique；`{expiresAt: 1}`（非 TTL，或 `expireAfterSeconds: 86400` 惰性清理，二者均可；建议 TTL +1 天后自动删）；`{userId: 1, createdAt: -1}`。

**签发限流**（防刷码）：同一账号未消费且未过期的码 ≤ 10；两次签发间隔 ≥ 2 s；同一班级未过期未消费码 ≤ 3。
**消费限流**（防撞码）：`/v1/board/pair` 失败按 IP 计数（10 次/10 分钟）+ 全局（60 次/10 分钟）；失败响应不区分"码不存在/已过期/已用"（统一 `pairing_invalid`），仅服务端日志记录原因。码空间 32^8 ≈ 1.1×10^12，配合 10 分钟有效期与限流足够。

### 6.3 新端点（设备端，`/v1/board/*`，除 pair 外均 Bearer 设备令牌）

| 方法与路径 | 鉴权 | 请求体 | 成功响应 | 说明 |
|---|---|---|---|---|
| `POST /v1/board/pair` | 配对码（公开，白名单） | `{pairingCode, deviceName, installationId?, appVersion, platform:"windows", osVersion?, webviewVersion?, screen?:{width,height,scaleFactor,monitorName?}, macs?:string[]}` | `{protocolVersion:1, boardDeviceId, deviceToken, pollIntervalSeconds:10, class:{id, name, orgName?}, config:{revision, updatedAt, values}, schedule:{...}?}` （同 sync 结构，首包直接带可用数据，减少一次往返） | 原子消费（`updateOne({_id, consumedAt:null}, {$set:{...}})`）；同 `installationId` 已有未吊销设备 → 409（需先解绑，或走重绑码）；校验 `deviceName` 1–64；`macs` 仅规范化后存哈希（≤8 个，去重） |
| `POST /v1/board/sync` | 设备令牌 | `{protocolVersion:1, known?:{classId?:string, configRevision?:number, scheduleVersion?:string, examsVersion?:string}, appliedConfigRevision?:number, runtime?:{appVersion?, webviewVersion?, screen?, monitorName?, macs?:string[]}, acks?:[{notifyId, state, at?, errorCode?, message?}], commandAcks?:[{commandId, status:"succeeded"\|"failed", message?}]}` | `{protocolVersion:1, serverTime, pollIntervalSeconds, device:{boardDeviceId, classId, className, orgName?, name, onlineSince}, config:{revision, updatedAt, values, hash}, schedule:{version, updatedAt, data:BoardData}\|null, scheduleError?, exams:{version, updatedAt, entries}\|null, commands?:[{id, type, payload, issuedAt, expiresAt}], notifications?:[...], acks:{accepted,ignored}, commandAcks:{accepted,ignored} }` | 每次调用都刷新 `lastSeen`；`known` 缺失或 `known.classId ≠ device.classId` → 全量返回 `schedule/exams`；否则每当 version 一致就**省略**该字段（客户端保留缓存）。`config` **始终返回**（≤ ~16 KB）；`serverTime` 用于时钟偏差提示；`runtime.macs` 变化则重算 `macHashes`（仅匹配用途）；完整形状见 §10.3 |
| `POST /v1/board/acks` | 设备令牌 | `{protocolVersion:1, acks?:[{notifyId, state:"received"\|"displayed"\|"expired"\|"failed", at?, errorCode?, message?}], commandAcks?:[{commandId, status:"succeeded"\|"failed", message?}]}`（≤50 条/次） | `{protocolVersion:1, serverTime, acks:{accepted, ignored}, commandAcks:{accepted, ignored}}` | 收到通知/展示完成/命令执行后**立即**调用（不等待下一次 sync）；幂等、状态只前进；同一形状的 `acks[]`/`commandAcks[]` 也可随 sync 兜底补报，两端按 `(notifyId, state)` / `commandId` 去重；限流 30 次/分/设备 |
| `GET /v1/board/assets/:id` | 公开（或同源；不可猜 id） | — | 302 到 MinIO 预签名 URL（或流式代理）；`Cache-Control: public, max-age=31536000, immutable`；`ETag`=sha256 | Q2 已定：存 MinIO 对象；只读静态图 |

> 可选别名：`/api/v1/board/*`（与 CW2 设备端同时挂 `/api` 前缀的做法一致，便于反代配置）。P1 两个前缀都挂。

**设备鉴权中间件 `requireBoardDevice`**（放在 `middleware/board_device.ts`，在设备路由里用）：

```
Bearer token → sha256 → board_devices.findOne({tokenHash})
  !doc            → 401 {code:401, error:"device_invalid_token", msg:"设备凭据无效，请重新绑定"}
  doc.revoked     → 401 {code:401, error:"device_revoked", msg:"设备已被解绑"}
  doc.disabled    → 403 {code:403, error:"device_disabled", msg:"设备已停用"}
  else            → req.boardDevice = doc; next()
```

**错误体约定**：`{code: <http status 或业务码>, msg: "中文提示", error?: "机器可读码"}`；HTTP 状态真实反映结果（2xx/4xx/5xx）。新端点不用"HTTP 200 + code:401"的旧约定。

### 6.4 绑定 / 重绑 / 解绑 / 停用 / 改班

**首次绑定**

1. 控制台（有权限的账号）：`POST /v1/console/board/pairing-codes {classId, note?, expiresInSeconds?}` → 返回 `{code:"A7K2-9QMD", expiresAt}`，**只显示一次**（库里只有 hash）。
2. 老师/电教委员在教室电脑上打开桌面端（首次自动进入绑定屏），输入设备名（默认"计算机名"）与配对码。
3. 桌面端 `POST /v1/board/pair`。服务端：查 `codeHash`（未消费、未过期）→ 校验班级仍存在、权限 → `updateOne` 原子消费 → 建 `board_devices`（`boardDeviceId = randomUUID()`、`tokenHash = sha256(token)`、`userId = 班级 owner`、`classId = cls._id`、`pairedBy = 当前操作人`）→ 返回 token + 首包 config/schedule。
4. 桌面端把 token 写 Credential Manager、`boardDeviceId` 写本地状态、缓存首包，进入 `board` 状态。
5. 控制台 `GET /v1/console/board/devices?classId=` 能看到它（在线 = lastSeen 新鲜）。

**重绑**：控制台"解绑/重新绑定" → `POST /v1/console/board/devices/:boardDeviceId/revoke`：`revoked=true`、`revokedAt`、`revokedBy`、**`tokenHash` 重写为随机垃圾哈希**（旧令牌立即失效；与 CW2 `unpair` 同法）。设备下次 sync 收到 401 → 进入 `blocked`（全屏提示 + 显示设备 ID/解绑原因），清掉令牌与课表缓存。再次绑定即重新生成配对码。
可选"换令牌不换设备"（重新签发 token 但保留 `boardDeviceId`）→ P2 再加，P1 用重绑。

**停用 / 启用**：`POST /v1/console/board/devices/:boardDeviceId/disable {disabled: true|false}`。停用期间 sync 返回 403 `device_disabled`（令牌仍有效，不删数据，便于恢复）；设备屏显示"已停用"。停用 ≠ 解绑，权限上等同"有设备管理权限"。

**改班（班级切换）**：`POST /v1/console/board/devices/:boardDeviceId/class {classId}`。服务端校验新班级在当前账号可管理集合内；更新 `board_devices.classId`；**同时把旧班与新班的 `board_config_state.revision` 各 +1**（设备配置层保留，班级层/账号层随新班重新合并）。设备下次 sync：`device.classId` 变化 → 客户端丢弃 `schedule/exams` 缓存（清空旧班数据，不能残留）、立即拉新班数据；`config` 变更随之生效。客户端若检测到 `classId` 与自己缓存不一致，一律以服务端返回的文案为准并清旧缓存。

**删除设备**：P1 不做物理删除；`revoke` 即等效。若需清理，控制台提供 `DELETE`（仅对 revoked 且超过 N 天）留 P2。

### 6.5 服务端权限（控制台端点，JWT）——按委托能力位（cap）分级，不沿用 CW2 的粗放写法

> ⚠ 勘察发现：现有委托 `ci_grant` 有 6 个能力位（`view` / `resource.edit` / `resource.delete` / `device.control` / `device.restart` / `notify.send`，`util/ci_grant.ts:27-42`），`grantedClassIds(db, userId, caps)`（`:206`）按能力过滤；`router/console/ci/grpc.ts` 已按 `notify.send`（通知）与 `device.control`（设备/重启）分别校验。**但 CW2 集控路由（`router/console/ci/central.ts` 等）只用 `grantedClassIdsAny`（任何 cap 都算，包括仅 `view` 的只读受托人）**——这是既有缺口，**Board 不复制它**；Board 的写操作一律按能力位判定（自己的班不受限；受托班必须有对应 cap）。

`accessibleClassIds(req)` 是**可读**集合 = 自己名下班级 ∪ `grantedClassIdsAny(db, userId)`（见 `router/console/ci/central.ts:121`）。

| Board 控制台操作 | 自己的班 | 受托班所需 cap |
|---|---|---|
| 设备列表（含在线/配置 revision）、读配置、读配对码历史 | ✅ | `view`（任意） |
| 签发配对码、停用/启用、解绑、改班、重命名 | ✅ | **`device.control`** |
| 写 `scope=class` / `scope=device` 配置、上传/删除壁纸资产 | ✅ | **`resource.edit`**（`resource.delete` 用于删资产） |
| 写 `scope=account` 配置 | 仅本人（`targetId = self`） | — |
| P2 发送通知（任一通道 board/ci_grpc/cw2） | ✅ | **`notify.send`** |
| 写 **`scope=school`** 学校层配置 / 锁定字段 / 读学校层 | 仅学校 **owner / admin**（`util/school.ts` 的 `getSchoolRole` ∈ {owner, admin}；member 只读） | 不属于班级委托能力；学校层由 `isSchoolRole` 判定（`router/console/ci/schools.ts` 同款校验） |
| 写 `scope=school` 时 `targetId = schoolId` | — | 非该校 owner/admin → 403 `{error:"forbidden_school_role"}` |

- 校验方式：`owned = cls.userId == actor`；否则 `grantedClassIds(db, actor, [cap]).includes(classId)`。不满足 → 受托但无该能力 → **403** `{error:"forbidden_cap", msg:"你的委托不包含「…」"}`；班级完全不可见 → **404**。
- **学校层（v2.0 新增）**：学校配置**按 `schoolId`** 存（`board_configs.scope="school", targetId=schoolId`）。能写的人 = 该校 `ci_school_members` 中 `role ∈ {owner, admin}` 的账号（复用 `util/school.ts: getSchoolRole / isSchoolRole`；`member` 只读）。学校层只对**当前属于该校的班级**生效（`ci_classes.schoolId == schoolId`）；学校成员关系变化（升级/加入/退出）或班级 `schoolId` 变化时，对应班级 `board_config_state.revision` 要 +1；设备 sync 的 `config.sources` 会体现 `school`。学校层可设 `lockedKeys[]`（字段点路径，如 `["showWeather","weatherLocation","layout.clock"]`）：**被锁字段，账号/班级/设备层的值被忽略**（仍保存，解锁后恢复），生效值只取学校层（若学校层未给该字段值，则取默认值并锁住——即"锁定为当前值"：保存锁定时把学校层该字段值一并写入）。
- 设备列表返回只含可读班级的设备；不提供"全部设备"全局列表（防越权）；`classId` 过滤参数必须在可读集合内。
- 设备上报的 `appVersion/screen/...` 只用于展示，不赋予任何权限；`userId`、`classId` 从不接受客户端提交。
- 既有 CW2 缺口是否顺带修（`central.ts` 写路径补 cap 检查）**不在本次 P0/P1 范围**，需另行确认；P0 只记录在风险/待办（§13 R23）。

### 6.6 凭据安全

- 令牌只在配对响应里出现一次；之后任何接口不回显（控制台只显示 `boardDeviceId` 后 4 位/指纹）。
- 服务端只存 SHA-256；日志中间件与业务日志都不打印 `Authorization`；错误响应不带令牌。
- 客户端：Credential Manager（当前用户）；不写进 `local-state.json`、缓存、日志、崩溃报告；卸载不自动清除（可在设置窗口"清除凭据"）。
- 传输：只允许 HTTPS（`apiBaseUrl` 默认线上；开发 `http://127.0.0.1:7000` 白名单例外，正式构建不允许 http 明文）。
- 风险边界（诚实说明）：设备令牌不是硬件绑定；拥有本机同一 Windows 用户权限的人可以取出令牌。由于看板展示数据本来就是公开信息，令牌被盗的主要影响是"以该设备身份收命令/回执"，可即时解绑止损；更强的设备密钥（TPM/证书）列入 P3 可选增强，不在 P1。
- 审计：配对码签发/消费、解绑、停用、改班、配置修改记录 `createdBy/updatedBy/actor` 与时间；可在 `request_log`（JWT 请求带 user_id）追溯。

---

## 7. 配置模型与同步

### 7.1 分层与优先级（v2.0：五层 + 学校锁定）

```
系统默认（代码常量 BOARD_CONFIG_DEFAULTS）
   ← 被 学校（scope:"school"，targetId = schoolId；仅当班级 ci_classes.schoolId 存在）
       ← 被 账号默认（scope:"account"，targetId = 班级 owner 的 userId）
           ← 被 班级展示（scope:"class"，targetId = classId）
               ← 被 设备配置（scope:"device"，targetId = boardDeviceId）
                     = 设备生效配置（effective）
```

- **学校层（v2.0 新增，用户要求："学校可以分发看板设置，就像希沃锁屏屏保由集控下发"）**：
  - **生效条件**：班级文档有 `schoolId`（学校里已聚合的班级；`ci_schools` / `ci_school_members` / `util/school.ts`）。没有 `schoolId` 的班级**直接跳过学校层**，合并结果与 v1.0 完全相同——沿用既有决定：`orgName` 为空的班级不做任何处理、不催建校、不迁移。
  - **谁能写**：该校 `ci_school_members.role ∈ {owner, admin}`（`getSchoolRole`/`isSchoolRole`）；`member` 只读。学校层**不走**班级委托 `ci_grant` 的能力位（`ci_grant` 是班级级委托）。
  - **作用域**：该校所有班级在合并时共用同一份学校层 `values`。
  - **锁定（`lockedKeys`）**：学校层文档带 `lockedKeys: string[]`（点路径：`"showWeather"`、`"weatherLocation"`、`"layout.clock"`、`"bgType"`、`"bgValue"`、`"presentation.sound"` …）。**被锁字段：合并时只取学校层的值**，账号/班级/设备层的同名字段被忽略（仍保存，不删；解锁后自动恢复）。锁定时若学校层未给该字段值，保存接口自动把"当前生效值"写进学校层该字段（= 锁在当前值）。
  - **校验**：`lockedKeys` 必须是 `BoardConfig` 已定义的顶层键或子键（`layout.*`、`presentation.*`）；未知键 400。`bgType`/`bgValue` 是原子对：锁其一必须锁两者且学校层两者都有值。
  - 生效锁定集合随 sync 的 `config.lockedKeys` 下发；设置窗口把它标为"由学校锁定"（只读）。网页看板仍用 localStorage（不参与这五层）。
- 网页看板**不参与**这套配置：网页看板继续用 `localStorage["mi-board-settings-v1"]`，行为零变化。控制台编辑服务端配置的 UI 独立（见 §7.4）。
- 生效配置由服务端合并后整包下发（`config.values` 是完整对象，不是 patch）→ 客户端不需要理解层级、不做 merge，减少不一致。

**合并规则**（`util/board_config.ts` 与 `board-core` 共用同一份字段表概念，但服务端是权威）：

- 顶层字段：后面的层覆盖前面的层；**缺省或 `null` = 继承**（不覆盖）；空字符串 `""` 是有效值（可用来清空公告/天气城市）。
- `layout`：按子键（`clock/subject/weather/notice`）逐个覆盖（每层可只给其中一个块）；块内 `{x,y}` 整体替换（必须同时给 x、y）。
- `bgType/bgValue` 是**原子对**：某层要么两者都给、要么都不给（给了一个 → 400）；合并时整对取自"定义 `bgType` 的最高层"。合并完的生效配置还要再过一遍 `validateBoardConfig(effective)`（含 `bgType/bgValue` 一致性）；不合法 → 服务端回退到下一合法组合并记 warn（防跨层组合出坏值）。
- 数组/其它对象一律整体替换（本 schema 里没有其它数组字段）。
- **锁定优先**：若某字段在 `lockedKeys` 中，合并后强制取学校层该字段值（学校层缺失则取默认值并在保存锁定时补齐，写入时保证不缺），不再接受更低层的覆盖。

### 7.2 `BoardConfig` 字段（= 现有看板设置中"影响展示的内容"，由服务端管理）

| 字段 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `termStart` | `YYYY-MM-DD \| ""` | 默认 `""`；空 = 第 1 周 | 学期开始日期；`currentWeek` 用本地日期算 |
| `showClock` `showSubject` `showWeather` `showNotice` | boolean | 默认 true | 显示开关 |
| `showSeconds` `showHints` | boolean | 默认均为 true（现 `defaultSettings` L484） | 秒数、操作提示 |
| `theme` | enum `light\|dark` | 默认 `light` | 主题 |
| `textShadow` | enum `auto\|dark\|light\|none` | 默认 `auto` | 文字阴影 |
| `scale` | int | 60–200（步进 5），默认 100 | 整体缩放（%） |
| `warningSpeed` | int | 2–12，默认 4 | 预警跑马灯速度（字/秒） |
| `showNotice` 的 `notice` | string(markdown) | ≤ 4000 字符，默认见现 `defaultSettings` | 看板公告 |
| `weatherLocation` | string | 数字 LocationID 或 `""`；`""` = 服务端默认城市 | 必须已经 `qweather_locations` 允许（或由控制台 lookup 选择后写入） |
| `weatherLocationName` | string | ≤ 40 | 仅显示用 |
| `bgType` | enum `gradient\|image` | 默认 `gradient` | 背景类型 |
| `bgValue` | string | gradient：≤ 300 的 CSS 渐变值（白名单校验）；image：`https://…` / `http://…` / `/api/v1/board/assets/<id>`，≤ 600 | 背景值。⚠ **服务端配置不收 `data:`**（现有网页本地上传是 canvas→base64 dataURL 存 localStorage，属"网页本地设置"旧行为，不进 BoardConfig；桌面端不读 localStorage）。网页旧 dataURL 保留不动。 |
| `layout` | `{clock,subject,weather,notice}` 各 `{x:0–100,y:0–100}` | 默认同现 `defaultSettings` | 位置百分比 |
| `presentation` | `{sound:boolean, volume:0–1, speak:boolean}` | 默认 `{sound:true, volume:0.8, speak:true}` | （v2.0）P2 通知的默认展示参数：提示音 / 音量 / 语音播报；独立设置窗口可本机覆盖 sound/volume/speak（本地偏好优先，仅本机）。P1 可先不启用该字段（服务端合法保留） |

> 字段表是**设计值**，P1 实现时以 `pages/board.vue` 的 `defaultSettings()`（L484）与各控件 `min/max` 为唯一真值逐项核对（本报告已列出现有 17 个字段；`identity` 不进 BoardConfig——它由绑定决定）。
> 不放进 BoardConfig（本地机器级，见 §4.5）：显示器、自启、全屏、置顶、快捷键、apiBaseUrl、日志级别。

**校验**：`PUT` 时按字段表逐项校验（类型、枚举、范围、长度）；未知键直接 400（防拼写错误静默失效）；**单层 `values` ≤ 8 KB**（生效 config ≤ ~16 KB，公告 4000 字符 + 其余字段在内；所以响应里 `config` 是"几 KB～十几 KB"）。
**壁纸/图片（v2.0：MinIO）**：`bgValue` 的 image 只允许 `https://…`（含 MinIO 对象 URL）或 `/api/v1/board/assets/<id>`（**推荐**，服务端按 id 反向代理/302 到 MinIO，可换签名、可删）。上传入口在控制台 `/boards` 素材库：`POST /v1/console/board/assets`（multipart，≤ 8 MB，jpg/png/webp，sha256 去重）→ `util/board_assets.ts` 用 IAM 凭证（`config.ts` 的 `minio` 配置/env，**后补**）把对象写入 `board/assets/<sha256>.<ext>`，`board_assets` 存 `{id, sha256, ext, size, mime, width?, height?, uploadedBy, createdAt}`。对象桶权限：**私有桶 + 服务端代理**（或桶策略仅允许服务端 key 读取）；`GET /v1/board/assets/:id` 公开只读（id 不可猜 + `Cache-Control: immutable`）。**不落服务器磁盘、不存 Mongo 二进制**。
**读取**：`GET /v1/console/board/config?scope=account|class|device&targetId=` 返回该层 `{values, updatedAt, updatedBy, revision?}` + 上层继承链 + 当前生效配置（便于 UI 显示"继承自…"）。

### 7.3 版本、更新时间与同步状态

服务端集合：

#### `board_configs`

```jsonc
{ "_id": ObjectId, "scope": "school"|"account"|"class"|"device", "targetId": "schoolId|userId|classId|boardDeviceId" (字符串),
  "values": { /* Partial<BoardConfig>，只存本层设置的键 */ },
  "lockedKeys": ["showWeather", "layout.clock"],   // 仅 scope="school" 使用；其它层恒为 []（v2.0）
  "updatedAt": Date, "updatedBy": ObjectId }
```
唯一索引 `{scope: 1, targetId: 1}`。

#### `board_config_state`（每班一个版本计数）

```jsonc
{ "_id": "<classId>", "revision": 12, "updatedAt": Date }
```
每次写 `board_configs`（任一作用域）后，对受影响班级（账号级 = 该账号名下所有班；班级级 = 该班；设备级 = 该设备所在班）执行 `$inc revision` → 单调递增。写接口返回新 revision。

**v2.0 学校参与后的受影响班**：写 `scope="school"`（values 或 lockedKeys 任一变化）= `ci_classes.find({schoolId: ObjectId(targetId)})` 的全部班各 +1；学校升级（`POST /v1/console/ci/schools/upgrade` 把班级 `schoolId` 设为学校）、班级改 `schoolId`、学校成员角色变化（owner/admin/member）**也由这些接口把受影响班级 revision +1**（否则设备要等下一次别的改动才拿到学校层）。学校被删/解散（若有）同理。实现时抽一个 `bumpClassRevisions(classIds)` 统一调用（`util/board_config.ts`）。

**`PUT` 语义**：整层替换——`values` 即该层保存的全部键（未给出的键 = 从该层删除、回退继承）；要保留旧键由控制台 UI 先读后整份提交。**`expectedRevision` 必须是原子 CAS**（不能"先读后写"两步）：

- `scope=class` / `device`（受影响班 = `classId` 或设备当前 `classId`）：先 `board_config_state.findOneAndUpdate({_id: classId, revision: expectedRevision}, {$inc:{revision:1}, $set:{updatedAt: now}})`；**无匹配** → 若文档不存在且 `expectedRevision` 为 0/缺省，则 upsert `{_id, revision:1}`；否则返回 **409** `{error:"revision_conflict", currentRevision}`。CAS 成功后再 upsert `board_configs`。两步之间失败时 revision 已 +1 但 values 未变 → 客户端重拉得到原值，无害。
- 不带 `expectedRevision` 的写：重试 CAS（读当前值 +1），或直接 `$inc`（单写者场景）；实现上统一用同一条 CAS 路径（不匹配重试 ≤2 次）。
- `scope=account`：不需要 CAS；先 upsert 账号层，再对 `owner=该 userId` 的所有班 `$inc revision`。
- `scope=school`**（v2.0）**：不要求 CAS（一次写入影响该校全部班，各 revision 不同；最后写入生效）；写后对全部 `ci_classes.schoolId == schoolId` 的班 `$inc revision`。学校层写入**必须**同时带完整 `values` 与 `lockedKeys`（整体替换语义同其它层；`lockedKeys: []` 表示学校不锁任何字段）。

- 同步：设备上报 `known.configRevision`；服务端算出该设备当前 `config.revision`。**始终返回 config**（≤ ~16 KB，便于首次/兜底）；客户端比对 `(classId, revision, hash)`，变化才应用（否则保留内存配置，避免无谓重渲染）；`classId` 变化一律重应用并清空旧班 known。
- 若设备上报 `appliedConfigRevision < revision`，控制台可显示"已下发 v12 / 设备已应用 v11（待同步）"；`appliedConfigRevision` 由客户端在**真正应用并渲染成功后**随下次 sync 上报（`appliedConfigRevision`），不信任客户端声称"已应用"做任何权限判断，仅展示。
- 并发写：`PUT` 带 `expectedRevision`（可选），按 scope 解释：
  - `scope=class`：与 `board_config_state.revision`（该班）不一致 → 409 `{error:"revision_conflict", currentRevision}`，UI 提示刷新后重试；
  - `scope=device`：与该设备**当前所在班**的 `revision` 校验；
  - `scope=account`：一次写入影响该账号名下多个班（各自 revision 不同），**不带** expectedRevision（覆盖该账号的账号层整份 values，属所有者自己的低级冲突，按最后写入生效）；
  - 说明：revision 是**班级粒度**——给设备 A 加设备层覆盖也会让同班其他设备的 revision +1，它们下一轮会重新拉取同一份（未变的）配置，可接受。控制台 UI 写配置前先读一次当前 revision 并原样带回。
- 账号层 `targetId` = 写入时该班级**当前 owner** 的 userId（不是设备上记录的历史 userId）；班级转交后新 owner 的账号层随之生效，旧 owner 的账号层不再叠加。

#### 课表 / 考试 / 公告 的版本

| 内容 | `version` 计算 | `updatedAt` |
|---|---|---|
| `schedule` | 对下发的 `BoardData` **去掉 `updatedAt` 后**的规范化 JSON 做 `sha256`（取前 16 hex）；内容不变则 version 不变。⚠ `board.ts` 每次响应都写 `updatedAt: new Date().toISOString()`（实时生成），**绝不能把它算进哈希**，否则每轮 sync 版本都变 | 取 classplan/timelayout/subjects 资源文档的最大 `updatedAt`（若资源无该字段，回退 `updatedAt:null`）；`data.updatedAt` 仍随 board.json 原样下发（响应生成时间），客户端展示"课表更新于"用 `schedule.updatedAt`（资源时间） |
| `exams` | `entries` 规范化 JSON 哈希 | `ci_exams.updatedAt` |
| `config` | `revision` 整数 + `hash`（生效 values 规范化哈希）+ `lockedKeys`（生效锁定集合）+ `sources`（每个生效键来自哪一层：`default`/`school`/`account`/`class`/`device`，便于控制台/设置窗口显示"来源"） | `board_config_state.updatedAt` |
| `公告` | 属于 config 的 `notice` 字段（随 config revision） | 同上 |

- 课表编辑后无需额外钩子：`router/ci/board.ts` 与 Board sync 都实时读 `loadClassBundle`（同源），下一次 sync（≤10 s）即见新内容；`scheduleVersion` 由内容哈希自然变化。**不新建"课表发布"流程**——与任务书"课表修改必须走现有服务端业务体系"一致（编辑仍在现有课表编辑器里）。
- 客户端应用新 schedule：校验通过 → 原子写缓存 → 再切换界面 → 上报 `applied`？P1 只上报 `known.scheduleVersion`（下一轮即证明客户端已取到）；`displayed` 概念留给通知。

#### `board/config` sync 响应形状

```jsonc
{
  "config": { "revision": 12, "updatedAt": "…", "hash": "…", "values": { /* 完整 BoardConfig */ },
              "lockedKeys": ["showWeather"], "sources": { "showWeather": "school", "scale": "class", "notice": "device" } },
  "schedule": { "version": "ab12…", "updatedAt": "…", "data": { /* = board.json 全部字段：identity,className,orgName,weekCountDivTotal,days,warnings,updatedAt */ } },
  "exams": { "version": "cd34…", "updatedAt": "…", "entries": [ /* ci_exams entries */ ] }
}
```

- `schedule.data.identity` 仍存在（沿用 board.json 的字段形状），但**客户端展示/取数不以它为身份**；它只是同一份视图数据的原有字段。
- `schedule.version` 由 `{identity, className, orgName, weekCountDivTotal, days, warnings}` 的内容哈希决定（= 整个 `BoardData` 去掉 `updatedAt`）。`warnings` 变化也会让 version 变（属课表数据质量提示）；天气预警走 weather payload，不在 schedule 里。
- 无课表/时间表（原 `board.json` 会 409 的情况，实测 `router/ci/board.ts:35-46`：`!bundle.classplan || !bundle.timelayout` → 409「该班级还没有关联课表或时间表」）：sync **不失败**，返回 `schedule: null` + `scheduleError`。枚举：`!bundle.classplan` → `"classplan_missing"`；有 classplan 无 timelayout → `"timelayout_missing"`（`loadClassBundle` 语义）。桌面端显示与网页一致的"该班还没有课表"空态，不影响绑定与其他内容（公告/天气/时间照常）。
- **班级被删**（`board_devices.classId` 指向的班级文档已不存在）：`board.json` 路径是 404；sync 返回 **409 `{code:409,error:"class_missing",msg:"设备所属班级已被删除，请重新绑定或改班"}`**；桌面进入 `blocked` 屏（保留缓存但**不展示内容**，与 disabled 一样可恢复：重新绑定/改班后 sync 成功即回 `board`）。
- 数据校验：客户端用 `board-core` 的校验器检查 `days/entries/时间格式`；不合法 → 丢弃本次更新、保留最后有效缓存、上报 `lastError` 到 sync 的 `runtime.lastError`。

### 7.4 配置从哪来（控制台 UI 流程，v2.0：独立单页 `/boards`）

> 用户已拍板：**"在控制台单独开一页吧。放到看板设置里面能维护的程度基本为零了。"** → 控制台新增**独立页面「看板」**（`pages/boards.vue` → 路由 `/boards`；`/board` 是网页大屏页面不能占用）。侧栏 `ops` 组加一项「看板」（图标 `Monitor`/`Picture`；与现有的网页大屏入口区分开——现有 sidebar 的"看板"是 `target:_blank` 打开 `/board`，新增的是控制台管理页 `/boards`）。

页面结构（P1 单页 4–5 个标签，P2 再加 2 个）：

| 标签 | P1/P2 | 内容 |
|---|---|---|
| 总览 / 设备 | P1 | 看板设备表：名称、`boardDeviceId`、班级、在线（35 s）、最后同步、`appliedConfigRevision` vs 服务端 revision、禁用/撤销、改班、重命名；「+ 添加设备」→ 选班级 → 签发配对码（`XXXX-XXXX`，10 分钟）大字展示 + 复制；解绑/停用确认 |
| 配置下发 | P1 | 作用域切换：**学校**（owner/admin）/ 账号默认 / 班级 / 设备；表单 = `BoardSettingsForm`（从 board.vue 设置抽屉抽出，v-model 为 BoardConfig 子集）+ "本层已设键"徽标、"继承自…"提示、"清除本层"；**学校层额外有每个字段的 🔒 锁定开关**（锁定时把当前值写入学校层）；保存后显示 revision；有冲突 409 时提示刷新 |
| 素材库 | P1 | 壁纸上传（→ MinIO）/ 列表（缩略图、尺寸、大小、谁传的）/ 删除（被引用时提示）/ "设为班级背景"快捷 |
| 通知 | P2 | 通知编辑器（标题、正文、时长默认 10 s、紧急、置顶、通道选择：**不选 = 自动 board→CI→CW2**）；已发列表与投递状态（board/ci_grpc/cw2 各自状态）；取消/重发 |
| 扫码通知 | P2 | 每班开关、二级密码设置/重置、当前二维码入口说明（见 §9.7） |

1. 控制台新增「看板」页（侧栏入口，P1）：选择作用域 → 学校 / 账号默认 / 班级 / 设备。
2. 表单 = `BoardSettingsForm.vue`（从 `board.vue` 设置抽屉抽出）+ 作用域选择 + "恢复继承/清除本层"（删掉该层的某些键）+ 学校层的字段锁定开关 + 保存按钮。
3. 保存 → `PUT /v1/console/board/config` → 成功显示新 revision；桌面端 ≤10 s 后自动生效（P1）。
4. 控制台设备列表轮询（或 P2 推送）显示在线、最后同步、配置 revision 是否已应用。
5. 扫码通知的展示方式见 §9.7（推荐 B：默认关闭 + 二级页面 + 二级密码 + 短时动态二维码），需用户拍板后再实施。

---

## 8. 离线缓存方案

### 8.1 缓存位置与内容

根目录：`%LOCALAPPDATA%\MornheIsland Board\`（`app_data_dir` 实际位置以 Tauri 为准，P1 确认）

```
state\state.json          本地状态：schemaVersion、boardDeviceId、installationId、pairing 信息（无 token）、
                          lastSyncAt、appliedConfigRevision、knownClassId、knownScheduleVersion、knownExamsVersion、
                          seenNotices[]（P2 用：{notifyId, terminal:"displayed"|"expired", at}，有界 LRU 500）、pendingAcks[]、pendingCommandAcks[]
cache\config.json         信封 + BoardConfig(values)
cache\schedule.json       信封 + BoardData（= board.json 结构）
cache\exams.json          信封 + entries[]
cache\weather.json        信封 + 天气 payload + location
cache\assets\<sha256>.<ext>  壁纸图片（按内容哈希命名；写 tmp→rename）
local-settings.json       机器级本地设置（§4.5）
logs\                     滚动日志
maintenance.flag          看门狗读取的维护标志
```

**信封格式（所有 cache\*.json 统一）**：

```jsonc
{
  "schemaVersion": 1,            // 客户端缓存结构版本；不认识的更大版本 → 视为无缓存
  "kind": "schedule",            // config | schedule | exams | weather
  "fetchedAt": "2026-12-18T13:20:00.000Z",   // 本机收到并写入的时间（UTC）
  "serverUpdatedAt": "2026-12-17T09:00:00.000Z" | null,  // 服务端内容更新时间（若已知）
  "revision": 12 | null,          // config: 整数 revision；schedule/exams: 字符串 version
  "hash": "…" | null,
  "payload": { /* ... */ }
}
```

- `fetchedAt` 用于"离线 · 数据更新于 13:20"；`revision`/`serverUpdatedAt` 判断新旧。
- `serverTime` 与设备本地时间的偏差（`clockSkewMs`）在每次 sync 后记录；偏差 > 60 s 在状态点 tooltip/维护屏提示"系统时间与服务器相差较大"。

### 8.2 原子写与损坏恢复

写入流程：`write(tmp)` → `flush/sync_all` → `rename(tmp, target)`（Windows 用 `ReplaceFileW` 或先 rename 旧文件为 `.bak` 再 rename；顺序保证任一时刻 target 是完整旧版或完整新版）→ 关闭目录句柄（可省）。保留 `target.bak`（上一份有效）。启动读取：`target` → 解析/校验失败 → `target.bak` → 仍失败 → 当作无缓存（记录日志 `cache_corrupt`），重新 sync；**绝不把坏数据覆盖到坏数据上**。写入前先在内存校验（客户端校验器）；无效的新数据不写缓存。

缓存损坏测试（任务书）：手动截断/写乱 `schedule.json` → 启动仍能显示（用 `.bak`）或显示"正在同步"而不是崩溃/白屏。

### 8.3 启动与断网恢复

1. **启动**（< 1 s 显示）：读 `state`（有令牌？）→ 读缓存 → 渲染 `BoardView`（此时标记 `stale: true`，显示"上次同步 13:20"）→ 后台启动 sync（立即一次，不等 10 s）。
2. **sync 成功**：校验 → 需更新则原子写缓存 → 更新内存模型（响应式）→ `lastSyncAt = now`，`stale=false`，隐藏离线提示（若之前显示）。
3. **网络失败 / 超时**（连接 5 s 超时，总 10 s）：保持当前内容；退避：5 s → 10 s → 20 s → 40 s → 80 s → 160 s → 300 s（上限，带 ±20% 抖动）；每次失败可选择性更新状态点（连续失败 ≥2 次才显示"离线"）。恢复成功后退避清零。
4. **离线提示**：右下/左上角极小状态点（不抢眼）：在线（绿点，静止）/ 离线或陈旧（"离线 · 更新于 xx:xx"）。可用本地设置"隐藏状态点"（默认显示，10 秒后淡到很小）。**不得用 toast/弹窗打断展示**。
5. **重启后仍可用**：缓存目录持久；自启进入后先渲染缓存再 sync（与第 1 步同）。
6. **首次启动无缓存**：显示"正在同步看板…"；失败时显示"尚未绑定/网络不可用，请检查网络或重新绑定"。
7. **服务端返回 401 revoked**：清 token + 清 schedule/exams/config/weather 缓存（不含日志）→ `blocked` 屏；**403 disabled**：保留缓存但进入 `blocked` 屏（不展示内容）；网络恢复后重新 sync 可解除 disabled。
8. **数据被判定不合法**：不覆盖有效缓存，`lastError` 上报；UI 保持上一份有效数据并标记"数据异常，已保留上次内容"。

### 8.4 壁纸缓存（v2.0：对象存 MinIO，本地按 sha256 缓存）

- 配置 `bgType=image`：`bgValue` 为 http(s) URL 或 `/api/v1/board/assets/<id>`（同源相对路径；桌面端相对路径 → 拼 `apiBaseUrl` 的 origin + 路径，即 `https://mornheisland.heycrab.xyz/api/v1/board/assets/<id>`）。**v2.0**：控制台素材库上传的壁纸保存在 **MinIO（`https://coss.crabapi.cn`）**，对象 key `board/assets/<sha256>.<ext>`；`board_assets` 只存元数据。`GET /v1/board/assets/:id` 由服务端校验 id 后 **302 到 MinIO 预签名 URL**（或流式代理，二选一，P1 定；推荐 302，省服务器带宽），响应带 `ETag: "<sha256>"` 与 `Cache-Control: public, max-age=31536000, immutable`。MinIO 桶为私有，仅服务端 IAM 凭证可读写；不暴露 IAM 凭证给客户端。
- 桌面端下载（reqwest，超时 15 s，**≤8 MB**，校验 content-type 为 image/*、跟随 302）→ 按 `sha256(bytes)` 存 `cache/assets/<hash>.<ext>`，并在 `cache/assets/index.json` 记 `{assetId?: string, url, hash, size, fetchedAt}` → 前端用 Tauri `convertFileSrc` 或注册自定义协议 `boardasset://` 加载本地文件（离线可用）。下载失败保留旧图并重试（退避）。
- **缓存只服务"当前生效配置所引用的那个背景"**：`sync` 后若生效 `bgType/bgValue` 已变 → 新图下载成功并校验后原子切换；若新图下载失败 → **保留旧图仅作降级**（状态点提示"背景更新失败"），不把旧图当作新配置已应用；若 `bgValue` 指向的 `/api/v1/board/assets/<id>` 返回 404（被删除）→ 明确降级为默认渐变，删除对应缓存条目并清掉引用（网页看板同理：`onerror` 回退默认背景）。
- 清理：sync 后删除所有不在"当前配置引用 + 最近 3 张历史"内的 `cache/assets/*`（按 `index.json`）；不保留与当前配置无关的资产。
- **`data:` 的边界**：`BoardConfig.bgValue` 的服务端配置**只接受** `https?://…` 与 `/api/v1/board/assets/<id>`（`PUT` 收到 `data:` → 400）。网页看板现有的"本地上传→canvas 缩放→dataURL"是**网页本地设置**（存 localStorage 的 `media.backgroundImage`，§7.1 的"网页本地"层），不属于 BoardConfig、不下发桌面端，继续原样工作。桌面端没有本地壁纸设置（壁纸由服务端配置 + 资产决定）；旧网页用户切到桌面端后需要控制台重新上传壁纸（走资产）。网页看板渲染 `url(bgValue)`：同源 `/api/v1/board/assets/...` 或 `http(s)://` 外链都直接用。
- **MinIO 配置（待用户提供）**：`config.ts` 增加 `minio?: { endpoint: "https://coss.crabapi.cn", accessKey, secretKey, bucket, region?, publicBaseUrl? }`（亦支持 env `MINIO_ENDPOINT/MINIO_ACCESS_KEY/MINIO_SECRET_KEY/MINIO_BUCKET`），凭据放 gitignored 的 `config.ts`（与 `QWEATHER_KEY` 同法），**不进 git**。P1 开工时向用户索取 IAM 凭证；缺凭证时素材库接口返回明确错误（`503 object_storage_not_configured`），不影响其余 P1 功能。依赖：`@aws-sdk/client-s3`（S3 兼容，可连 MinIO）或 `minio`，P1 定一个（推荐 `@aws-sdk/client-s3` + `getSignedUrl` 只做 `GetObjectCommand` 预签名）。

---

## 9. Board 通知通道与路由（P2 设计，P1 预留字段）

### 9.1 通道技术比较

| 方案 | 评价 | 结论 |
|---|---|---|
| 复用 CI gRPC 流 | 只有 ClassIsland 客户端接入；通知命令结构/语义不同；内存流、无持久化、无回执 | ❌ 不能当 Board 协议 |
| WebSocket | 双向，但需另做升级/鉴权/心跳/重连，EdgeOne/OpenResty 需配置 upgrade，单进程内存连接表 | 不首选 |
| **SSE（Server-Sent Events）** | 纯 HTTP 单向 server→device，天然过反代（需关缓冲）；Rust `reqwest` 可带 `Authorization` 头读流；无新依赖/新端口。**只当"唤醒/加速"用，不做断线续传**（见下） | ✅ P2 采用；不可用时自动回退轮询 |
| 短轮询（P1 已建） | 10 s 延迟、恒定请求量；但最简单、最稳、穿透力最强 | ✅ P1 基线；P2 作为 SSE 的 fallback |
| MQTT / 独立长连服务 | 需新组件、新端口、新运维（学校网络常封） | ❌ 不在范围 |

**P2 SSE 设计（纯唤醒，不续传）**：`GET /v1/board/events`（设备令牌）。连接注册到进程内 `Map<boardDeviceId, res>`；每 15 s 发 `: ping` 注释心跳；事件仅带类型（`event: wake`，data 可空或 `{}`）。**不定义 cursor、不用 `Last-Event-ID`、不在连接时回放事件**——设备收到任何事件（或断线重连成功、心跳超时）都只做一件事：立即 `POST /v1/board/sync` + `POST /v1/board/acks` 拉全量权威状态（P1 已有的轮询路径原样保留，SSE 只是把"最多等 10 s"变成"立刻"）。这样漏事件、代理缓冲、断线重连、多标签页都不会丢通知；`ack` 仍以 DB 为准、按 `notifyId` 幂等。EdgeOne/OpenResty 需禁用响应缓冲（`X-Accel-Buffering: no`, `Cache-Control: no-cache`）——P2 第 0 天 spike 验证。
服务端还需一个轻量的"到点处理"循环（`setInterval` 每 2–5 s，或惰性触发）：处理 `expiresAt` 到期、`board_first` 回退等；单进程 + DB 状态即可，重启后扫描 DB 未终态记录继续（不依赖内存）。

### 9.2 数据模型（P2）

#### `board_notifications`（通知实体）

```jsonc
{
  "_id": ObjectId,
  "notifyId": "uuid",                 // 唯一，客户端去重键
  "title": "紧急通知" | null,
  "content": "markdown/纯文本，≤2000",
  "level": "normal" | "important" | "emergency",
  "topmost": false,                   // 置顶（全屏提示期间保持在其他内容之上）
  "durationSeconds": 10,              // 默认 10（用户已定的默认值）
  "presentation": { "sound": true, "speak": true },   // v2.0：提示音 / TTS 语音播报；缺省取 BoardConfig.presentation 的生效值
  "createdAt": Date,
  "expiresAt": Date,                  // 通知有效期；过期的通知不展示
  "route": { "strategy": "auto"|"board_first"|"parallel"|"specified"|"fallback",   // auto 缺省 = board_first（v2.0）
             "channels": ["board","ci_grpc","cw2"],  // specified/fallback 的显式列表或 fallback 顺序
             "targets": { "classIds": [ObjectId], "deviceIds": [String]? },
             "dedupeByMac": true,        // v2.0：同 MAC 同一物理机只命中一个通道
             "suppressed": [ { "channel": "ci_grpc", "targetId": "cuid", "reason": "same_machine_as_board" } ] },
  "dedupeKey": "…" | null,            // 可选：同一业务事件重复提交时合并
  "createdBy": ObjectId,
  "updatedAt": Date
}
```
索引：`{notifyId:1}` unique；`{createdAt:-1}`；`{expiresAt:1}`。`status` 汇总不落单字段或按投递聚合计算后写 `aggregateStatus`（P2 可存一份便于查询）。

#### `board_notification_deliveries`（每条"通知 × 通道 × 目标"的投递与状态机）

```jsonc
{
  "_id": ObjectId,
  "notificationId": ObjectId, "notifyId": "uuid",
  "channel": "board" | "ci_grpc" | "cw2",
  "targetId": "boardDeviceId" | "cuid" | "deviceId",   // 通道内的目标
  "macHash": "3f9c…" | null,          // v2.0：所属物理机分组键（MAC 的加盐哈希）；无 MAC 则 null
  "classId": ObjectId,
  "state": "queued" | "sent" | "received" | "displayed" | "expired" | "failed",
  "queuedAt": Date, "sentAt": Date | null, "receivedAt": Date | null, "displayedAt": Date | null,
  "expiredAt": Date | null, "failedAt": Date | null,
  "failReason": "transport_unavailable"|"device_offline"|"ack_timeout"|"device_revoked"|"invalid_payload"|null,
  "attempts": 0, "updatedAt": Date
}
```

唯一索引 `{notificationId: 1, channel: 1, targetId: 1}`。**状态语义**（严格按任务书）：

| 状态 | 含义 | 谁能置位 |
|---|---|---|
| `queued` | 路由层已为它建立投递，尚未交给通道 | 服务端 |
| `sent` | **已交给通道**：board = 写入 sync 响应/SSE；ci_grpc = `sendNotification()` 返回 true；cw2 = 已写入 `cc_commands` | 服务端；**不等于收到/展示** |
| `received` | 设备确认收到并接受（board：客户端校验通过、进入展示队列后 ack；cw2：ack accepted/running） | 设备回执 |
| `displayed` | 设备确认**实际已渲染到屏幕**（Vue 挂载/`nextTick` 后置位） | 设备回执（board）；cw2 的 `succeeded` 映射为 displayed（若插件语义为展示成功） |
| `expired` | 超过 `expiresAt` 仍未 displayed（含从未送达） | 服务端定时/惰性计算；设备 ack `expired` 也接受 |
| `failed` | 通道发送失败（写入失败/设备离线没有可用通道/回执报错） | 服务端 / 设备 ack `failed` + `errorCode/message` |

- 状态只前进不回退（`displayed` 后重复的 `received`/`displayed` 幂等忽略）；`expired` 不能再变 `displayed`（过期后设备若仍展示 → 以服务端为准标 `expired` 并记录冲突日志）。
- **到期宽限（`ackGraceSeconds`，默认 20 s）**：设备可能恰好在 `expiresAt` 前几秒开始展示、回执在途。因此：`queued` 行到 `expiresAt` 立即 `expired`；`sent`/`received` 行到 `expiresAt + ackGraceSeconds` 才由服务端标 `expired`。宽限期内到达的 `received`/`displayed` 回执**正常受理**（`displayed` 仍可置位，即使服务端此刻已过 `expiresAt` 但尚未扫到）；宽限期后才到的 `displayed` 不再改状态，只记 `lateDisplayedAt` 并写一条审计日志。`board_first` 的超时判定不受宽限影响（它只看 `displayed`/`received`，按自身 `dueAt` 走）。
- **回执时延**：Board `received` 在收到后立即、`displayed` 在浮层组件 `onMounted + nextTick` 后入本地 ack 队列。两条上报途径：① 随下一次 sync 的 `acks[]` 上送（10 s 轮询下最坏约 10–20 s 服务端才看到 `displayed`）；② 独立回执端点 `POST /v1/board/acks`（Bearer，体 `{protocolVersion, acks:[...]}`，见 §10.2）——设备处理完通知/展示完成后**立刻**调用，使 `board_first` 的"展示达标"判断不受轮询周期拖累（P1 起就提供，SSE 在 P2 复用同一端点）。
- **聚合状态**（列表展示用）：所有投递都 `expired` 或 `failed` → `expired`/`failed`；任一 `displayed` → `displayed`；任一 `received` → `received`；否则有 `sent` → `sent`；否则 `queued`。**不把 `sent` 展示成"已展示"**；CI gRPC 无回执的投递在 TTL 后标 `expired`（或 `sent`+"未确认"，需在 UI 注明）。
- 失败原因写 `failReason`；设备上报的 `errorCode/message` 截断保存（≤200 字符）。

### 9.3 路由层 `util/notify_router.ts`

```ts
dispatchNotification({ db, actor, input }): Promise<{ notificationId, strategy, deliveries: [...] }>
```

- **输入**：`{ content, title?, level?, topmost?, durationSeconds?(默认10), expiresInSeconds?(默认 600，最大 86400), targets: {classIds?:[], deviceIds?:[]}, strategy, channels? }`。
- **解析目标**：`classIds` 必须在 `accessibleClassIds(actor)` 内（否则 403/404）；默认目标 = 班级下所有在线 Board 设备 + 该班 CI 设备（cuids）+ 该班 CW2 设备。`deviceIds`（boardDeviceId）必须在可管理班级内。
- **v2.0 默认 = `auto`（＝`board_first`）：未选通道时，按「莫宁岛看板 → CI（gRPC）→ CW2」顺序通知**（用户原话）；下面按"物理机分组 + 组间顺序"描述。
- **MAC 分组（`dedupeByMac`，默认 true）**：
  - 每台 Board 设备在 pair/sync 的 `runtime.macs[]` 上报所有物理网卡 MAC；服务端规范化（去分隔符、大写、只留 12 位 hex，过滤虚拟/回环：`02:` 本地管理位、`00:00:00:00:00:00`）后存 `macHashes = sha256("mi-board-mac:" + mac)` 列表。
  - 同一班级的 CI 设备（`ci_clients`，实测 65 台里 62 台有 `mac`、54 个不同值、格式为 12 位大写 hex）在路由时临时算同一个哈希 → 与看板设备 MAC 相同的归入**同一个物理机分组**（并查集：共享任一 macHash 即同组）。
  - CW2 设备目前**没有 MAC**（`cc_devices` 无 mac 字段，CW2 源码不采集）→ 每台单独成组；待 CW2 集控客户端补报 MAC 后自动纳入（§13 R25）。
  - 没有 MAC 的目标各自成组。**分组只用于"同一台机器不重复通知"的去重，不作为权限/身份依据**（MAC 可伪造、可重复，最坏结果只是少发一个通道的通知）。
  - **组内规则**：同一物理机组只命中一个通道，优先级 **board > ci_grpc > cw2**（`parallel`/`specified` 也照此去重；若 `channels` 里没有高优先级通道则用组内可用的最高者）。被压掉的通道不建 delivery（记入 `route.suppressed` 供 UI 说明"该 CI 与看板是同一台机器，已按看板发送"）。
- **策略**：
  - `auto` / `board_first`（默认）：
    1. **第 1 跳 board**：若该班有 ≥1 台 `online`（最近一次 sync 在在线阈值内）且启用、未停用的 Board 设备 → 只给它们建 `board` 投递，并写 `fallbackAt = now + boardFirstTimeoutSeconds`。超时取值与轮询周期挂钩：默认 `max(8, ceil(2.5 × pollIntervalSeconds))`——10 s 轮询时 = **25 s**（覆盖 delivery 写入→下一次 sync 取走 ≤10 s、展示后 `POST /v1/board/acks` 即时回执的余量）；P2 SSE 下可降到 8 s。
       - 到期判定（sweeper 与 ack 处理共用同一函数）：若任一 `board` 投递已 `displayed` → **达标**，不再发 CI/CW2；否则若任一 `board` 投递为 `received`（设备已收到正在/即将展示）→ 不误判、不触发 fallback，等到 `expiresAt`；否则（仍为 `sent`/`queued`/`failed`，无收到回执）→ 进入第 2 跳。
       - 没有在线 Board 设备 → 不进第 1 跳，直接第 2 跳（不空等）。
    2. **第 2 跳 ci_grpc**：给该班 `online` 的 CI 设备（cuids）发 `sendNotification`，**排除** MAC 与"已经在看板拿到 `received`/`displayed` 的 Board 设备"相同的 CI 设备（同机已由看板收到，不再重复响）。`sendNotification` 返回 `true` 的投递标 `sent`（CI 没有展示回执）→ **停止**，不再发 CW2；全部失败或没有在线 CI → 第 3 跳。
    3. **第 3 跳 cw2**：给该班未吊销且在线（35 s 内）的 CW2 设备建 `show_notification` 命令投递；`sent` 后停止。若 CW2 设备将来带 MAC，同样排除已命中的同机设备。
    4. 三跳都没有目标 / 全部失败 → 通知聚合状态 `failed`，并列出原因（`no_online_target` / `transport_unavailable`）。
    5. 回执 `POST /v1/board/acks` 或 `sync.acks[]` 到达后**立即**重算一次判定，不等 sweeper 周期。
    - **"达标"的定义 = 至少一条 `displayed` 回执**（不是"写成功"）；`received` 只用于避免误回退。
  - `parallel`：所有指定通道（默认全部可用）同时建投递，不互相等待。适合"既要看板也要班级电脑都响"——**但仍做 MAC 组内去重**（同机的 CI 投递被压掉；确实要把同一台机器也发 CI，用 `dedupeByMac:false` 显式关闭）。
  - `specified`：只发 `channels` 里列出的通道（例如只发 `board`），不自动扩展；`dedupeByMac` 仍默认生效。
  - `fallback`：按 `channels` 数组顺序逐个尝试；前一个通道到达"已送达/已展示"（按通道能力：board 看 `received`；ci_grpc 看 `sent` 因为无回执；cw2 看 ack）→ 停止后续通道；失败/无目标/超时（每跳默认 5–8 s）→ 下一个。
- **实现载体**：`board_notification_deliveries` 是唯一状态源；`queued` 行带 `dueAt`；进程内 `setInterval(2000)` 的 sweeper（启动时扫描未终态的行）：
  - 到期：`queued` 行到 `expiresAt` 即标 `expired`；`sent`/`received` 行到 `expiresAt + ackGraceSeconds`（默认 20 s，见 §9.2）才标 `expired`；
  - `board_first` / `fallback` 的 `dueAt` 到 → 判断是否已满足停止条件；否则建下一跳投递；
  - `sent` 的 board 投递超过 TTL 无回执 → 保持 `sent`，到 `expiresAt` 变 `expired`。
  - 无内存队列 → 重启安全；多实例（当前单进程）也能工作（将来加分布式锁再说）。
- **通道适配器**（不改现有协议，只调用现有能力）：
  - `board`：写 delivery 行；设备在下一次 sync/SSE 里拿到 `notifications[]`（字段：`notifyId, title, content, level, topmost, durationSeconds, presentation, expiresAt, createdAt`）。
  - `ci_grpc`：先把每条 delivery 标 `sent`？——严格按"sent = 已交给通道"：调用 `sendNotification(cuid, {MessageContent, IsTopmost, IsEmergency, DurationSeconds...})` 返回 `true` → `sent`；`false` → `failed`（`transport_unavailable`）。**不伪造 received/displayed**；到 `expiresAt` 仍 `sent` → `expired`（UI 标"未确认"）。
  - `cw2`：插入 `cc_commands`（`type:"show_notification"`，payload 按 CW2 契约/现有命令格式；`deviceId` 指定目标请核对 `cc_commands` 现有字段与设备端期望的 payload 结构——P2 第 0 天读 `L:\_ref\cw2` 对应插件/契约确认字段），ack 映射。
- **不修改** `POST /v1/console/ci/grpc/notification`、`POST /v1/public/notify/:token`、CW2 `/commands` 等现有接口（向后兼容；它们继续按原样工作）。新路由层是新接口的唯一实现；未来可让旧入口内部调用路由层（P3 可选）。

### 9.4 新 API（P2，控制台 JWT）

| 方法与路径 | 说明 |
|---|---|
| `POST /v1/console/board/notifications` | body：`{title?, content, level?, topmost?, durationSeconds?, expiresInSeconds?, presentation?:{sound?,speak?}, targets:{classIds?, deviceIds?}, strategy?:"auto"\|"board_first"\|"parallel"\|"specified"\|"fallback", channels?:["board","ci_grpc","cw2"], dedupeByMac?:boolean}` → `{notificationId, notifyId, deliveries:[{channel,targetId,state}], suppressed:[…]}`。**`strategy` 缺省 `auto`＝`board_first`；`dedupeByMac` 缺省 `true`**；`channels` 不给时 `auto` 走 看板→CI→CW2 三跳（§9.3） |
| `GET /v1/console/board/notifications?classId=&limit=` | 最近通知列表 + 聚合状态 + 各通道计数 |
| `GET /v1/console/board/notifications/:notifyId` | 详情 + 每条 delivery 的状态/时间/失败原因；设备视图（哪个班哪些屏已展示） |
| `POST /v1/console/board/notifications/:notifyId/cancel` | 取消尚未终态的投递（→ `expired`），已展示的不受影响 |

设备侧：`POST /v1/board/sync` 的 `acks[]`（`{notifyId, state:"received"|"displayed"|"expired"|"failed", at?, errorCode?, message?}`，同一形状也用于下面的独立回执端点）与响应 `notifications[]`。**独立回执端点 `POST /v1/board/acks`**（Bearer 设备令牌，体 `{protocolVersion:1, acks:[...]}`，≤50 条/次，30 次/分/设备；幂等，只前进不回退）——收到通知/完成展示后由桌面端立即调用，使 `board_first` 的达标判断与 `displayed` 时间戳不依赖 10 s 轮询周期（P1 起提供，P2 SSE 复用）；`sync.acks[]` 保留为兜底重传（离线期间排队的回执在下次 sync 一并上报，两端按 `notifyId+state` 去重）。

### 9.5 桌面端通知展示规则（v2.0：全屏浮层 + 提示音 + TTS 语音播报）

- **幂等与回执（不变）**：收到 `notifications[]` → 按 `notifyId` 查本地 `seen`（终态 LRU 500，`state.json`）→ 已见则**原样重放它记下的终态**（`displayed` → 回 `displayed`；`expired` → 回 `expired`），**绝不复弹**，也**不把 `expired` 升成 `displayed`**；未见且 `now > expiresAt` → 回 `expired` 不展示；否则入展示队列。开始展示立即回 `received`，DOM 真正显示后回 `displayed` 并写入 `seen`。LRU 淘汰的旧 id 若被服务端重发，因已过 `expiresAt` 直接回 `expired`，不会再弹。重复投递幂等，不重弹。
- **全屏提示（v2.0 用户要求）**：通知到达时，在**看板之上全屏覆盖**（`position:fixed; inset:0; z-index` 最高层，覆盖整个 kiosk 主屏；不改变看板布局与组件状态，提示结束后看板原样回来）。全屏层：深色半透明遮罩 + 居中大卡片（标题可选、正文、级别徽标与时间）；`emergency` 用红/高对比主题，`important` 用琥珀色主题，`normal` 用中性主题；`topmost` 在提示期间始终保持最上层。**显示时长 `durationSeconds`（默认 10 s）**，到期淡出自动关；`expiresAt` 先到则先关。显示期间点击/按键不关闭（终端无交互）。
- **多条排队**：同一时刻只展示一条；按 `level` 紧急优先、`createdAt` 升序；过期的跳过并回 `expired`。全屏层不叠多张。
- **提示音**：`presentation.sound`（通知未指定 → 取生效 `BoardConfig.presentation.sound`，默认 `true`）；本机设置 `sound.enabled=false` 则静音；音量 = `presentation.volume`（默认 0.8）× 本机 `sound.volume`（默认 1.0，可 0–1，做本机再缩放）；音频文件打包在桌面端 `assets/sounds/notify.mp3`（`emergency` 用 `notify-emergency.mp3`）；每次通知播一次（与全屏层同时开始）；播放失败静默、不影响展示与回执。本机设置 `sound.enabled` 默认 `true`（有通知时响）。
- **TTS 语音播报**：`presentation.speak`（缺省取 `BoardConfig.presentation.speak`，默认 `true`）；文本 = `title + content`（去重、截断 ≤200 字）；用 WebView2 的 `window.speechSynthesis`（Windows 中文语音 `zh-CN`，优先选 `Microsoft Xiaoxiao/Yunxi` 一类本地中文 voice；`rate` 默认 1.0，可在本机设置 `tts.rate` 0.5–2、`tts.voice` 选择）；**在提示音之后播报**（提示音 ~0.6 s 起，`speechSynthesis.speak` 排队/延迟 300 ms）；一条通知只播一次；多条排队时依次播报（后一条等前一条 `onend` 或最多 12 s）；WebView2 无中文语音 → 跳过播报且不报错（记录一次日志）；`tts.enabled=false` 时跳过。设置窗口「声音与播报」有"试听提示音 / 试听播报"按钮。⚠ WebView2 的 `speechSynthesis` 在无用户手势时可能被自动播放策略拦住——若实测被拦，P2 在 Rust 侧用 Windows SAPI（`tts`/`windows` crate）播报或给 WebView2 传 `--autoplay-policy=no-user-gesture-required`（§13 R28）。
- 离线期间没收到（或缓存里有过期通知）：不展示；恢复后 sync 拿到时若已过期 → 直接 `expired`。
- **本机系统通知**（Windows toast）不做（课堂展示终端只在看板内展示）。

### 9.6 与现有通知的关系

| 现有入口 | P2 之后 |
|---|---|
| 控制台 `grpc/notification`（CI 批量） | 保留，不变（仍走 gRPC 直发）；看板路由层的 `ci_grpc` 适配器复用其发送函数 |
| 扫码通知 `/v1/public/notify/:token`（`/n?t=`） | 保留，不变（仍只发 CI） |
| **Board 扫码通知（新，§9.7）** | **P2 新增**：默认走 §9.3 路由（看板 → CI → CW2），方案 B（默认关闭 + 二级页面 + 二级密码 + 120 s 单次动态码），**待用户拍板** |
| CW2 `/commands` `show_notification` | 保留，不变；路由层 `cw2` 适配器复用其数据结构 |

### 9.7 扫码通知的露出方式（v2.0 新增，推荐方案 B，**待你拍板**）

目标：老师 / 电教委员不用登录控制台、不用装 App，扫屏幕上的码就能给本班看板发通知；同时避免把长效二维码钉在屏幕上被学生随手乱发或拍照外传。

**推荐 B：默认关闭 + 二级页面 + 二级密码 + 120 s 单次动态码。**（默认 **不开**；班级 owner 或受托 `notify.send` 在控制台 `/boards` →「扫码通知」里开启并设 6 位数字二级密码。）

1. **看板上**：开启后右上角只多一个**很小的入口**（锁形小图标，不显示二维码）；默认无通知时常驻显示，全屏提示期间隐藏。
2. **二级页面**：点入口 → 全屏遮罩的 PIN 页（不离开看板）：数字键盘/物理键盘输入 6 位密码；错误 5 次 → 锁 5 分钟（`lockedUntil`）；成功 → 设备向服务端 `POST /v1/board/notify-qr/session {pin}` → 返回 `{token, expiresAt, qrUrl}`（**120 s** 有效）。
3. **动态二维码页**：看板把 `qrUrl` 渲染成二维码 + 倒计时；到期自动关闭回看板（也可手动关闭/重新生成）。
4. **扫码页**（公开、免登录）：`{siteBaseUrl}/bn?t=<token>`（新页 `pages/bn.vue`；`siteBaseUrl` 写进设备配置或取 `apiBaseUrl` 的 origin）。展示班级名 + 表单：标题（可选）、内容、级别（普通/重要/紧急）、置顶（可选）、显示时长（默认 **10 s**，5–60 s）。页面顶部醒目红字：**「二维码请勿外传，否则可能干扰正常教学秩序」**。提交 → `POST /v1/public/board-notify/:token`；**token 一次性**：成功即作废；过期/已用 → 400/410 并提示重新扫码。
5. **服务端处理**：token 有效（`board_qr_tokens` 未用未过期）→ 创建 `board_notifications`：`targets.classIds=[该班]`、`strategy="board_first"`（`auto`）、`level ∈ {normal,important,emergency}`、`topmost` 可选、`durationSeconds` 缺省 10、`presentation` 缺省取看板配置、`createdBy:"qr"`、`createdVia:{ip: hash}` → 走 §9.3 路由（看板 → CI → CW2）；返回 `{ok:true, notifyId}`；写审计日志。
6. **安全**：token 128 bit 随机（`crypto.randomBytes(16).toString("base64url")`），只存 SHA-256；120 s 过期 + 一次性；PIN 6 位数字只存 salted hash（`sha256(salt+pin)`），每班失败计数 + 5 分钟锁；`session` 端点每设备限 5 次/分；`public/board-notify` 每 IP 限 10 次/分；免登录 token 只能给**本班**发一条看板通知（不能改配置、不能点命令）；默认关闭 → 没开 PIN 就没有入口。PIN 由班级 owner 掌握并告知电教委员/老师；防的是"随手乱发"，不是防本班同学恶意。
7. **集合（P2 新增）**：`board_qr_access`（每班一条：`{classId, enabled:false, pinHash, pinSalt, failedAttempts, lockedUntil, updatedBy, updatedAt}`，唯一索引 `classId`）；`board_qr_tokens`（`{tokenHash, classId, boardDeviceId, expiresAt, usedAt, notifyId?, createdAt}`，唯一索引 `tokenHash`，`expiresAt` TTL 索引保留 +1 h 清理）。
8. **端点（P2）**：
   - 控制台 JWT：`GET /v1/console/board/notify-qr?classId=`（是否开启、是否有 PIN、锁定状态；**不回传 PIN 或 hash**）、`PUT /v1/console/board/notify-qr`（`{classId, enabled, pin?}`；`pin` 仅设置/重置时传）、`POST /v1/console/board/notify-qr/reset`（关掉并作废所有未用 token）。
   - 设备端（Bearer board token）：`POST /v1/board/notify-qr/session`（`{pin}` → `{token, expiresAt, qrUrl}`；要求本班 `enabled=true`）。
   - 公开：`GET /v1/public/board-notify/:token`（校验 token → `{className, expiresAt}` 供扫码页展示；不泄露其他信息）、`POST /v1/public/board-notify/:token`（`{title?, content, level?, topmost?, durationSeconds?}` → `{notifyId}`）。
   - 白名单：`/^\/v1\/public\/board-notify\//`、`/^\/v1\/board\/notify-qr\//` 加入（或并进既有 public/board 正则）。
9. **工作量**：约 1–1.5 人日（P2）。备选：**A** 常驻大二维码（不推荐：教室内任何人可扫，拍照即永久泄漏）；**C** 不做扫码（P2 只保留控制台发通知）。

---

## 10. API 与协议汇总

### 10.1 约定

- **Base**：`apiBaseUrl`，**默认 `https://mornheisland.heycrab.xyz/api`**（⚠ 已实测：线上 `/api/v1/public/weather.json` → 200 JSON；`/v1/public/weather.json` → 返回 text/html 的 SPA 页面。仓库里前端所有请求都带 `/api` 前缀（`nuxt.config.ts:74-78` 开发代理 `rewrite: /^\/api/ → ""`；线上由反代剥掉 `/api`）。所以**必须带 `/api`**，路径拼成 `{apiBaseUrl}/v1/board/sync` 等；否则线上 404/HTML）。开发：`http://127.0.0.1:6003/api`（Nuxt dev 代理到后端）或 `http://127.0.0.1:7000`（后端直连，不带 `/api`）。`apiBaseUrl` 是本地设置，桌面端 dev 可改；控制台/后端写死的同源资产 URL 用 `/api/v1/board/assets/<id>`。
- **两组前缀**（以下均指**后端路由路径**，即剥掉 `/api` 之后）：
  - 设备端：`/v1/board/*`。`POST /v1/board/pair` 公开；其余 `Authorization: Bearer <deviceToken>`。需在 `middleware/router_whitelist.ts` 增加 `/^\/v1\/board\/.*/`（同时加 `/^\/api\/v1\/board\/.*/` 以容忍直接打 `/api` 前缀的请求），并在路由内用 `requireBoardDevice` 自行鉴权（同 `/v1/device/*` 的现有做法）。
  - 控制台端：`/v1/console/board/*`，走现有 JWT（express-jwt）；不加白名单（浏览器调用 `{apiBaseUrl}/v1/console/board/...` = `/api/v1/console/board/...`）。
- **响应**：控制台端点沿用 `{code:0, msg:"ok", data}` / `{code:<status>, msg}`；设备端点用真实 HTTP 状态 + `{code, msg, error?}`（`error` 为机器可读码，见 §6.3）。
- **版本协商**：设备端请求体带 `protocolVersion: 1`；响应带 `protocolVersion`、`minProtocolVersion`（可选）。服务端：`protocolVersion` 缺失按 1 处理；小于 `minProtocolVersion` → 426 `{error:"protocol_too_old"}`（桌面端提示升级）。服务端**忽略未知字段**，客户端忽略未知响应字段（向前兼容）。P1 只有 v1。
- **时间**：所有时间戳 ISO 8601 UTC 字符串；服务端每次 sync 返回 `serverTime`；有效期/过期判断以服务端时钟为准（客户端只做展示层兜底）。
- **限流**：见 §6.2/§6.3；设备 sync 每设备 10 s 一次，正常不会被限（单设备 ≤1 req/s 阈值）。

### 10.2 端点总表

**P1 — 设备端（新）**

| 端点 | 鉴权 | 用途 |
|---|---|---|
| `POST /v1/board/pair` | 配对码 | 首次绑定/重绑，返回设备令牌 + 首包 |
| `POST /v1/board/sync` | 设备令牌 | 心跳 + 配置/课表/考试增量 + 命令/通知下发 + acks 回执 |
| `POST /v1/board/acks` | 设备令牌 | 独立回执（`received`/`displayed`/`expired`/`failed`，≤50 条/次，幂等）——通知与命令回执的即时上报，`board_first` 达标判定依赖它 |
| `GET /v1/board/assets/:id` | 公开（仅含图片） | 壁纸读取：校验 id → **302 到 MinIO 预签名 URL**（或流式代理）；`ETag`=sha256，`Cache-Control: public, max-age=31536000, immutable`（§8.4） |

**P1 — 控制台端（新，JWT）**

| 端点 | 用途 |
|---|---|
| `POST /v1/console/board/pairing-codes` | 签发配对码 `{classId, note?, expiresInSeconds?}` → `{code, expiresAt}` |
| `GET /v1/console/board/devices?classId=` | 设备列表（在线、最后同步、版本、已应用配置 revision、屏幕信息、状态） |
| `POST /v1/console/board/devices/:boardDeviceId/disable` | `{disabled: bool}` 停用/启用 |
| `POST /v1/console/board/devices/:boardDeviceId/revoke` | 解绑（令牌立即失效） |
| `POST /v1/console/board/devices/:boardDeviceId/class` | `{classId}` 改班（清旧班缓存语义） |
| `POST /v1/console/board/devices/:boardDeviceId/rename` | `{name}` 改名（可选，P1 顺手） |
| `GET /v1/console/board/config?scope=&targetId=` | 读某层 + 生效值 + 继承链 |
| `PUT /v1/console/board/config` | `{scope, targetId, values, expectedRevision?}` 保存某层（返回新 revision） |
| `POST /v1/console/board/assets` | 上传壁纸（multipart，**≤8 MB**，jpg/png/webp，sha256 去重）→ 存 **MinIO** `board/assets/<sha256>.<ext>` + `board_assets` 元数据 → `{id, url, sha256, width?, height?, size}` |
| `GET /v1/console/board/assets?classId=` | 素材库列表（按账号/学校范围） |
| `DELETE /v1/console/board/assets/:id` | 删除（仅上传者/账号 owner；被引用时仍可删，配置里残留会 404 → 桌面降级到无图；对象与元数据一并删或留孤儿定期清） |
| `GET /v1/console/board/config?scope=school&targetId=` 等 | 学校层读写见 §7.1/§7.3（`scope ∈ school/account/class/device`；写 school 需学校 owner/admin） |

**P2 — 新增**

| 端点 | 用途 |
|---|---|
| `GET /v1/board/events` | SSE（设备令牌）；事件：`config` / `notification` / `command`；心跳 `: ping` |
| `POST /v1/console/board/pairing-codes/...`? | 不需要额外 |
| `POST /v1/console/board/notifications` 等 4 个 | 见 §9.4 |
| `POST /v1/console/board/devices/:id/rotate-token`（可选） | 仅换令牌不换设备（P2 可选） |
| `GET/PUT /v1/console/board/notify-qr`、`POST .../reset` | 扫码通知开关 / 二级密码设置 / 作废（§9.7，方案 B 待拍板） |
| `POST /v1/board/notify-qr/session` | 设备端：二级密码校验 → 120 s 单次动态码 `{token, expiresAt, qrUrl}`（§9.7） |
| `GET/POST /v1/public/board-notify/:token` | 公开扫码页：查班级名 / 提交通知（一次性 token，限流，§9.7） |

**P3 — 规划**

| 端点 | 用途 |
|---|---|
| `POST /v1/console/board/devices/:id/commands` | `{type:"refresh"\|"reload_config"\|"restart_app"\|"upload_logs", payload?}` → `board_commands`（cursor 模型同 CW2） |
| `POST /v1/board/logs` | 诊断上传（≤200 行脱敏日志 + 状态） |
| `GET /v1/board/updates/...` | 自动更新（通常走静态 GitHub Release + tauri updater） |

### 10.3 sync 协议（P1 核心，写清楚）

**请求** `POST /v1/board/sync`：

```jsonc
{
  "protocolVersion": 1,
  "known": { "classId": "6aa9324f03913728375ebddb", "configRevision": 11, "scheduleVersion": "ab12…", "examsVersion": "cd34…" },
  "appliedConfigRevision": 11,
  "runtime": { "appVersion": "0.1.0", "webviewVersion": "150.0.4078.99", "screen": { "width": 1920, "height": 1080, "scaleFactor": 1 }, "monitorName": "DISPLAY1", "macs": ["A4-B1-C2-D3-E4-F5", "001122334455"] },
  "acks": [ { "notifyId": "…", "state": "displayed", "at": "…" } ],
  "commandAcks": [ { "commandId": "…", "status": "succeeded" } ],
  "clientTime": "2026-12-18T13:20:00.000Z"
}
```

**响应**（设备端点**统一扁平信封**：顶层直接是 payload，**不套** `{code,msg,data}`；错误才是 `{code, msg, error?}` + 真实 HTTP 状态。控制台端点才用 `{code:0,msg:"ok",data}`。§6.3 / §7.3 / §9.4 / 本节均按此）：

```jsonc
{
  "protocolVersion": 1,
  "serverTime": "2026-12-18T13:20:00.000Z",
  "pollIntervalSeconds": 10,
  "device": { "boardDeviceId": "…", "name": "…", "classId": "…", "className": "…", "orgName": "…", "onlineSince": "…" },
  "config": { "revision": 12, "updatedAt": "…", "hash": "…", "values": { /* 完整 BoardConfig */ }, "lockedKeys": ["showWeather"], "sources": { "showWeather": "school", "bgType": "class", "layout": "account", "presentation.sound": "school" } },
  "schedule": { "version": "ab12…", "updatedAt": "…", "data": { /* 同 board.json：identity, className, orgName, weekCountDivTotal, days, warnings, updatedAt */ } },
  "exams": { "version": "cd34…", "updatedAt": "…", "entries": [] },
  "notifications": [],
  "commands": [],
  "acks": { "accepted": 2, "ignored": 0 },
  "commandAcks": { "accepted": 0, "ignored": 0 }
}
```

- 若 `known.configRevision === config.revision`：`config` 仍返回（体积小，且保证兜底）；`schedule`/`exams` 在 version 相同且 `known.classId === device.classId` 的时候**省略**（客户端保留缓存）。**`known.classId` 与当前 `device.classId` 不一致（改班）时强制全量返回 schedule/exams，且 `config` 按新班重新合并**（即使 revision 数字恰好相等也照发；客户端检测到 classId 变化立即清空旧班 known 与缓存再应用）。
- 若 `known` 缺失（首次/缓存损坏后）→ 全量返回。客户端上报的 `known` **只能取自通过校验的缓存/内存**（校验失败的缓存不算）。
- `schedule` 为空态：`"schedule": null, "scheduleError": "classplan_missing" | "timelayout_missing"`（字段始终存在其一；详见 §7.3）。**不因缺课表而整体 401/500**。
- `acks` / `commandAcks`：同一 sync 里重复/已有的回执幂等处理（状态只前进）；返回 `accepted/ignored` 计数便于调试；`POST /v1/board/acks` 响应同形 `{protocolVersion, serverTime, acks:{accepted,ignored}, commandAcks:{accepted,ignored}}`。
- **v2.0 新增字段**：`runtime.macs`（多网卡 MAC，≤8 个；服务端规范化→`macHashes`，变化时重算并写回 `board_devices`；同一设备只在**首次 pair 与 sync** 带，未变可省）；`config.lockedKeys`（被学校锁定的点路径，设备据此展示"由学校下发"）、`config.sources`（每键来源 `default|school|account|class|device`）；`notifications[].presentation`（`{sound, speak}`，缺省已按生效 BoardConfig 填好）。`schedule`/`exams` 形状不变。
- 失败：401/403/426/429/5xx → 客户端按 §8.3 处理；`429` 退避。

### 10.4 必须注意的后端副作用：`request_log` 与访问日志

- `server.ts` 的 request_log 中间件对**所有**请求 `request_log.insertOne(...)` 一条（含无鉴权的设备请求），并 `log(... 'access')` 一行。
- 若每台 Board 每 10 s 一次 sync：**1 台 = 8 640 条/天**、100 台 = 86.4 万条/天；再加上 5 min 一次的旧 board.json 都会显著膨胀 `request_log`。
- 方案（P1 必做，小改）：request_log 中间件与 access 日志对 `^/v1/board/(sync|acks|events)`（含 `/api` 前缀）**跳过**；`GET /v1/board/assets/:id`（壁纸、公开、可能被反复拉取）同样跳过（或不落 request_log，仅 access 采样）；`pair`、控制台端点照常记录。错误响应仍由业务日志记录（`log(..., 'warn', 'board')`）。不删除任何历史 `request_log` 数据，也不改其结构。
- 预估体量：sync 响应约 5–20 KB（课表大时 30 KB）→ 100 台 × 8 640 × 10 KB ≈ 8.6 GB/月下行；建议 P2 上 SSE 并在 P1 就支持 `known` 省略大字段（本设计已包含）；P1 轮询间隔可配（默认 10 s；可调到 20 s 省流量）。

### 10.5 兼容性（对现有系统）

| 变化 | 类型 | 兼容影响 | 回滚 |
|---|---|---|---|
| `router_whitelist.ts` 加 `/^\/v1\/board\/.*/`、`/^\/api\/v1\/board\/.*/` | 加一行 | 只影响新路径；不影响既有白名单 | 去掉该行即可（新路由失效） |
| `request_log` 中间件跳过 board sync | 条件判断 | 不影响现有接口日志 | 还原条件 |
| 新增 `router/board/*.ts`、`router/console/board/*.ts`、`util/board_*.ts`、`middleware/board_device.ts` | 新文件 | 无 | 删除/还原提交 |
| 新集合：`board_devices`、`board_pairing_codes`、`board_configs`、`board_config_state`、`board_assets`、`board_commands`（P3）；P2：`board_notifications`、`board_notification_deliveries` | 新增 | 零迁移；不改现有文档 | 保留集合无副作用；需要时手动 drop |
| `pages/board.vue` 改为使用 `board-core` | 重构（最需回归） | 网页看板外观/交互/本地设置键名不变 | revert 单次提交，恢复旧文件；`board-core/` 保留无影响 |
| `desktop/`、`board-core/` | 新增 | 不进 Nuxt 构建；`vue-tsc` 基线核对 | 删目录 |
| 新文件需**重启后端**（tsx watch 不加载新文件） | 运维提示 | 上线时按现有部署流程重启；`deploy.sh` rsync 后 `docker restart`（约 35–40 s 起服） | — |

---

## 11. 分阶段落地计划（v2.0：已并入用户 2026-12-18 第二轮答复）

### P1（MVP）——建议拆成 6 个可独立验收的小步

| 步 | 内容 | 交付/验收 | 预估 | 前置 |
|---|---|---|---|---|
| **P1.0 spike**（0.5 天） | `rustup update stable`；空 Tauri 2 工程 `cargo build` 出包；验证 keyring 读写、autostart、single-instance、fullscreen on monitor、**第二个 WebviewWindow 设置窗口** | 本机成功启动空白全屏窗 + 设置窗；构建时间/体积记录 | 0.5 d | — |
| **P1.1 后端身份与同步**（2–3 天） | `board_devices`（含 `macHashes`）、`board_pairing_codes`、`util/board_identity.ts`、`middleware/board_device.ts`、`router/board/{pair,sync,acks}.ts`、`router/console/board/pairing.ts`；`runtime.macs` 规范化；白名单；request_log 跳过；索引 | `node --test` 新测试：配对成功/过期/已用/并发/限流/401/403/解绑/停用/改班/sync 增量/macs 更新；本地 curl 全流程 | 2–3 d | — |
| **P1.2 后端五层配置 + MinIO 资产**（2–2.5 天） | `util/board_config.ts`（字段表/校验/五层合并/`lockedKeys`/`sources`）、`board_configs`（含 `scope:"school"`+`lockedKeys`）、`board_config_state`、`router/console/board/config.ts`（学校层需学校 owner/admin）、`util/board_assets.ts`（MinIO S3 客户端 + 预签名）、`router/console/board/assets.ts`、`GET /v1/board/assets/:id`；sync 返回生效 config | 单测：默认<学校<账号<班级<设备、`lockedKeys` 屏蔽低层、layout 子键合并、非法值 400、revision 递增（含学校层写入 bump 全校班级）、expectedRevision 409；资产上传/大小/类型/sha256 去重；MinIO 缺凭证 503 | 2–2.5 d | P1.1（+ MinIO IAM 凭证） |
| **P1.3 `board-core` 抽取 + 网页看板回归**（2 天） | 独立 `package.json` 的 `board-core/`：从 `board.vue` 抽 `schedule.ts` 纯函数 / `BoardView.vue` / `useBoardModel.ts` / `BoardSettingsForm.vue`；`pages/board.vue` 变薄壳；补 `tests/board-core.*.test.mjs` | 旧功能逐项手测清单 + 单测（周次/weekDiv/考试叠加/当前-下一节/进度/公告/拖拽布局保存/旧 localStorage 兼容）；`vue-tsc` 基线不增、`node --test` 全绿；网页看板截图对比 | 2 d | 可与 P1.1 并行 |
| **P1.4 桌面端（主屏 + 独立设置窗口）**（5–7 天） | 独立 `desktop/` 工程（Vite + Tauri v2）：配对屏、board 状态、sync 客户端与退避、本地缓存/信封/原子写/损坏恢复、壁纸缓存、**全屏 + 显示器选择**、**独立设置窗口**（本地显示/声音/同步状态/本地换课占位/日志与关于）、Credential Manager、watchdog/自启/单实例/托盘/热键、日志、离线状态点 | 对应 §12 的 P1 测试项全部通过；演示：绑定→看板→断网→恢复→改课表/学校下发→换班→解绑重绑→杀进程自动恢复→打开独立设置窗口 | 5–7 d | P1.0 / P1.3 |
| **P1.5 控制台「看板」单页 `/boards`**（1.5–2 天） | `pages/boards.vue`：总览 / 设备（配对码 + 列表 + 停用/解绑/改班）/ 配置下发（作用域：学校/账号/班级/设备 + 表单 + **学校层锁定开关**）/ 素材库；三语词条 | 控制台生成码→桌面端绑定→改配置（含学校层锁定）→桌面 10 s 生效；全部新 i18n 键 `i18n_verify` 通过（used 增长、missing=0） | 1.5–2 d | P1.1/1.2 |
| **P1 合计** | | | **约 13–17 人日**（单人；含联调/回归缓冲） | |

**P1 明确不做**：通知实体/路由/展示、全屏提示音/TTS、扫码通知、**本地换课覆盖层**、远程命令、日志上传、自动更新、多屏、网页看板视觉改版、旧数据迁移、CW2 客户端补报 MAC。

**关于"课表轻量编辑"（任务书 P1 能力项）——v2.0 按用户指示：不上服务器，本地覆盖层**：

- 调查结果（不变）：系统里**不存在**服务端"临时换课/停课/特殊课表"的资源模型；现有 CW2 命令 `apply_class_swap` / `restore_class_swap` 只影响 CW2 客户端那台电脑。**用户确认**：教室里的 ClassIsland / Class Widgets 2 自带临时换课功能 → 看板不必做服务端换课。
- **v2.0 方案（P2，桌面端本地覆盖层，约 1–1.5 人日）**：
  - 只影响**本机看板显示**：在"当日课表 + weekDiv 选周 + 考试覆盖（`exams.json`）"之后叠加 `applyLocalOverrides(base, overrides, today)`；**不上传、不写服务端、不广播、网页看板无感知**。
  - 覆盖类型（P2 最小集）：`cancel`（本节停课/隐藏）、`replace`（本节替换为某名称/科目）、`swap`（互换两节）。可选：`note`。
  - 存储：`{appDataDir}/overrides.json`（`{date:"YYYY-MM-DD", classId, period, type, payload}` 数组）；按日期自动清理过期项（启动/跨日）；重启保留。
  - UI：独立设置窗口 →「本地换课覆盖」标签（添加/删除/清空，限当日/次日）；看板在覆盖生效时角落显示小标记；不改变布局。
  - 与 CI / CW2 的临时换课互不影响；既有 `apply_class_swap` CW2 命令保持原样。

### P2（实时 + 通知 + 扫码 + 本地换课）

| 内容 | 说明 |
|---|---|
| **P2.1 SSE 实时通道** | `GET /v1/board/events`（纯唤醒，不带 cursor/不续传，见 §9.1）；进程内连接表；事件到达即 sync；EdgeOne 缓冲 spike；桌面端 Rust SSE 客户端 + 自动回退轮询 |
| **P2.2 通知数据模型 + 路由层** | `board_notifications`、`board_notification_deliveries`、`util/notify_router.ts`、sweeper；**默认 `auto`/`board_first`：看板 → CI（gRPC）→ CW2**；`parallel`/`specified`/`fallback`；**MAC 物理机分组去重**（`dedupeByMac` 默认 true）；通道适配器 `board`/`ci_grpc`/`cw2`；状态机与失败原因 |
| **P2.3 桌面端通知展示** | **全屏浮层**（默认 10 s、紧急优先排队）+ **提示音** + **TTS 语音播报**（`presentation.sound/speak` 或看板 `presentation`、本机设置可关/调音量与语速）+ `acks[]`（+ 独立回执端点）+ `seen` 终态 LRU 500（重放终态）+ 过期不弹 + 重复不弹 |
| **P2.4 控制台（`/boards` →「通知」标签）** | 「发送看板通知」对话框（标题/内容/级别/置顶/时长/**提示音·播报开关**/策略/**不选通道=自动（看板→CI→CW2）**/指定通道/并行/回退）；通知记录/明细（每条投递状态、失败原因、已展示设备数、`route.suppressed` 说明同机已按看板发送） |
| **P2.5 扫码通知（方案 B，待拍板）** | 默认关闭 + 看板右上角小入口 → 二级页面输 6 位二级密码 → 120 s 单次动态二维码 → 公开扫码页发通知（紧急+置顶、默认 10 s、带"勿外传"警告、限流）；详见 §9.7 |
| **P2.6 本地换课覆盖层** | 桌面端 `overrides.json` + 设置窗口标签 + `applyLocalOverrides` 纯函数 + 单测（见上） |
| **P2.7 验收** | §12 通知相关测试（重复、过期、离线回退、CI/CW2 对照、全屏、提示音、TTS、MAC 去重、扫码 token 一次性）、本地覆盖测试 |
| 预估 | 约 11–16 人日 |

### P3（运维增强）

| 内容 |
|---|
| 远程命令：刷新页面 / 重载配置 / 重启应用 / 上传日志（`board_commands` + cursor + ack 模型） |
| 诊断包上传与查看；自动更新（签名 manifest、灰度、强制最低版本）；多屏管理（一机多屏不同内容）；看板模板系统；设备级覆盖 UI 完善；可选设备密钥（TPM）增强；学校层多级/审计（可选） |

---

## 12. 测试与验收计划（对应任务书 12 项）

> 自动化优先做纯逻辑与 API 层（`node --test`，沿用仓库现有 vm 方式）；桌面端系统行为用脚本 + 手测清单。**不以"构建成功"当验收**。

| # | 任务书测试项 | 阶段 | 验收方式（可执行） |
|---|---|---|---|
| 1 | 正常启动与异常恢复 | P1 | 启动→看板；`Stop-Process -Force` 杀主进程 → watchdog ≤2 s 内拉起（日志可证）；维护屏"退出到桌面"→ 不被拉起；重启系统 → 自启恢复正常 |
| 2 | 首次绑定与重绑 | P1 | 控制台发码 → 桌面输入 → 绑定成功、令牌只写凭据管理器；同一码二次用 → 拒绝；有效期过期 → 拒绝；解绑后旧令牌 sync → 401 + 本地缓存清除 + blocked 屏；重新发码重绑成功 |
| 3 | 班级切换 | P1 | 控制台把设备改到另一班 → 下次 sync 返回新 `classId/className` 与新课表；桌面旧班课表缓存被替换（检查缓存文件内容）；配置按新班重新合并（class 层不串） |
| 4 | 断网恢复 | P1 | 断网（禁用网卡/防火墙）→ 展示不变、离线提示出现、退避日志 5/10/20…；恢复 → 立即成功后隐藏提示、revision 更新；重启（仍断网）→ 缓存可展示 |
| 5 | 缓存损坏 | P1 | 截断 `schedule.json` → 启动读取 `.bak` 成功；同时损坏 target+bak → 显示"正在同步"，无崩溃，sync 后恢复；写入新数据前校验失败 → 旧缓存保持 |
| 6 | 课表更新 | P1 | 现有课表编辑器改一节 → `board.json` 内容变化 → 桌面 ≤10 s（P2 SSE 即时）显示新节次；`scheduleVersion` 变化；无课表班级显示空态不崩 |
| 7 | 通知重复投递 | P2 | 同一 `notifyId` 连续下发两次（含重连/重启后）→ 桌面只展示一次；第二条 ack 幂等（终态原样重放）；`GET notification` 中同一 delivery 只有一条记录（`received→displayed` 就地更新），聚合状态为 `displayed` |
| 8 | 通知过期 | P2 | `expiresAt` 已过才 sync → 桌面不展示；回执 `expired`；delivery 终态 `expired`；宽限期（20 s）后再 ack `displayed` 被拒并记 `lateDisplayedAt`/冲突日志；已见 `expired` 的再次下发保持 `expired` 不复弹 |
| 9 | 终端离线 | P1/P2 | 停掉桌面端 → 35 s 后控制台显示离线；`board_first` 无在线 Board 设备 → 立即回退 CI/CW2；设备恢复上线 → sync 恢复在线；离线期间发出的短 TTL 通知不去"补弹"（已过期） |
| 10 | 权限不足 | P1 | 账号 B 给账号 A 的班级发配对码 → 404；B 列 A 的设备 → 空/404；B 改 A 的配置 → 404；**仅有 `view` 的受托人：可读、但改配置/发配对码/发通知 → 403 `forbidden_cap`；有 `resource.edit` 的受托人可改配置但不可解绑/发码 → 403**；伪造/过期/已解绑令牌 → 401；停用 → 403；`classId` 伪造 → 被忽略 |
| 11 | 多设备并发 | P1 | 同班 3 台设备同时绑定与 sync；改一次班级配置 → 3 台全部 ≤10 s 生效；只给设备 2 加设备层覆盖 → 只有设备 2 变化；两个写请求带同一 `expectedRevision` 并发 → 恰好一个成功、另一个 409 `currentRevision` 正确（CAS，非先读后写）；解绑设备 1 不影响 2/3 |
| 12 | 旧版本客户端兼容 | P1 起 | `protocolVersion` 缺省=1 正常服务；未知字段被忽略；`minProtocolVersion` 触发 426 且桌面提示升级；`schemaVersion` 更大 → 当无缓存重拉；旧版桌面连新服务端（仅增字段）不崩 |
| 13 | **五层合并 + 学校锁定（v2.0）** | P1 | 学校层 `showWeather=false` + 锁 `showWeather` → 账号/班级/设备层设 `true` 都不生效（`config.sources.showWeather="school"`）；解锁后低层值生效；学校层无值时锁定写入"当前生效值"且冻结；非该校 owner/admin 写 school 层 → 403；无 schoolId 的班跳过学校层；学校 upgrade/班级并入学校后该校班级 `configRevision` +1；`lockedKeys` 下发正确 |
| 14 | **MAC 同机去重 + 默认顺序（v2.0）** | P2 | 构造同班"看板设备 MAC X + CI 客户端 mac X"：默认 `auto` → 只发看板，CI 被 `suppressed`；看板 25 s 无回执 → 回退 CI（此时 CI 不再被 MAC 排除）；看板 `received` → 不回退；看板 `displayed` → 重启/重发也不发 CI；`parallel` + `dedupeByMac:false` → 两者都发；无 MAC 的目标各自成组；看板设备更换网卡 MAC 后 `macHashes` 更新 |
| 15 | **全屏提示 + 提示音 + TTS（v2.0）** | P2 | 发 `normal`/`emergency` 通知 → 看板被全屏覆盖层盖住（布局不丢），10 s 自动关；`presentation.sound=false` 或本机静音 → 不响；`speak=true` → 播报"标题+内容"，`speak=false` → 不播；本机 `tts.enabled=false` 覆盖服务端；本机 `sound.volume` 生效；提示结束后看板原样；两条同时到 → 紧急优先、不叠层 |
| 16 | **扫码通知（方案 B，v2.0）** | P2 | 默认关闭 → 看板无入口；开启并设 PIN → 小图标出现；点开 → 输错 5 次锁 5 分钟；输对 → 120 s 二维码；过期二维码提交 → 410；同一二维码提交两次 → 第二次拒绝；提交成功 → 看板全屏提示（紧急/置顶/默认 10 s 生效）；扫码页显示"勿外传"警告；未开启/无 token → 404 |
| 17 | **本地换课覆盖（v2.0）** | P2 | 设置窗口添加"今日第 3 节停课"→ 看板当节消失、其余不变；`replace`/`swap` 生效；覆盖只在本机，网页看板与另一台看板不受影响；重启后保留；跨日自动清理；`cancel` 后当前/下一节计算正确 |
| 18 | **MinIO 资产（v2.0）** | P1 | 上传 png ≤8 MB → 返回 id/url；`GET /v1/board/assets/:id` → 302 到 MinIO（或代理），`ETag`=sha256；同图二次上传去重；>8 MB / 非图片 → 400；无凭证/对象存储不可用 → 503 `object_storage_not_configured`（不影响其它功能）；删除后旧配置引用 → 桌面保留本地缓存并降级 |
| 19 | **独立设置窗口（v2.0）** | P1 | 托盘/热键打开 → 出现独立普通窗口（非全屏），主屏看板仍在；在设置窗口改本地设置 → 主屏即时生效；关闭设置窗不影响主屏；重开主屏/重绑流程正常 |
| 20 | **学校管理员写学校层** | P1 | 学校 owner/admin 可读写/锁定学校层；该校普通 member → 403；非该校账号 → 403/404；学校层修改后该校全部班级 `configRevision` 均 +1 |

**额外必测**：`request_log` 无 board sync 行（查 DB 计数 1 分钟）；`/v1/ci/*/board.json`、`/v1/public/weather.json`、CI/CW2 旧接口回归不变；`node --test` 全绿；`i18n_verify` missing=0；MinIO 凭证不入库不入 git。

---

## 13. 风险清单

| # | 风险 | 影响 | 概率 | 缓解 / 验证 |
|---|---|---|---|---|
| R1 | 从 `board.vue` 抽取内核改变网页看板行为（周次/双周/考试叠加/布局/样式） | 高（线上功能回归） | 中 | 纯函数"以现状为真值"逐条移植并写单测；先抽后改、单独提交；上线前 `yarn run generate` 后人工逐项对比（用户授权时才打包）；`vue-tsc`、现有 6 个前端测试全跑 |
| R2 | Tauri 2.13.1 要求 Rust 1.92，本机 1.79 | 中（无法开工） | 高（已知） | P1.0 先 `rustup update stable`（需联网，用户已获知）；`Cargo.lock` 锁定；若公司网络问题可钉旧版 Tauri 2.x（MSRV 1.77.2）；在 CI/dev 文档写明 |
| R3 | 教室 Win10 未装 WebView2 | 中（装不上/白屏） | 中 | 安装包内置 WebView2 bootstrapper（或检测后引导安装）；文档列出最低系统（Win10 1809+ / Win11） |
| R4 | WebView2 自动更新导致渲染差异 | 中（显示变化） | 低-中 | 固定字体/相对布局/不依赖新版 CSS 特性（`color-mix` 需确认 WebView2 150 支持）；多 DPI 测试；快速回滚旧版安装包 |
| R5 | `request_log` 被轮询打爆 | 高（DB 膨胀、变慢） | 高（若不做） | §10.4：sync 不进 request_log；上线后看集合大小；先不删旧数据 |
| R6 | 轮询 10 s 延迟不满足"实时" | 中 | 中 | P1 接受（通知/配置最坏 10 s）；P2 SSE 提速，轮询兜底 |
| R7 | 进程内定时/sweeper 在重启时丢失 | 中（fallback/过期延迟） | 中 | 状态全在 DB + `dueAt`；启动扫描；回执/投递幂等；单进程当前足够 |
| R8 | 设备令牌泄漏（本机同用户可取） | 中 | 低-中 | 不落盘明文（Credential Manager）、不进日志、哈希存储、即时解绑轮换；HTTPS only；P3 可选设备密钥 |
| R9 | 通知"发送成功"被误报为"已展示" | 中（信任） | 中 | 状态机严格分离；`sent` 与 `displayed` 分开显示；CI gRPC 标"未确认"；没有回执绝不显示"已展示" |
| R10 | 配置写错/脏值导致看板异常 | 中 | 中 | 服务端字段表校验（类型/范围/枚举/长度）+ 未知键 400；客户端二次校验；失败保留旧值；expectedRevision 防覆盖 |
| R11 | 班级 `identity` 重名问题（历史遗留） | 低（Board 用 ObjectId 绑定） | — | 设备只认服务端保存的 classId；不靠 identity 解析；沿用 `findClass` 的 fail-closed 语义 |
| R12 | 无课表/时间表/资源缺失（CSES 导入等历史数据问题） | 中（空态） | 中 | sync 不 500，返回 `schedule:null + scheduleError`；桌面显示与网页一致的提示；不阻碍绑定 |
| R13 | 壁纸/素材存 MinIO 的可用性与配置（v2.0） | 中（背景图加载失败） | 中 | 私有桶 + 服务端 302 预签名（或代理）；≤8 MB、jpg/png/webp、sha256 去重、删除接口；MinIO 故障/无凭证 → `503 object_storage_not_configured`，桌面保留本地缓存、网页看板退化为无图；IAM 凭证只进 gitignored `config.ts`/env，待用户提供；MinIO 是单点（对象存储挂了只影响新图） |
| R14 | 单进程 + 无 Redis：SSE 连接表仅本进程 | 低（当前部署就是单进程） | 低 | SSE 只做唤醒、不带 cursor 不续传，事件丢了靠下一次 sync/轮询兜底（最坏 10 s）；未来多实例也无需广播正确性 |
| R15 | EdgeOne/OpenResty 缓冲 SSE / 超时截断 | 中 | 中 | P2.1 spike 实测；禁用缓冲头；SSE 仅加速，失效自动回退轮询 |
| R16 | 安装包未签名触发 SmartScreen / 杀软 | 低-中（安装体验） | 中 | P1 先手动出包并说明；P3 评估代码签名证书；安装说明配图 |
| R17 | 学生/他人篡改本机配置或看板内容 | 低 | 低 | 展示内容来自服务端；本地改的只有本机设置与本地换课覆盖（只影响本机显示）；缓存被改只影响本机显示；独立设置窗口是本地无鉴权入口（仅本机可开；任务书未要求鉴权）；扫码通知入口由二级密码保护（§9.7） |
| R18 | 时区/时钟错误（教室电脑时间不准） | 中（周次/节次判断错） | 中 | `currentWeek` 基于本地日期（与网页一致）；`serverTime` 偏差 >60 s 提示；`expiresAt` 以服务端时间算 |
| R19 | 磁盘满/日志涨 | 低 | 低 | 日志滚动上限、缓存上限（壁纸 3 张）、写失败保留旧数据并记日志 |
| R20 | 与现有 CI/CW2 通知/集控相互影响 | 高（若改错） | 低 | 不动旧协议/旧路由；只加新集合/新路由；`notify_router` 只调用现有函数；回归测 CI/CW2 相关接口与测试 |
| R21 | 仓库增加 `desktop/` 影响 Nuxt `vue-tsc` 基线 | 低 | 中 | `.nuxtignore` 或 tsconfig 排除 `desktop/dist`、`node_modules`；每次核对 1475 基线 |
| R22 | 桌面端功能蔓延（P1 变 P3） | 中（延期） | 中 | 严守 §11 的 P1 不做清单；通知/命令/更新全部后置 |
| R23 | **既有缺口**：CW2 集控路由对受托人只查 `grantedClassIdsAny`（任一 cap，含仅 `view` 的只读受托人即可改策略/发命令/解绑设备），与 `ci_grant` 的 6 个能力位设计不符；`router/console/ci/grpc.ts` 才按 cap 校验 | 高（委托越权） | 已存在，非本功能引入 | **Board 不复制该写法**（§6.5 按 cap 分级）；CW2 现有路由是否顺带补 cap 检查需另行确认（涉及既有行为，P0 不改代码）。上线前建议单独评估 |
| R24 | 旧课表/资源缺失导致课表为空的班级（历史数据问题）在桌面端反复显示"数据异常" | 低（空态） | 中 | 沿用 `scheduleError` 分类与网页一致的提示；不覆盖有效缓存；不阻断其他内容（公告/天气/时间）展示 |
| R25 | **CW2 设备没有 MAC（v2.0 实测：`cc_devices` 无 mac，CW2 源码不采集）**，无法与看板/CI 做"同机只命中一个通道" | 低-中（可能同一教室被看板与 CW2 各提示一次） | 高（现状） | Board 侧先按"无 MAC 的独立设备"成组（各自去重）；需要 CW2 集控客户端补报 `runtime.macs`（改的是 CW2 仓库/客户端，非本 P0 范围）；补报前控制台提示"CW2 设备未上报 MAC，未参与同机去重" |
| R26 | **学校层配置的一致性（v2.0）**：学校 upgrade、`ci_classes.schoolId` 变更、学校成员角色变化/解绑后，若未 bump 该校班级 revision，设备可能延迟拿到新合并结果 | 中 | 中 | 所有学校层写操作 + 学校 upgrade + 班级并入/迁出 + 成员角色变化统一调用 `bumpClassRevisions(schoolClassIds)`；`board_configs` 调整 `scope→targetId` 唯一索引需迁移处理（旧数据无 scope）；`config` 每次 sync 都返回（即使 revision 相等），兜底 |
| R27 | **扫码通知二级密码 / token 滥用（v2.0 方案 B）** | 中（乱发通知） | 中 | 默认关闭；6 位 PIN 服务端加盐哈希 + 连续错 5 次锁 5 分钟 + 限流；动态 token 128 bit、120 s、一次性；`public/board-notify` 每 IP 限流；二级页面与扫码页都写"勿外传"；仅能发本班看板通知；可随时重置/关闭并作废 token |
| R28 | **TTS 播报在 WebView2 被自动播放策略拦截 / 无中文语音** | 中（播报不响） | 中 | P2 在真实教室 Win10/11 上先测 `speechSynthesis`；被拦则改 Rust 侧 Windows SAPI（`tts` crate）或给 WebView2 传 `--autoplay-policy=no-user-gesture-required`；无中文语音/`speak` 失败 → 静默跳过只记日志，不影响全屏提示与回执 |
| R29 | **MinIO 凭证 / 桶策略 / CORS（v2.0）**：IAM 凭证待用户提供；桶需私有且允许服务端签 URL；网页看板直接显示 `https://coss.crabapi.cn/...` 若用预签名 URL 会有过期问题 | 中（素材库不可用或网页看板背景失效） | 中 | 网页看板统一通过同源 `GET /v1/board/assets/:id`（302 预签名，每次请求新签）；桌面端同；桶保持私有；credential 走 env/config；P1 开工前向用户要凭证并确认桶名/region；缺凭证时明确 503 不阻塞其它 |
| R30 | **本地换课覆盖与 CI/CW2 各自为政（v2.0）**：同一教室的 CI/CW2 临时换课与看板本地覆盖可能不一致 | 低（显示差异） | 中 | 用户已明确接受"看板本地覆盖层了事"；覆盖仅本机、看板角落提示"今日有本地调整"；设置窗口可一键清空；文档/帮助写明"本地覆盖只影响本机看板，不改课表" |

---

## 14. 回滚方案

| 阶段 | 回滚动作 | 数据影响 |
|---|---|---|
| P1 后端（新路由/集合/白名单/request_log 跳过） | `git revert` 对应提交；如已部署则还原并重启后端（约 40 s 起服）。新集合无需删除（不被读取即无害） | 现有集合零改动；新集合可留可 drop |
| P1 `board-core` 抽取 | `git revert` 该提交恢复旧 `board.vue`；`board-core/` 不被引用即可删除 | 无 |
| P1 桌面端 | 卸载桌面程序；服务端删除 `board_devices` 记录即可（或不删——只是不再有设备 sync） | 新集合内 |
| P2 通知路由 | 新接口是新代码路径，旧通知入口未改；revert 新提交即可回到"仅旧通道" | 新集合 |
| P1 MinIO 资产（v2.0） | 停用 `POST /v1/console/board/assets` 与 `GET /v1/board/assets/:id` 新路由即可回到"无素材库"；已存对象留 MinIO、`board_assets` 可留；已配置 `bgValue=/api/v1/board/assets/...` 的配置需改回外链 URL，否则桌面保留本地缓存、网页无图 | MinIO 对象 + 新集合 |
| P1 学校层（v2.0） | 停用 school scope 写入（或 revert 合并逻辑改动）；已写入的 `board_configs` 中 `scope:"school"` 文档保留但不再参与合并 → 回到旧三层行为 | 新 `board_configs` 子集 |
| P1 独立设置窗口（v2.0） | 前端回退到单窗口构建（`settings` 窗口不创建） | 无 |
| P2 扫码通知（v2.0） | 关闭每班开关（`board_qr_access.enabled=false`）+ 作废 token；或 revert 新端点/页面 | 新集合 `board_qr_access`/`board_qr_tokens` |
| P2 全屏提示/提示音/TTS（v2.0） | 客户端回退到旧版（仅浮层/静音）；服务端 `presentation` 字段是新增可选字段，旧客户端忽略；本机设置可关 | 无 |
| P2 本地换课覆盖（v2.0） | 设置窗口一键清空 `overrides.json`；或回退客户端版本 | 仅本机文件 |
| 紧急回滚（线上看板异常） | 优先回滚 `board.vue` 那次提交并重新发布前端静态资源；后端新端点不影响旧看板 | — |

---

## 15. 待办与 P1 开工前置清单

- [x] 用户已答复 Q1–Q5（2026-12-18，§0.1）：代码进主仓库+独立 `package.json`；上传到 MinIO（`https://coss.crabapi.cn`，IAM 凭证后补）；通知按 P2 但默认 **看板→CI/CW2** + MAC 同机去重 + 全屏+提示音+播报；控制台单独一页 `/boards`；学校可下发 + 锁定字段；桌面端独立设置窗口；换课做本地覆盖层不上服务器
- [ ] **待用户拍板**：扫码通知露出方式（§0.2 第 6 条 / §9.7）——推荐 B（默认关闭+二级页面+二级密码+120 s 单次动态码）；A 常驻二维码 / C 不做
- [ ] **待用户提供**：MinIO IAM 凭证（accessKey/secretKey/bucket/region；endpoint 已知 `https://coss.crabapi.cn`）
- [ ] **待确认**：CW2 集控客户端是否补报 MAC（R25）；若补报，Board 侧 `dedupeByMac` 自动纳入
- [ ] P1.0：`rustup update stable`（本机 + 构建机）；空 Tauri 工程出包试跑；记录构建耗时/包体
- [x] 读 `router/ci/board.ts` 的 409 具体判定（`!classplan || !timelayout` → 409），`scheduleError` 枚举已定为 `classplan_missing` / `timelayout_missing`（§7.3）
- [ ] 读 `ci_exams`、`ci_resource` 的实际 `updatedAt` 字段，落实 `serverUpdatedAt`
- [ ] P2 才做但先记录下来：CW2 `show_notification` 的 payload 契约（从 `L:\_ref\cw2` 对应插件/`cw2cc` 的 schema 确认）
- [x] 用户已确认：P1 就做控制台「看板」单页（Q4）与壁纸 MinIO 资产（Q2）
- [x] 用户已确认：课表临时调整按本地覆盖层（P2，不上服务器）；P1 只读展示课表/版本
- [ ] 学校升级/成员变更/班级 schoolId 变更统一 `bumpClassRevisions`（R26）
- [ ] P1 开工前：`board_configs` 旧数据无 `scope` 字段的兼容（视为 `class` scope）或一次性回填；新增索引
- [ ] P2 开工前：确认真实教室 WebView2 上 `speechSynthesis` 可用性（R28）
- [ ] 所有新文件加注释（按仓库 `//（yyyy-mm-dd hh:mm）` 约定）；新 i18n 键进三语文件
- [ ] 不自行 commit / deploy / `generate`；commit 用 `-S` 签名

---

## 附录 A：本报告引用的关键代码位置

| 事实 | 位置 |
|---|---|
| 看板设置键/默认值/存取 | `pages/board.vue:475,484,524,538` |
| 周次/今日节次/考试叠加/当前-下一节/进度 | `pages/board.vue:568,589,655,683,694,700,708,718` |
| 公告 markdown 渲染 | `pages/board.vue:745`；`composables/useMarkdownLite.ts` |
| 壁纸压缩 | `pages/board.vue:1008` |
| 数据加载与定时刷新 | `pages/board.vue:634,835,850,905,1073` |
| 编辑模式/拖拽/控制台入口 | `pages/board.vue:1115,757-777,812,897` |
| board.json | `router/ci/board.ts`（`updatedAt: new Date().toISOString()`） |
| exams.json | `router/ci/exams.ts` |
| 天气代理与白名单 | `router/public/weather.ts`；`qweather_locations` |
| 路由白名单 | `middleware/router_whitelist.ts` |
| 路由动态加载/中间件顺序 | `server.ts:45-79,95-136` |
| request_log 中间件 | `server.ts:107-134` |
| accountGuard 空 auth 放行 | `util/account_status.ts:132-134` |
| CW2 配对码/令牌/设备 | `util/cw2_central.ts`；`router/device/central.ts`；`router/console/ci/central.ts` |
| CW2 可管理班级集合 | `router/console/ci/central.ts`（`ownedClass`/`accessibleClassIds`） |
| 委托能力位（cap） | `util/ci_grant.ts:27-42`（6 个 cap）、`:206` `grantedClassIds`/`grantedClassIdsAny`；按 cap 校验的范例 `router/console/ci/grpc.ts` |
| CI gRPC 通知 | `grpc/server.ts`（`sendNotification`）；`router/console/ci/grpc.ts`；`router/public/notify.ts` |
| 响应约定 `ok/fail` | `router/console/ci/central.ts:83-89` |
| 站点基地址 | `util/site_url.ts` |
| 学校角色/成员（v2.0） | `util/school.ts`（`getSchoolRole`、`listMySchools`、`isSchoolRole`）；`router/console/ci/schools.ts`（`/schools/upgrade` 等） |
| 现有扫码通知（v2.0） | `util/notify_token.ts`、`router/console/ci/notify_link.ts`、`router/public/notify.ts`、`pages/n/index.vue`、`components/NotifyPanel.vue`；旧入口 `/n?t=<token>` |
| CI 设备 MAC 实况（v2.0） | `ci_clients.mac`（65 台里 62 台有值、54 个不同值、12 位大写 hex）；`grpc/clients.ts` 注册时读 |
| 现有 `coss.crabapi.cn`（v2.0） | `config.ts` 的 `bootstrap_plugin_url`（同一对象存储域名） |
| 侧栏导航（v2.0） | `composables/useNavMenu.ts`（新增 `/boards` 入口；网页大屏 `/board` 是 `target:_blank` 的既有入口） |
| 看板设置存取/背景压缩（网页） | `pages/board.vue:475-538`、`1008`（`data:` 仅网页本地设置，不下发） |

## 附录 B：术语

| 术语 | 含义 |
|---|---|
| Board 设备 / 终端 | 运行 MornheIsland Board 桌面端的一台教室电脑 |
| 生效配置（effective config） | **五层**合并后最终下发给某台设备的 `BoardConfig`（系统默认 < 学校 < 账号 < 班级 < 设备） |
| 学校层 / `lockedKeys`（v2.0） | `board_configs` 中 `scope:"school"` 的记录；`lockedKeys` 里的点路径被学校锁定后，账号/班级/设备层不能覆盖（`config.sources.<key>="school"`） |
| 物理机分组 / `macHashes`（v2.0） | 路由时按规范化 MAC 的 `sha256("mi-board-mac:"+mac)` 把看板设备与 CI（将来 CW2）设备归为同一台电脑的组；同组只命中优先级最高的通道（board > ci_grpc > cw2）；**只用于去重，不做鉴权** |
| `presentation`（v2.0） | 通知展示选项 `{sound, speak}`（提示音 / TTS 播报）；缺省取 `BoardConfig.presentation`（默认 `{sound:true, volume:0.8, speak:true}`），本机设置可再关/调音量语速 |
| 本地换课覆盖层（v2.0） | 桌面端本机 `overrides.json` + 设置窗口：临时停课/替换/互换，只影响本机看板显示，不上服务器、不广播；网页看板无感知 |
| 扫码二级密码 / 动态码（v2.0，方案 B） | 班级 owner 在 `/boards` 设置的 6 位 PIN（服务端加盐哈希、错 5 次锁 5 分钟）；看板二级页面输对后取 120 s 单次动态二维码 token，扫码页免登录发本班通知 |
| revision | 班级配置版本计数（整数，单调递增） |
| version | 课表/考试内容版本（内容哈希） |
| 投递（delivery） | 一条通知在某一通道对某一目标的发送记录（状态机主体） |
| `auto` / `board_first`（v2.0） | 默认策略：先发 Board（看板），`displayed` 回执达标则不再发其他通道；否则按 CI（gRPC）→ CW2 顺序回退 |
| watchdog | 桌面端自身的 `--watchdog` 监护模式，负责异常退出后拉起 |
| 信封（envelope） | 本地缓存文件的元数据外壳（schemaVersion/fetchedAt/revision/payload） |
