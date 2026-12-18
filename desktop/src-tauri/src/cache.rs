// （2026-12-19 04:15）原子写缓存 + `.bak` 回退 + 滚动日志（§8.2）。
use crate::paths::AppPaths;
use std::fs::{self, File};
use std::io::Write;
use std::time::{SystemTime, UNIX_EPOCH};

/// 当前 UTC 时间（ISO-8601，毫秒精度省略）；不依赖 chrono。
pub fn now_iso() -> String {
    let dur = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs = dur.as_secs();
    let days = (secs / 86400) as i64;
    let rem = secs % 86400;
    let (y, m, d) = civil_from_days(days);
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        y,
        m,
        d,
        rem / 3600,
        (rem % 3600) / 60,
        rem % 60
    )
}

fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = (if mp < 10 { mp + 3 } else { mp - 9 }) as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

fn backup_path(path: &std::path::Path) -> std::path::PathBuf {
    let name = path.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    path.with_file_name(format!("{name}.bak"))
}

/// 通用原子写：写 tmp → fsync → rename 覆盖。用于非 JSON 文件（日志、token 备份等）。
pub fn atomic_write(path: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path.parent().ok_or_else(|| "no parent dir".to_string())?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let tmp = path.with_file_name(format!(
        "{}.tmp-{}",
        path.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default(),
        std::process::id()
    ));
    {
        let mut f = File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(bytes).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

/// JSON 文件原子写：仅当现有 target 是合法 JSON 时才把它轮换为 `.bak`（坏数据绝不覆盖最后有效数据）。
pub fn atomic_write_json(path: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
    if let Ok(old) = fs::read(path) {
        if serde_json::from_slice::<serde_json::Value>(&old).is_ok() {
            let _ = atomic_write(&backup_path(path), &old);
        }
    }
    atomic_write(path, bytes)
}

/// 读取 target；损坏（非合法 JSON）时回退 `.bak`。返回 (原文, 是否来自备份)。
pub fn read_with_backup(path: &std::path::Path) -> Option<(String, bool)> {
    if let Ok(text) = fs::read_to_string(path) {
        if serde_json::from_str::<serde_json::Value>(&text).is_ok() {
            return Some((text, false));
        }
    }
    let bak = backup_path(path);
    if let Ok(text) = fs::read_to_string(&bak) {
        if serde_json::from_str::<serde_json::Value>(&text).is_ok() {
            return Some((text, true));
        }
    }
    None
}

pub fn read_json(path: &std::path::Path) -> Option<serde_json::Value> {
    read_with_backup(path).and_then(|(t, _)| serde_json::from_str(&t).ok())
}

/// 追加日志：logs/board.log，超过 2 MB 轮换为 board.1.log。
pub fn append_log(p: &AppPaths, level: &str, message: &str) {
    let _ = fs::create_dir_all(p.logs_dir());
    let file = p.log_file();
    if let Ok(meta) = fs::metadata(&file) {
        if meta.len() > 2 * 1024 * 1024 {
            let old = p.logs_dir().join("board.1.log");
            let _ = fs::remove_file(&old);
            let _ = fs::rename(&file, &old);
        }
    }
    let line = format!("[{}] [{}] {}\n", now_iso(), level, message.replace('\n', " "));
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(&file) {
        let _ = f.write_all(line.as_bytes());
    }
}
