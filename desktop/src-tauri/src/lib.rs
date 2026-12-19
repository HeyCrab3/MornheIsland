// （2026-12-19 04:45）莫宁岛看板桌面端 Rust 核心：身份凭据、同步 HTTP 代理、本地缓存原子写、窗口与设置窗口、托盘、自启、单实例、心跳。
mod api;
mod cache;
mod credentials;
mod paths;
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
            show_main,
            reload_main,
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
