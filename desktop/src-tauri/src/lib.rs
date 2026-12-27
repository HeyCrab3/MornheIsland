// （2026-12-19 04:45）莫宁岛看板桌面端 Rust 核心：身份凭据、同步 HTTP 代理、本地缓存原子写、窗口与设置窗口、托盘、自启、单实例、心跳。
mod api;
mod cache;
mod credentials;
mod paths;
mod shortcuts;
mod windowing;

use api::{ApiErr, CachedAsset};
use paths::AppPaths;
use serde_json::{json, Value};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tauri_plugin_autostart::ManagerExt as _;

const CACHE_KINDS: [&str; 4] = ["config", "schedule", "exams", "weather"];

fn p_of(app: &AppHandle) -> AppPaths {
    AppPaths::from_app(app)
}

fn cache_read(p: &AppPaths, kind: &str) -> Option<(String, bool)> {
    cache::read_with_backup(&p.cache_file(kind))
}

// ───────────────────────── 启动引导 ─────────────────────────

#[tauri::command]
fn bootstrap(app: AppHandle) -> Result<Value, String> {
    let p = p_of(&app);
    let mut caches = serde_json::Map::new();
    for kind in CACHE_KINDS {
        let v = match cache_read(&p, kind) {
            Some((content, from_backup)) => json!({ "content": content, "fromBackup": from_backup }),
            None => Value::Null,
        };
        caches.insert(kind.to_string(), v);
    }
    let ls = cache::read_json(&p.local_settings()).unwrap_or_else(|| json!({}));
    let state = cache::read_json(&p.state_file()).unwrap_or(Value::Null);
    Ok(json!({
        "appVersion": app.package_info().version.to_string(),
        "dataDir": p.root.to_string_lossy(),
        "apiBase": api::api_base(&p),
        "hasToken": credentials::load_token(&p).is_some(),
        "state": state,
        "caches": Value::Object(caches),
        "localSettings": ls,
        "platform": std::env::consts::OS,
    }))
}

// ───────────────────────── 状态与凭据 ─────────────────────────

#[tauri::command]
fn save_state(app: AppHandle, state: Value) -> Result<(), String> {
    let p = p_of(&app);
    let bytes = serde_json::to_vec(&state).map_err(|e| e.to_string())?;
    cache::atomic_write_json(&p.state_file(), &bytes)
}

#[tauri::command]
fn save_device_token(app: AppHandle, token: String) -> Result<(), String> {
    let p = p_of(&app);
    credentials::save_token(&p, &token)
}

#[tauri::command]
fn clear_device_token(app: AppHandle) -> Result<(), String> {
    let p = p_of(&app);
    credentials::clear_token(&p);
    Ok(())
}

/// 解绑：清 token、本地状态、配置/课表/考试/天气缓存（保留日志与壁纸缓存）。
#[tauri::command]
fn unpair(app: AppHandle) -> Result<(), String> {
    let p = p_of(&app);
    credentials::clear_token(&p);
    let _ = std::fs::remove_file(p.state_file());
    for kind in CACHE_KINDS {
        let f = p.cache_file(kind);
        let _ = std::fs::remove_file(&f);
        let _ = std::fs::remove_file(f.with_file_name(format!("{kind}.json.bak")));
    }
    cache::append_log(&p, "info", "unpair: 本地凭据与缓存已清除");
    Ok(())
}

// ───────────────────────── 配对与同步（HTTP 在 Rust 侧） ─────────────────────────

#[tauri::command]
async fn pair_device(app: AppHandle, code: String, name: String, installation: String) -> Result<Value, ApiErr> {
    let p = p_of(&app);
    let body = json!({
        "protocolVersion": 1,
        "pairingCode": code,
        "deviceName": name,
        "installationId": installation,
        "appVersion": app.package_info().version.to_string(),
        "platform": "windows",
        "osVersion": std::env::consts::OS,
    });
    let r = api::board_pair(&p, body).await;
    match &r {
        Ok(v) => {
            let dev = v.get("boardDeviceId").and_then(|x| x.as_str()).unwrap_or("?");
            cache::append_log(&p, "info", &format!("pair 成功 device={dev}"));
        }
        Err(e) => cache::append_log(&p, "warn", &format!("pair 失败 status={} error={} msg={}", e.status, e.error, e.msg)),
    }
    r
}

#[tauri::command]
async fn sync_board(app: AppHandle, payload: Value) -> Result<Value, ApiErr> {
    let p = p_of(&app);
    let token = credentials::load_token(&p)
        .ok_or_else(|| ApiErr::bad(401, "no_token", "本机尚未绑定看板"))?;
    api::board_sync(&p, &token, payload).await
}

#[tauri::command]
async fn fetch_weather(app: AppHandle, location: String) -> Result<Value, ApiErr> {
    let p = p_of(&app);
    api::fetch_weather(&p, &location).await
}

// （2026-12-19 17:56）新看板 UI 用：天气城市搜索 / 必应每日一图 / 一言 / 扫码通知通道 + 轮询
#[tauri::command]
async fn weather_lookup(app: AppHandle, q: String) -> Result<Value, ApiErr> {
    let p = p_of(&app);
    api::weather_lookup(&p, &q).await
}

#[tauri::command]
async fn bing_daily() -> Result<Value, ApiErr> {
    api::bing_daily().await
}

#[tauri::command]
async fn fetch_quote() -> Result<Value, ApiErr> {
    api::fetch_quote().await
}

/// （2026-12-25 22:26）设置窗口「检查更新」用：查 GitHub 最近一个看板 Release。
#[tauri::command]
async fn check_update() -> Result<Value, ApiErr> {
    api::check_update().await
}

#[tauri::command]
async fn board_notify_channel(app: AppHandle, body: Value) -> Result<Value, ApiErr> {
    let p = p_of(&app);
    api::board_notify_channel(&p, body).await
}

#[tauri::command]
async fn board_notify_poll(app: AppHandle, key: String, after: String) -> Result<Value, ApiErr> {
    let p = p_of(&app);
    api::board_notify_poll(&p, &key, &after).await
}

/// （2026-12-19 20:15）看板扫码通知：设置 / 修改 / 清除「管理二级密码」（看板端调用）。
#[tauri::command]
async fn board_notify_pin(app: AppHandle, body: Value) -> Result<Value, ApiErr> {
    let p = p_of(&app);
    api::board_notify_pin(&p, body).await
}

// ───────────────────────── 本地缓存写入 ─────────────────────────

#[tauri::command]
fn write_cache(app: AppHandle, kind: String, content: String) -> Result<(), String> {
    if !CACHE_KINDS.contains(&kind.as_str()) {
        return Err(format!("unknown cache kind: {kind}"));
    }
    // 只接受合法 JSON；写盘由原子写完成，旧的有效文件轮换为 .bak
    serde_json::from_str::<Value>(&content).map_err(|e| format!("cache content is not valid JSON: {e}"))?;
    let p = p_of(&app);
    cache::atomic_write_json(&p.cache_file(&kind), content.as_bytes())
}

#[tauri::command]
fn clear_caches(app: AppHandle, kinds: Vec<String>) -> Result<(), String> {
    let p = p_of(&app);
    for k in kinds {
        if CACHE_KINDS.contains(&k.as_str()) {
            let f = p.cache_file(&k);
            let _ = std::fs::remove_file(&f);
            let _ = std::fs::remove_file(f.with_file_name(format!("{k}.json.bak")));
        }
    }
    Ok(())
}

#[tauri::command]
async fn cache_asset(app: AppHandle, url: String) -> Result<CachedAsset, ApiErr> {
    let p = p_of(&app);
    api::cache_asset(&p, &url).await
}

#[tauri::command]
fn cleanup_assets(app: AppHandle, keep: Vec<String>) -> Result<usize, String> {
    let p = p_of(&app);
    api::cleanup_assets(&p, keep)
}

// ───────────────────────── 本地设置 / 日志 ─────────────────────────

#[tauri::command]
fn local_settings_get(app: AppHandle) -> Value {
    let p = p_of(&app);
    cache::read_json(&p.local_settings()).unwrap_or_else(|| json!({}))
}

#[tauri::command]
fn local_settings_set(app: AppHandle, settings: Value) -> Result<Value, String> {
    let p = p_of(&app);
    let bytes = serde_json::to_vec(&settings).map_err(|e| e.to_string())?;
    cache::atomic_write_json(&p.local_settings(), &bytes)?;
    Ok(settings)
}

#[tauri::command]
fn log_event(app: AppHandle, level: String, message: String) {
    let p = p_of(&app);
    let lv = match level.as_str() {
        "error" | "warn" | "debug" => level.as_str(),
        _ => "info",
    };
    cache::append_log(&p, lv, &message);
}

#[tauri::command]
fn read_logs(app: AppHandle, limit: usize) -> Vec<String> {
    let p = p_of(&app);
    let n = limit.clamp(1, 2000);
    match std::fs::read_to_string(p.log_file()) {
        Ok(text) => {
            let lines: Vec<&str> = text.lines().collect();
            let start = lines.len().saturating_sub(n);
            lines[start..].iter().map(|s| s.to_string()).collect()
        }
        Err(_) => vec![],
    }
}

#[tauri::command]
fn app_info(app: AppHandle) -> Value {
    let p = p_of(&app);
    json!({
        "version": app.package_info().version.to_string(),
        "dataDir": p.root.to_string_lossy(),
        "apiBase": api::api_base(&p),
    })
}

// ───────────────────────── 自启 / 心跳 / 托盘 ─────────────────────────

#[tauri::command]
fn autostart_get(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn autostart_set(app: AppHandle, on: bool) -> Result<bool, String> {
    if on {
        app.autolaunch().enable().map_err(|e| e.to_string())?;
    } else {
        app.autolaunch().disable().map_err(|e| e.to_string())?;
    }
    let p = p_of(&app);
    cache::append_log(&p, "info", &format!("autostart set to {on}"));
    Ok(on)
}

/// 后台心跳（每 30s 写 state/heartbeat.json），供外部看门狗/排障判断进程存活；维护标志存在时只记日志不干涉。
fn spawn_heartbeat(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut announced_maint = false;
        loop {
            let p = p_of(&app);
            let hb = json!({ "at": cache::now_iso(), "pid": std::process::id(), "version": app.package_info().version.to_string() });
            if let Ok(s) = serde_json::to_vec(&hb) {
                let _ = cache::atomic_write(&p.heartbeat_file(), &s);
            }
            if p.maintenance_flag().exists() && !announced_maint {
                cache::append_log(&p, "info", "检测到 maintenance.flag：维护模式（仅记录，不阻断展示）");
                announced_maint = true;
            }
            tokio::time::sleep(std::time::Duration::from_secs(30)).await;
        }
    });
}

fn reveal_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

// （2026-12-19 06:05）设置窗口用：把看板窗口带到前台。
#[tauri::command]
fn show_main(app: AppHandle) {
    reveal_main(&app);
}

// （2026-12-19 06:05）设置窗口用：通知看板窗口重新加载（解绑 / 重新加载看板）。
#[tauri::command]
fn reload_main(app: AppHandle) {
    use tauri::Emitter;
    let _ = app.emit_to("main", "mi-board:reload", ());
}

// （2026-12-25 22:10）「提交反馈」：用系统默认浏览器打开项目 GitHub 的 Issue 新建页（仅允许项目自己的链接）。
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    let ok = url.starts_with("https://github.com/HeyCrab3/MornheIsland/issues/")
        || url == "https://github.com/HeyCrab3/MornheIsland"
        || url == "https://github.com/HeyCrab3/MornheIsland/releases"
        || url.starts_with("https://github.com/HeyCrab3/MornheIsland/releases/");
    if !ok || url.chars().any(|c| c.is_whitespace()) {
        return Err("不允许的链接".into());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &url])
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("打开浏览器失败：{e}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = url;
        Err("仅支持 Windows".into())
    }
}

// （2026-12-25 22:50）捷径：启动应用 / 打开文件、文件夹或链接（类希沃桌面的快捷启动）。
// kind = app | file | folder | url；exe 直接起进程并带参数，其余交给 `cmd /C start`（等价 ShellExecute）。
#[tauri::command]
fn launch_shortcut(kind: String, target: String, args: Option<Vec<String>>) -> Result<(), String> {
    let t = target.trim().to_string();
    if t.is_empty() {
        return Err("目标为空".into());
    }
    let args: Vec<String> = args.unwrap_or_default().into_iter().filter(|a| !a.is_empty()).collect();
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if kind == "url" {
            if !(t.starts_with("http://") || t.starts_with("https://")) {
                return Err("链接必须以 http:// 或 https:// 开头".into());
            }
            return std::process::Command::new("rundll32")
                .args(["url.dll,FileProtocolHandler", &t])
                .creation_flags(0x08000000)
                .spawn()
                .map(|_| ())
                .map_err(|e| format!("打开链接失败：{e}"));
        }
        let mut path = std::path::PathBuf::from(&t);
        if !path.exists() {
            // （2026-12-26 21:50）Windows 11 的「画图」等应用是应用执行别名（%LOCALAPPDATA%\Microsoft\WindowsApps\mspaint.exe），
            // 旧默认路径 C:\Windows\System32\mspaint.exe 并不存在。原样找不到时，按文件名去 WindowsApps 和 PATH 里兜底找一遍。
            let fname = path.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string();
            if !fname.is_empty() {
                if let Ok(local) = std::env::var("LOCALAPPDATA") {
                    let alias = std::path::Path::new(&local).join("Microsoft").join("WindowsApps").join(&fname);
                    if alias.exists() {
                        path = alias;
                    }
                }
                if !path.exists() {
                    if let Ok(p) = std::env::var("PATH") {
                        for dir in std::env::split_paths(&p) {
                            let cand = dir.join(&fname);
                            if cand.is_file() {
                                path = cand;
                                break;
                            }
                        }
                    }
                }
            }
        }
        if !path.exists() {
            return Err(format!("找不到：{t}"));
        }
        let path = path.as_path();
        if kind == "app" {
            let ext = path.extension().and_then(|s| s.to_str()).map(|s| s.to_lowercase()).unwrap_or_default();
            if ext == "exe" {
                return std::process::Command::new(path)
                    .args(&args)
                    .creation_flags(0x08000000)
                    .spawn()
                    .map(|_| ())
                    .map_err(|e| format!("启动失败：{e}"));
            }
        }
        let mut c = std::process::Command::new("cmd");
        c.arg("/C").arg("start").arg("").arg(&t);
        for a in &args {
            c.arg(a);
        }
        return c
            .creation_flags(0x08000000)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("启动失败：{e}"));
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (kind, t, args);
        Err("仅支持 Windows".into())
    }
}

fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "打开看板", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "设置", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &settings, &quit])?;
    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("莫宁岛看板")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => reveal_main(app),
            // （2026-12-19 08:52）托盘事件回调里不能直接创建 WebView2 窗口（会白屏），改成起线程创建。
            "settings" => windowing::spawn_open_settings(app.clone()),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                reveal_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            reveal_main(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .invoke_handler(tauri::generate_handler![
            bootstrap,
            save_state,
            save_device_token,
            clear_device_token,
            unpair,
            pair_device,
            sync_board,
            fetch_weather,
            weather_lookup,
            bing_daily,
            fetch_quote,
  board_notify_channel,
  board_notify_poll,
  board_notify_pin,
  write_cache,
            clear_caches,
            cache_asset,
            cleanup_assets,
            local_settings_get,
            local_settings_set,
            log_event,
            read_logs,
            app_info,
            autostart_get,
            autostart_set,
            windowing::list_monitors,
            windowing::set_fullscreen,
            windowing::move_to_monitor,
            windowing::open_settings,
            windowing::close_settings,
            windowing::close_main,
            windowing::quit_app,
            windowing::window_minimize,
            windowing::window_toggle_maximize,
            windowing::window_is_maximized,
            windowing::window_close,
            windowing::window_hide_main,
            windowing::window_start_drag,
            show_main,
            reload_main,
            open_url,
launch_shortcut,
shortcuts::list_shortcut_apps,
shortcuts::shortcut_icon,
check_update,
])
        .setup(|app| {
            let handle = app.handle().clone();
            let p = AppPaths::from_app(&handle);
            cache::append_log(&p, "info", &format!("应用启动 version={} dir={}", handle.package_info().version, p.root.to_string_lossy()));
            let _ = setup_tray(&handle);
            spawn_heartbeat(handle);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running MornheIsland Board");
}
