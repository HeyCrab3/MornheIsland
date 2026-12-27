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

/// （2026-12-25 22:55）WebView2 默认会拦截没有用户手势的自动播放，看板通知提示音需要在无人操作时也能响。
/// 注意：Tauri 要求同一数据目录下所有 webview 使用相同的 browser args，所以设置窗口也要传同一组
/// （与 tauri.conf.json 里主窗口的 additionalBrowserArgs 保持一致；并带上 wry 默认的三个 disable-features）。
pub const BOARD_BROWSER_ARGS: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required";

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
        .additional_browser_args(BOARD_BROWSER_ARGS)
        // （2026-12-25 22:20）设置窗口同样用前端自绘标题栏（SettingsApp 的 .st-titlebar）
        .decorations(false)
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

// （2026-12-25 22:20）自定义标题栏：主窗口 / 设置窗口都去掉系统装饰，由前端自绘标题栏调用这些命令。
// 说明：`window` 由 Tauri 注入为「发起调用的那个 WebviewWindow」，所以同一组命令对两个窗口都适用。
#[tauri::command]
pub fn window_minimize(window: tauri::WebviewWindow) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

/// 最大化 / 还原切换，返回切换后的状态（前端用来更新按钮图标）。
#[tauri::command]
pub fn window_toggle_maximize(window: tauri::WebviewWindow) -> Result<bool, String> {
    let max = window.is_maximized().map_err(|e| e.to_string())?;
    if max {
        window.unmaximize().map_err(|e| e.to_string())?;
    } else {
        window.maximize().map_err(|e| e.to_string())?;
    }
    Ok(!max)
}

#[tauri::command]
pub fn window_is_maximized(window: tauri::WebviewWindow) -> Result<bool, String> {
    window.is_maximized().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn window_close(window: tauri::WebviewWindow) -> Result<(), String> {
    window.close().map_err(|e| e.to_string())
}

/// 主窗口的「关闭」按钮：最小化到托盘而不是退出（退出走托盘菜单或 `quit_app`）。
#[tauri::command]
pub fn window_hide_main(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        w.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// 在标题栏按下鼠标时交给系统拖动窗口（比纯前端模拟拖动更跟手，也支持多显示器）。
#[tauri::command]
pub fn window_start_drag(window: tauri::WebviewWindow) -> Result<(), String> {
    window.start_dragging().map_err(|e| e.to_string())
}
