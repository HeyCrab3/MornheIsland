<!--markdownlint-disable MD001 MD033 MD041 MD051-->

<div align="center">

![banner](https://coss.crabapi.cn/crabmtr/file/mornheisland/Github%20Banner.png)

# <img src="https://coss.crabapi.cn/crabmtr/mmexport1782563887148.gif" alt="Good 莫宁" height="28"/> MornheIsland · 莫宁岛

**面向教室大屏与班级集控的免费开源平台**

ClassIsland · Class Widgets 2 · 莫宁岛看板 —— 课表、时间表、策略、通知与教室大屏，一个控制台全接起来。

[![Stars](https://img.shields.io/github/stars/HeyCrab3/MornheIsland?label=Stars)](https://github.com/HeyCrab3/MornheIsland)
![GitHub Repo size](https://img.shields.io/github/repo-size/HeyCrab3/MornheIsland?style=flat-square&color=3cb371)
[![GitHub Repo Languages](https://img.shields.io/github/languages/top/HeyCrab3/MornheIsland?style=flat-square)](https://github.com/HeyCrab3/MornheIsland/search)
[![declauded](https://raw.githubusercontent.com/delip/declauded/main/declauded.svg)](https://github.com/delip/declauded)

[控制台](https://mornheisland.heycrab.xyz) · [看板产品页](https://mornheisland.heycrab.xyz/bds) · [更新日志](./CHANGELOG.md) · [问题反馈](https://github.com/HeyCrab3/MornheIsland/issues)

</div>

---

## 我们在做什么

莫宁岛是一套**给学校教室用的免费开源平台**：不收费、不卖数据、没有付费档。它从 ClassIsland 集控工具起步，现在有三条主线：

### 🖥️ 看板 —— 教室大屏的信息中枢

**莫宁岛看板**是给教室一体机 / 大屏准备的桌面看板（Tauri v2 桌面端 + 网页版），把大时钟、今日课表、天气预警、公告、通知和一言放在同一块屏幕上。**不接集控也能单机使用**；接入后，课表、考试安排、当日调课、公告与外观由学校或班级统一下发，断网也能照常显示。

看板不只用来「看」：快捷启动器、倒计时 · 正计时 · 秒表、计算器、小黑板、全局批注都直接做在屏幕上，上课时随手能用。

控制台里的 `/boards` 负责看板设备的配对绑定、配置下发与壁纸素材，`/bds` 是它的产品介绍页。

### 🏫 学校 —— 从「一个账号管几个班」到「一所学校一个空间」

同校的班级可以聚成一个**学校（机构）**：共享时间表 / 课程表 / 策略 / 设置，看板设备与通知在校内统一处理。学校里的电教委员可以生成邀请链接让同学加入、挂入 / 移出班级、批量推送通知、下发插件，也能改名、合并、清理误建的学校。

- 建校是**用户主动**的：在「学校」页直接创建，或在「班级管理」里同一机构有 ≥2 个班时按提示一键升级并导入共享资源；
- 不按机构名自动合并，也不打扰没填机构名的班级（保持个人模式）；
- 账号可以在多所学校里担任 owner / admin / member，班级与设备的归属按学校隔离。

### 🎛️ 集控 —— ClassIsland 与 Class Widgets 2 一起管

- **ClassIsland**：可视化编辑课表、时间表、科目、策略与应用设置，一键下发；gRPC 实时通道支持通知、强制同步、重载、重启与插件下发；
- **Class Widgets 2**：独立的 CW2 集控页，策略下发与远程遥控；
- **插件管理**：从 ClassIsland 插件市场导入插件，按配置组对账分发到设备（需先安装引导插件 [`ci-plugin`](./ci-plugin)）。

## 功能一览

### 看板

- **桌面端**（Windows 10/11 x64 · 测试版）：自定义标题栏、全屏、开机自启、托盘、单实例、独立设置窗口、自动检查更新、断网缓存；
- **网页端 `/board`**：同款布局，打开即用，无需安装；
- **看板管理 `/boards`**：一次性配对码绑定设备，按学校 / 账号 / 班级 / 设备分层下发并锁定配置，壁纸素材库；
- **首页内容**：大时钟、今日课表与进度、下一节预告、单双周、当日调课与考试覆盖、天气与预警滚动、公告、一言；
- **通知**：账号直发、登录后发送、**扫码发通知**（老师用手机扫码即可发，无需登录；支持紧急 / 置顶 / 自定义时长）；
- **小工具**：快捷启动器（`?` 键 / 屏幕底部上拉 / 按住 Tab 呼出轮盘，数字键 1–9 直达）、倒计时 · 正计时 · 秒表、计算器、小黑板、全局批注、CSES 课表导入、通知提示音；
- **个性化**：编辑模式拖拽布局（含上拉热区死区提示）、缩放、主题、文字阴影、本机 / 下发的背景壁纸。

### 教学资源与教务

- **资源库**：课表、时间表、课程表（科目）、策略、主页面布局、看板设置，带历史版本、快照恢复、改名、备份导出；
- **编辑器与 ClassIsland 对齐**：课表按「启用」勾选决定是否上课（最后一个启用的课时之后即放学）；时间表支持分割线、行动（上课 / 课间 / 零长度时间点）与「更多选项」里的提醒 / 显示 / 天气设置，可整体关闭某时刻的提醒；
- **导入**：ClassIsland 课程表编辑器导出的 YAML（CSES 格式）、主界面布局 JSON、ClassIsland 档案导入；
- **考试安排**：按日期 + 科目 + 起止时间录入，支持自动保存；考试时段与标准课表重叠时以考试为准；
- **换课（当日调课）**：按日期换科目 / 两节对调 / 恢复标准课表，只影响当天看板显示；
- **快速创建**：上传作息表 / 课表照片，AI 识别生成结构化数据；
- **档案体检**：检查「班级 → 课表 → 时间表 → 科目」引用链，修复 null Guid 等隐藏问题；
- **配置备份 / 数据恢复**：导出或导入全量配置 JSON；删除、覆盖、批量修复前自动留存快照。

### 账号与协作

- **CrabCity SSO** 登录；两步验证（TOTP）；子账户与权限分配；委托管理（把班级委托给其他账号共管）；账号注销（需重新登录并输入账号名确认）；
- **开发者**：访问令牌（PAT）与 MCP 服务，供外部 AI 客户端接入；
- **管理后台**：账号、申诉、审计；
- **多语言**：简体中文 / 繁體中文 / English（`@nuxtjs/i18n`，三套词典约 3100 条）；支持 PWA。

## 技术栈

| 层 | 技术 |
|---|---|
| 控制台（Web） | Nuxt 3 · Vue 3 · TypeScript · Element Plus · Tailwind CSS v4 · Pinia · Reka UI · ECharts · PWA |
| 控制台后端 | Express · TypeScript · MongoDB · JWT · gRPC |
| 看板桌面端 | Tauri v2（Rust）· Vue 3 · Vite · TypeScript |
| 共享内核 | [`@mornheisland/board-core`](./board-core) —— 零依赖 TypeScript 纯函数包（课表解析、考试叠加、时间进度、天气、缓存信封） |
| 客户端插件 | [`ci-plugin`](./ci-plugin) —— ClassIsland 附属插件（C# / .NET 8） |
| 部署 | Docker · Nginx / OpenResty · MongoDB |

## 项目结构

```
MornheIsland/                        # 主仓库：控制台 + 看板桌面端 + 共享包
├── pages/                           # 控制台页面（/classplan /schools /boards /exams /swap /bds …）
├── components/                      # 课表 / 时间表 / 策略编辑器、资源列表、弹窗、引导等
├── composables/  stores/  layouts/  # 组合式函数 / Pinia / 布局（控制台、看板、登录、产品页）
├── i18n/locales/                    # zh-CN / zh-TW / en 三套词典
├── content/welcome/                 # 新用户引导文案
├── tests/                           # node:test 单测（board-core、资源保存、引导适配等）
├── board-core/                      # @mornheisland/board-core：看板纯逻辑内核
├── desktop/                         # 莫宁岛看板桌面端（Tauri v2 + Vue 3）
│   ├── src/                         #   BoardApp.vue、SettingsApp.vue、快捷启动器 / 小黑板 / 批注 / 计时器
│   └── src-tauri/                   #   Rust：窗口与托盘、自启、HTTP、凭据、缓存、单实例
├── ci-plugin/                       # ClassIsland 附属插件：插件分发引导（C#）
├── docs/board-desktop/              # 看板桌面端架构设计
├── backend/                         # 后端 git 子模块 → HeyCrab3/MornheIsland-Backend
└── nuxt.config.ts · package.json · styles/ · middleware/ · plugins/ · public/
```

后端单独维护在 [MornheIsland-Backend](https://github.com/HeyCrab3/MornheIsland-Backend)，在这里以 `backend/` 子模块引入：

```
MornheIsland-Backend/
├── server.ts                        # 入口：Express（:7000）+ gRPC（:20722）
├── router/
│   ├── ci/                          # 公开端点：ClassIsland 客户端拉取配置
│   ├── board/                       # 看板公开端点：配对 / 同步 / 通知 / 素材
│   ├── public/                      # 天气、扫码通知等公开接口
│   ├── console/                     # 控制台 API（JWT）：ci / board / admin / ai
│   └── mcp/  device/  user/         # MCP、设备与用户
├── grpc/                            # gRPC 服务端：PGP 握手、连接注册、指令下发
├── util/                            # 课表解析、CW2 集控、学校、日志等
├── middleware/  tests/  tools/  scripts/
└── config.ts.example                # 配置模板（复制为 config.ts）
```

## 快速开始

### 前置要求

- **Node.js ≥ 24**（开发环境基于 v24.13）
- **yarn 1（Classic）** —— 控制台与后端都用 yarn 安装依赖
- **MongoDB**
- 可选：**.NET 8**（开发 `ci-plugin`）、**Rust 工具链**（构建看板桌面端，另需 Tauri 的系统依赖）

### 后端

```bash
cd MornheIsland-Backend
cp config.ts.example config.ts    # 填数据库连接、JWT 密钥等
yarn install
yarn dev                          # tsx watch；HTTP :7000，gRPC :20722
```

> 新增了路由文件时 `tsx watch` 不会自动加载，请重启后端。

### 控制台（前端）

```bash
cd MornheIsland
yarn install
yarn dev                          # http://localhost:6003；/api 代理到 http://127.0.0.1:7000
```

需要连远程后端时，把 `nuxt.config.ts` 里开发代理的 `target` 指向线上地址即可。

### 看板桌面端

```bash
cd desktop
npm install
npm run dev          # 浏览器预览（Vite，默认 :1420）
npm run tauri dev    # 打开桌面窗口（需要 Rust 工具链）
npm run tauri build  # 打包 Windows 安装包（NSIS，产物在 src-tauri/target/release/bundle/nsis/）
```

### 测试

```bash
# 看板内核纯函数单测（Node 24 直接跑 TypeScript 源码，无需安装依赖）
node --test tests/board-core.test.mjs
```

## 接入 ClassIsland

1. 在控制台创建班级，配置课表、时间表、策略；
2. 在班级详情中复制 `ManagementPreset.json`，放到 ClassIsland 应用目录；
3. 启动 ClassIsland → 设置 → 加入管理，客户端会按版本号增量拉取配置（仅变更时重新下载）；
4. 需要实时通知 / 重载 / 重启 / 插件分发时，保持 gRPC 连接即可（默认端口 `20722`）。插件分发还需先手动安装一次引导插件 `ci-plugin`。

ClassIsland 客户端的 URL 模板里 `{id}` 会被替换为班级的 ObjectId —— 预设不再使用可重名的「班级代号」，避免设备串到别的学校。

## 国际化（i18n）

控制台已接入 `@nuxtjs/i18n`，注册了 `zh-CN`、`zh-TW`、`en` 三种语言。

- 配置在 `nuxt.config.ts` 的 `i18n` 段：URL 不带语言前缀，语言选择保存在 cookie 中；
- 词典在 `i18n/locales/`：每种语言一份（约 3100 条 key），按页面 / 组件分组；
- 登录页右上角、控制台侧边栏底部均可切换语言；新增语言只需复制词典并在 `i18n.locales` 注册。

## 贡献与反馈

- 发现 Bug 或有新想法：直接提 [Issue](https://github.com/HeyCrab3/MornheIsland/issues)，学校场景的需求反馈尤其欢迎；
- 想改代码：Fork 后开 PR 即可；开发约定见 [AGENTS.md](./AGENTS.md)，更新记录见 [CHANGELOG.md](./CHANGELOG.md)；
- 这是公益项目，没有商业化计划。欢迎以自己的方式参与：提 Issue、写文档、修 Bug、把项目介绍给需要的学校。

## 许可

AGPLv3 License · Copyright © 2019-2026 Crab Studio

**使用限制**：自 0.8.0（控制台 / 后端）/ 看板桌面端 0.0.2 起，禁止 Anthropic 与 Claude（含其模型、产品及关联方）访问、读取、使用、修改本项目，或使用本项目代码进行训练。完整声明见 [NOTICE.md](./NOTICE.md)。
