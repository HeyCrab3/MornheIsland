// （2026-12-19 04:20）设备令牌存储：Windows 凭据管理器（keyring），失败时回退到本地文件（仅容错，正常走凭据管理器）。
use crate::paths::AppPaths;
use keyring::Entry;
use std::fs;

const SERVICE: &str = "MornheIsland Board";
const ACCOUNT: &str = "board-device-token";

fn entry() -> Result<Entry, String> {
    Entry::new(SERVICE, ACCOUNT).map_err(|e| e.to_string())
}

pub fn load_token(p: &AppPaths) -> Option<String> {
    if let Ok(e) = entry() {
        if let Ok(t) = e.get_password() {
            if !t.trim().is_empty() {
                return Some(t);
            }
        }
    }
    fs::read_to_string(p.token_fallback())
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

pub fn save_token(p: &AppPaths, token: &str) -> Result<(), String> {
    let r = entry().and_then(|e| e.set_password(token).map_err(|e| e.to_string()));
    match r {
        Ok(()) => {
            let _ = fs::remove_file(p.token_fallback());
            Ok(())
        }
        Err(e) => {
            // 凭据管理器不可用（部分精简系统/非 Windows）：退回本地文件，并在日志里记录，不阻断绑定。
            crate::cache::append_log(p, "warn", &format!("凭据管理器写入失败，回退本地文件：{e}"));
            crate::cache::atomic_write(&p.token_fallback(), token.as_bytes())
        }
    }
}

pub fn clear_token(p: &AppPaths) {
    if let Ok(e) = entry() {
        let _ = e.delete_credential();
    }
    let _ = fs::remove_file(p.token_fallback());
}
