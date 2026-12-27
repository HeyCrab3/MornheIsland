// （2026-12-26 20:15）快捷应用发现与图标：
//  - list_shortcut_apps：枚举「开始菜单（当前用户 / 所有用户）」与「桌面（当前用户 / 公共）」里的 .lnk / .url，
//    返回名称、目标、来源与 32px 图标（PNG data URL）。
//  - shortcut_icon：给任意单条捷径取图标 —— 网页走 favicon（先抓 HTML 里的 <link rel=icon>，再退 /favicon.ico），
//    应用/文件/文件夹走 Shell 图标（SHGetFileInfoW）。
// 设计取舍：.lnk 不解析成真实目标，直接以 .lnk 路径作为 target 交给 Shell 启动/取图标（免 COM，也免参数编码问题）。
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone)]
pub struct ShortcutApp {
    pub name: String,
    pub target: String,
    pub args: String,
    pub kind: String,
    pub icon: String,
    pub source: String,
}

/// 从开始菜单 / 桌面枚举可选应用（阻塞扫描放到 blocking 线程里）。
#[tauri::command]
pub async fn list_shortcut_apps() -> Result<Vec<ShortcutApp>, String> {
    // （2026-12-26 20:50）只做目录枚举（不取图标）；图标改由前端逐条调用 `shortcut_icon` 补
    tauri::async_runtime::spawn_blocking(discover_apps)
        .await
        .map_err(|e| e.to_string())
}

/// 单条捷径取图标：网页 → favicon；其余 → Shell 图标。
#[tauri::command]
pub async fn shortcut_icon(kind: String, target: String) -> Result<String, String> {
    let t = target.trim().to_string();
    if t.is_empty() {
        return Err("目标为空".into());
    }
    let lower = t.to_ascii_lowercase();
    let is_url = kind == "url" || lower.starts_with("http://") || lower.starts_with("https://");
    if is_url {
        fetch_favicon(&t).await
    } else {
        tauri::async_runtime::spawn_blocking(move || icon_for_path(&t))
            .await
            .map_err(|e| e.to_string())?
    }
}

// ───────────── 发现 ─────────────

fn env_dir(name: &str) -> Option<PathBuf> {
    std::env::var_os(name)
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
}

fn collect(dir: &Path, out: &mut Vec<PathBuf>, depth: u32) {
    if depth > 5 || out.len() > 2000 {
        return;
    }
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for ent in rd.flatten() {
        let p = ent.path();
        let Ok(ft) = ent.file_type() else { continue };
        if ft.is_dir() {
            collect(&p, out, depth + 1);
        } else if ft.is_file() || ft.is_symlink() {
            let ext = p
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if ext == "lnk" || ext == "url" {
                out.push(p);
            }
        }
    }
}

fn is_junk(lower: &str) -> bool {
    const BAD: [&str; 16] = [
        "uninstall",
        "卸载",
        "readme",
        "帮助",
        "help",
        "说明",
        "更新",
        "update",
        "官网",
        "website",
        "访问",
        "主页",
        "homepage",
        "文档",
        "documentation",
        "license",
    ];
    BAD.iter().any(|b| lower.contains(b))
}

fn clean_app_name(stem: &str) -> String {
    let mut name = stem.trim().to_string();
    for suffix in [" - 快捷方式", " - Shortcut", "快捷方式", " - 快捷方式 (2)"] {
        if let Some(stripped) = name.strip_suffix(suffix) {
            name = stripped.trim().to_string();
        }
    }
    name
}

/// .url 文件可能是 ANSI 也可能是 UTF-16LE（带 BOM），先按 BOM 读文本。
fn read_text_lossy(p: &Path) -> Option<String> {
    let bytes = std::fs::read(p).ok()?;
    if bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE {
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        Some(String::from_utf16_lossy(&units))
    } else {
        Some(String::from_utf8_lossy(&bytes).to_string())
    }
}

fn parse_url_file(p: &Path) -> Option<String> {
    let txt = read_text_lossy(p)?;
    for line in txt.lines() {
        let line = line.trim();
        let rest = line
            .strip_prefix("URL=")
            .or_else(|| line.strip_prefix("url="));
        if let Some(rest) = rest {
            let u = rest.trim().trim_matches('"').to_string();
            let l = u.to_ascii_lowercase();
            if l.starts_with("http://") || l.starts_with("https://") {
                return Some(u);
            }
        }
    }
    None
}

fn discover_apps() -> Vec<ShortcutApp> {
    let mut out: Vec<ShortcutApp> = Vec::new();
    let mut seen: std::collections::HashSet<String> = Default::default();
    let sources: Vec<(&str, Option<PathBuf>)> = vec![
        (
            "startmenu-user",
            env_dir("APPDATA").map(|p| p.join("Microsoft\\Windows\\Start Menu\\Programs")),
        ),
        (
            "startmenu-all",
            env_dir("ProgramData").map(|p| p.join("Microsoft\\Windows\\Start Menu\\Programs")),
        ),
        ("desktop-user", env_dir("USERPROFILE").map(|p| p.join("Desktop"))),
        ("desktop-all", env_dir("PUBLIC").map(|p| p.join("Desktop"))),
    ];
    for (source, dir) in sources {
        let Some(dir) = dir else { continue };
        let mut files: Vec<PathBuf> = Vec::new();
        collect(&dir, &mut files, 0);
        files.sort_by_key(|p| p.to_string_lossy().to_lowercase());
        let mut rows: Vec<ShortcutApp> = Vec::new();
        for f in files {
            let ext = f
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            let stem = f.file_stem().and_then(|s| s.to_str()).unwrap_or("");
            let name = clean_app_name(stem);
            if name.is_empty() {
                continue;
            }
            let lower = name.to_lowercase();
            if is_junk(&lower) {
                continue;
            }
            // （2026-12-26 20:50）枚举阶段不取图标：只读名字/路径，数百个快捷方式也能立刻出列表
            let (kind, target, icon) = if ext == "url" {
                let Some(u) = parse_url_file(&f) else { continue };
                ("url".to_string(), u, String::new())
            } else {
                let t = f.to_string_lossy().to_string();
                ("app".to_string(), t, String::new())
            };
            let key = format!("{}|{}", name.to_lowercase(), target.to_lowercase());
            if !seen.insert(key) {
                continue;
            }
            rows.push(ShortcutApp {
                name,
                target,
                args: String::new(),
                kind,
                icon,
                source: source.to_string(),
            });
        }
        rows.sort_by_key(|r| r.name.to_lowercase());
        out.extend(rows);
    }
    out
}

// ───────────── 图标 ─────────────

fn icon_for_path(path: &str) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        match shell_icon_data_url(path) {
            Some(d) => Ok(d),
            None => Err("未能获取图标".into()),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("仅支持 Windows".into())
    }
}

/// 用 Shell 的 SHGetFileInfoW 取 32px 大图标并转 PNG data URL（任意存在的文件 / 快捷方式 / 文件夹）。
#[cfg(target_os = "windows")]
pub fn shell_icon_data_url(path: &str) -> Option<String> {
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_NORMAL;
    use windows::Win32::UI::Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON};
    use windows::Win32::UI::WindowsAndMessaging::DestroyIcon;

    let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
    let mut shfi = SHFILEINFOW::default();
    let ok = unsafe {
        SHGetFileInfoW(
            PCWSTR(wide.as_ptr()),
            FILE_ATTRIBUTE_NORMAL,
            Some(&mut shfi),
            std::mem::size_of::<SHFILEINFOW>() as u32,
            SHGFI_ICON | SHGFI_LARGEICON,
        )
    };
    if ok == 0 || shfi.hIcon.0.is_null() {
        return None;
    }
    let png = unsafe { hicon_to_png(shfi.hIcon) };
    unsafe {
        let _ = DestroyIcon(shfi.hIcon);
    }
    png.map(|b| format!("data:image/png;base64,{}", encode_b64(&b)))
}

fn encode_b64(bytes: &[u8]) -> String {
    use base64::Engine as _;
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

#[cfg(target_os = "windows")]
unsafe fn hicon_to_png(hicon: windows::Win32::UI::WindowsAndMessaging::HICON) -> Option<Vec<u8>> {
    use windows::Win32::Graphics::Gdi::{
        DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HGDIOBJ,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetIconInfo, ICONINFO};

    let mut ii = ICONINFO::default();
    if GetIconInfo(hicon, &mut ii).is_err() {
        return None;
    }
    let res = (|| -> Option<Vec<u8>> {
        if ii.hbmColor.0.is_null() {
            return None;
        }
        let mut bm = BITMAP::default();
        let got = GetObjectW(
            HGDIOBJ(ii.hbmColor.0),
            std::mem::size_of::<BITMAP>() as i32,
            Some(&mut bm as *mut _ as *mut core::ffi::c_void),
        );
        if got == 0 || bm.bmWidth <= 0 || bm.bmHeight == 0 {
            return None;
        }
        let w = bm.bmWidth;
        let h = bm.bmHeight.abs();
        let hdc = GetDC(None);
        let mut bmi = BITMAPINFO::default();
        bmi.bmiHeader = BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            biHeight: -h,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        };
        let mut buf = vec![0u8; (w as usize) * (h as usize) * 4];
        let lines = GetDIBits(
            hdc,
            ii.hbmColor,
            0,
            h as u32,
            Some(buf.as_mut_ptr() as *mut core::ffi::c_void),
            &mut bmi,
            DIB_RGB_COLORS,
        );
        ReleaseDC(None, hdc);
        if lines == 0 {
            return None;
        }
        // GDI 32bpp DIB 是 BGRA；个别老图标 alpha 全 0（用 mask），此时按不透明处理。
        let mut rgba = vec![0u8; buf.len()];
        let mut any_alpha = false;
        for i in (0..buf.len()).step_by(4) {
            rgba[i] = buf[i + 2];
            rgba[i + 1] = buf[i + 1];
            rgba[i + 2] = buf[i];
            rgba[i + 3] = buf[i + 3];
            if buf[i + 3] != 0 {
                any_alpha = true;
            }
        }
        if !any_alpha {
            for i in (0..rgba.len()).step_by(4) {
                rgba[i + 3] = 255;
            }
        }
        encode_png(w as u32, h as u32, &rgba)
    })();
    if !ii.hbmColor.0.is_null() {
        let _ = DeleteObject(HGDIOBJ(ii.hbmColor.0));
    }
    if !ii.hbmMask.0.is_null() {
        let _ = DeleteObject(HGDIOBJ(ii.hbmMask.0));
    }
    res
}

fn encode_png(w: u32, h: u32, rgba: &[u8]) -> Option<Vec<u8>> {
    let mut out: Vec<u8> = Vec::new();
    {
        let mut enc = png::Encoder::new(&mut out, w, h);
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        let mut writer = enc.write_header().ok()?;
        writer.write_image_data(rgba).ok()?;
    }
    Some(out)
}

// ───────────── favicon ─────────────

fn guess_mime(b: &[u8]) -> &'static str {
    if b.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
        "image/png"
    } else if b.starts_with(&[0xFF, 0xD8]) {
        "image/jpeg"
    } else if b.starts_with(b"GIF8") {
        "image/gif"
    } else if b.len() > 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        "image/webp"
    } else if b.starts_with(&[0, 0, 1, 0]) || b.starts_with(&[0, 0, 2, 0]) {
        "image/x-icon"
    } else if b.starts_with(b"<svg") || b.starts_with(b"<?xml") || b.windows(4).any(|w| w == b"<svg") {
        "image/svg+xml"
    } else {
        ""
    }
}

/// 从 HTML 的 <link …> 标签里挑出带 href 且 rel 含 "icon" 的地址。
fn icon_hrefs(html: &str) -> Vec<String> {
    let lower = html.to_ascii_lowercase();
    let mut out: Vec<String> = Vec::new();
    let mut idx = 0usize;
    while let Some(p) = lower[idx..].find("<link") {
        let start = idx + p;
        let Some(rel_end) = lower[start..].find('>') else { break };
        let end = start + rel_end;
        let tag = &html[start..end];
        let tag_l = &lower[start..end];
        idx = end + 1;
        if !tag_l.contains("icon") || !tag_l.contains("href") {
            continue;
        }
        // 不想要 mask-icon / shortcut icon 也 fine；只要 href
        if let Some(href) = attr_value(tag, "href") {
            let h = href.replace("&amp;", "&").trim().to_string();
            if !h.is_empty() && !h.starts_with("data:") && !out.contains(&h) {
                out.push(h);
            }
        }
    }
    out
}

fn attr_value(tag: &str, name: &str) -> Option<String> {
    let lower = tag.to_ascii_lowercase();
    let mut from = 0usize;
    while let Some(p) = lower[from..].find(name) {
        let i = from + p;
        from = i + name.len();
        let prev = lower[..i].chars().last();
        if !matches!(prev, Some(' ') | Some('\t') | Some('\n') | Some('\r') | None) {
            continue;
        }
        let rest = tag[from..].trim_start();
        if let Some(after_eq) = rest.strip_prefix('=') {
            let v = after_eq.trim_start();
            let q = v.chars().next()?;
            if q == '"' || q == '\'' {
                let close = v[1..].find(q)?;
                return Some(v[1..1 + close].to_string());
            } else {
                let e = v
                    .find(|c: char| c.is_whitespace() || c == '>' || c == '/')
                    .unwrap_or(v.len());
                return Some(v[..e].to_string());
            }
        }
    }
    None
}

async fn fetch_favicon(url: &str) -> Result<String, String> {
    let parsed = reqwest::Url::parse(url).map_err(|e| format!("链接格式不对：{e}"))?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("仅支持 http/https 链接".into());
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(7))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) MornheIslandBoard/0.0.2")
        .build()
        .map_err(|e| e.to_string())?;
    let mut cands: Vec<String> = Vec::new();
    if let Ok(resp) = client.get(parsed.clone()).send().await {
        if resp.status().is_success() {
            let text = resp.text().await.unwrap_or_default();
            let head: String = text.chars().take(200_000).collect();
            for href in icon_hrefs(&head) {
                if let Ok(u) = parsed.join(&href) {
                    if (u.scheme() == "http" || u.scheme() == "https") && !cands.contains(&u.to_string()) {
                        cands.push(u.to_string());
                    }
                }
            }
        }
    }
    if let Some(host) = parsed.host_str() {
        let origin = format!(
            "{}://{}{}",
            parsed.scheme(),
            host,
            parsed.port().map(|p| format!(":{p}")).unwrap_or_default()
        );
        let f = format!("{origin}/favicon.ico");
        if !cands.contains(&f) {
            cands.push(f);
        }
    }
    for c in cands.into_iter().take(6) {
        let Ok(r) = client.get(&c).send().await else { continue };
        if !r.status().is_success() {
            continue;
        }
        let Ok(b) = r.bytes().await else { continue };
        if b.len() < 8 || b.len() > 400_000 {
            continue;
        }
        let mime = guess_mime(&b);
        if mime.is_empty() {
            continue;
        }
        return Ok(format!("data:{};base64,{}", mime, encode_b64(&b)));
    }
    Err("没找到网站图标".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hrefs_and_attr() {
        let html = r#"<head><link rel="stylesheet" href="/a.css"><link rel="shortcut icon" href="/fav.png"><link rel="apple-touch-icon" href='https://x.test/i.png?a=1&amp;b=2'></head>"#;
        let v = icon_hrefs(html);
        assert_eq!(v.len(), 2);
        assert_eq!(v[0], "/fav.png");
        assert_eq!(v[1], "https://x.test/i.png?a=1&b=2");
    }

    #[test]
    fn mime_sniff() {
        assert_eq!(guess_mime(&[0x89, 0x50, 0x4E, 0x47, 0, 0]), "image/png");
        assert_eq!(guess_mime(&[0, 0, 1, 0, 1, 2, 3, 4]), "image/x-icon");
        assert_eq!(guess_mime(b"<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>"), "image/svg+xml");
        assert_eq!(guess_mime(b"not an image at all"), "");
    }

    #[test]
    fn clean_names() {
        assert_eq!(clean_app_name("微信 - 快捷方式"), "微信");
        assert_eq!(clean_app_name("Google Chrome - Shortcut"), "Google Chrome");
        assert!(is_junk("uninstall foo"));
        assert!(!is_junk("wechat"));
    }
}
