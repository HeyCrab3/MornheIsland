# 莫宁岛看板 · 桌面端（P1）

基于 **Tauri v2 + Vue 3 + Vite + `@mornheisland/board-core`** 的看板桌面客户端。独立 `package.json`，与主仓库的 Nuxt 前端互不影响。

> 设计文档见 [`docs/board-desktop/P0-architecture.md`](../docs/board-desktop/P0-architecture.md)（v2.0）§11 P1 范围。
>
> **发布**：桌面端 `0.0.1` 测试版（配套控制台 0.7.0）→ [GitHub Release · board-v0.0.1](https://github.com/HeyCrab3/MornheIsland/releases/tag/board-v0.0.1)。安装包未签名，SHA-256 见 Release 说明。

## 目录

```
desktop/
├── index.html / settings.html     # 两个窗口入口（看板主窗 / 独立设置窗）
├── src/
│   ├── board.ts / settings.ts     # 入口挂载
│   ├── BoardApp.vue               # 看板主窗口：启动→配对→看板/阻塞态；sync 循环、缓存信封、天气壁纸、渲染
│   ├── settings/SettingsApp.vue   # 设置窗口：显示 / 设备 / 关于 三页
│   ├── bridge.ts                  # Tauri invoke 桥 + 统一错误 + 事件
│   ├── i18n.ts                    # 复用主站 i18n/locales 的 desktop.* 词条（三语）
│   └── mock.ts                    # 浏览器预览（无 Tauri 时走内存 mock）
└── src-tauri/
    ├── tauri.conf.json            # 主窗 1280×800、assetProtocol 限 $APPLOCALDATA
    ├── capabilities/default.json  # core:default
    └── src/
        ├── lib.rs                 # 命令注册、托盘、单实例、自启、心跳、日志
        ├── api.rs                 # 配对 / sync / 天气 / 壁纸下载（HTTP 在 Rust 侧，token 不进 WebView）
        ├── credentials.rs         # 设备令牌：Windows 凭据管理器（keyring），失败回退文件
        ├── cache.rs               # 缓存原子写 + .bak 轮换 + 日志
        ├── paths.rs               # 数据目录（%LOCALAPPDATA%\com.mornheisland.board）
        └── windowing.rs           # 全屏 / 显示器列表与切换 / 设置窗口
```

`board-core` 是零依赖纯函数包（课表解析、考试叠加、时间进度、天气预警、缓存信封校验），放在主仓库 [`../board-core`](../board-core)。

## 品牌资源

- 应用图标 `src-tauri/icons/*` 与界面内 Logo `src/assets/logo.png`（启动页、配对页、设置窗口头部）来自「莫宁岛看板 Logo」SVG（1000×1000 圆角灰底版）：`icon.png` 512×512、`128x128@2x.png` 256×256、`icon.ico` 含 16/24/32/48/64/128/256 多尺寸。
- 控制台 `/boards` 页头使用 `public/boards-logo.png`（同一 Logo 的 256×256 版）。
- 换 Logo：把 SVG 用无头 Chrome 以 `--window-size=1000,1000 --default-background-color=00000000` 截成透明 PNG，再用 Pillow 按上述尺寸缩放导出 `icon.ico` 的 `sizes` 列表即可。

## 本地开发

需要：Node ≥ 20、Rust ≥ 1.77（建议 stable）、Windows WebView2（Win10/11 自带）。

```powershell
cd desktop
npm install
npm run dev        # 仅前端（浏览器预览：http://localhost:1420/#pair 或 #board）
npm run tauri dev  # 桌面端（需要 Rust 工具链）
```

浏览器预览没有 Tauri 时走 `src/mock.ts`：地址栏 hash 控制状态（`#pair` / `#board` / `#blocked`），数据在 `sessionStorage`。

## 构建

```powershell
cd desktop
npm run build      # vite 产物 → dist/
npm run tauri build        # 打包（NSIS 安装包，需要网络/NSIS；自动启用 custom-protocol，内嵌 dist）
# 仅编译带内嵌前端的调试版（不联网下载 NSIS）：
npx tauri build --debug --no-bundle
# 等价于：cd src-tauri; npm run build(../); cargo build --features custom-protocol
```

> 注意：`cargo build` / `cargo check` **不加** `--features custom-protocol` 时是 Tauri 的 dev 模式，窗口会加载 `devUrl`（`http://localhost:1420`），需要先 `npm run dev` 起 Vite；否则显示 `localhost refused to connect`。独立可执行文件必须带 `custom-protocol`。

网络慢时可用 crates.io 镜像（仅本次命令，不写死进仓库）：

```powershell
cargo build --config 'source.crates-io.replace-with="rsproxy"' --config 'source.rsproxy.registry="sparse+https://rsproxy.cn/index/"'
```

## 运行期数据

`%LOCALAPPDATA%\com.mornheisland.board\`：

- `credentials` → Windows 凭据管理器（`mornheisland.board` / `device-token`），保存失败时回退 `credentials.json`
- `state.json`：安装 ID、设备信息、known 版本、appliedConfigRevision、lastSyncAt、天气/壁纸位置
- `cache/{config,schedule,exams,weather}.json` + `.bak`（原子写 + 校验失败自动回退）
- `local-settings.json`：语言、隐藏离线点、apiBaseUrl、monitorIndex
- `assets/`：壁纸缓存；`logs/board.log`；`state/heartbeat.json`（30s 心跳，供看门狗/排障）

## 安全边界

- 设备令牌只存在 Rust 侧；WebView 只发 `sync_board` / `pair_device` 等命令，不直接持有 token，也不直接访问公网 API。
- 课表/考试/配置从服务端取回后先经 `board-core` 校验，再写缓存信封；损坏缓存回退 `.bak` 或视为不存在。
- 资产下载只接受 `http(s)`、`image/*`、≤ 8 MB。
- 解绑（设置 → 设备 → 解绑本机）会清空本地令牌、状态与 config/schedule/exams/weather 缓存，并让看板回到配对页（保留日志与壁纸）。
