// （2026-12-19 04:35）窗口管理：全屏、显示器列表与切换、独立设置窗口。
use serde::Serialize;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize};

#[derive(Debug, Clone, Serialize)]
pub struct MonitorInfo {
    pub index: usize,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
    pub is_primary: bool,
    pub x: i32,
    pub y: i32,
}

#[tauri::command]
pub fn list_monitors(app: AppHandle) -> Result<Vec<MonitorInfo>, String> {
    let win = app.get_webview_window("main").ok_or("main window missing")?;
    let monitors = win.available_monitors().map_err(|e| e.to_string())?;
    let primary_name: Option<String> = win
        .primary_monitor()
        .ok()
        .flatten()
        .and_then(|m| m.name().cloned());
    Ok(monitors
        .iter()
        .enumerate()
        .map(|(i, m)| MonitorInfo {
            index: i,
            name: m.name().cloned().unwrap_or_else(|| format!("DISPLAY{}", i + 1)),
            width: m.size().width,
            height: m.size().height,
            scale_factor: m.scale_factor(),
            is_primary: primary_name.is_some()
                && m.name().map(|n| Some(n) == primary_name.as_ref()).unwrap_or(false),
            x: m.position().x,
            y: m.position().y,
        })
        .collect())
}

#[tauri::command]
pub fn set_fullscreen(app: AppHandle, on: bool) -> Result<(), String> {
    let win = app.get_webview_window("main").ok_or("main window missing")?;
    win.set_fullscreen(on).map_err(|e| e.to_string())
}

/// 把主窗口移到指定显示器并（在全屏状态下）铺满该显示器。
#[tauri::command]
pub fn move_to_monitor(app: AppHandle, index: usize) -> Result<(), String> {
    let win = app.get_webview_window("main").ok_or("main window missing")?;
    let monitors = win.available_monitors().map_err(|e| e.to_string())?;
    let m = monitors.get(index).ok_or("monitor index out of range")?;
    let pos = *m.position();
    let size = *m.size();
    let was_fullscreen = win.is_fullscreen().unwrap_or(false);
    if was_fullscreen {
        let _ = win.set_fullscreen(false);
    }
    win.set_position(PhysicalPosition::new(pos.x, pos.y))
        .map_err(|e| e.to_string())?;
    win.set_size(PhysicalSize::new(size.width, size.height))
        .map_err(|e| e.to_string())?;
    if was_fullscreen {
        win.set_fullscreen(true).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// 打开独立设置窗口（已有则显示并聚焦）。
///
/// （2026-12-19 08:50）**必须在独立线程里创建**：Tauri 文档与 WebView2 的已知问题——在 Windows 上
/// 从同步命令 / 事件回调所在线程直接 `WebviewWindowBuilder::build()` 会卡死（窗口出现但 WebView2
/// 控制器永远不完成初始化，页面纯白、也不触发 on_page_load）。所以命令只负责起线程并立即返回。
#[tauri::command]
pub fn open_settings(app: AppHandle) {
    spawn_open_settings(app);
}

/// 从托盘菜单等事件回调调用：自己起线程，不阻塞事件循环。
pub fn spawn_open_settings(app: AppHandle) {
    std::thread::spawn(move || {
        if let Err(e) = open_settings_inner(app) {
            eprintln!("open_settings failed: {e}");
        }
    });
}

fn open_settings_inner(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        return Ok(());
    }
    let w = tauri::WebviewWindowBuilder::new(&app, "settings", tauri::WebviewUrl::App("settings.html".into()))
        .title("莫宁岛看板 · 设置")
        .inner_size(860.0, 700.0)
        .min_inner_size(680.0, 500.0)
        .center()
        .build()
        .map_err(|e| e.to_string())?;
    let _ = w.set_focus();
    Ok(())
}

#[tauri::command]
pub fn close_settings(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("settings") {
        w.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn close_main(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        w.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}
