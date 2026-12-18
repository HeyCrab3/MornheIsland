// （2026-12-19 04:10）本地数据目录（%LOCALAPPDATA%\com.mornheisland.board，以 Tauri app_local_data_dir 为准）。
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Clone)]
pub struct AppPaths {
    pub root: PathBuf,
}

impl AppPaths {
    pub fn from_app(app: &AppHandle) -> Self {
        let root = app.path().app_local_data_dir().unwrap_or_else(|_| {
            let base = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".into());
            PathBuf::from(base).join("com.mornheisland.board")
        });
        let p = Self { root };
        p.ensure();
        p
    }
    pub fn ensure(&self) {
        let _ = fs::create_dir_all(self.state_dir());
        let _ = fs::create_dir_all(self.cache_dir());
        let _ = fs::create_dir_all(self.assets_dir());
        let _ = fs::create_dir_all(self.logs_dir());
    }
    pub fn state_dir(&self) -> PathBuf {
        self.root.join("state")
    }
    pub fn state_file(&self) -> PathBuf {
        self.state_dir().join("state.json")
    }
    pub fn token_fallback(&self) -> PathBuf {
        self.state_dir().join("token.fallback")
    }
    pub fn cache_dir(&self) -> PathBuf {
        self.root.join("cache")
    }
    pub fn cache_file(&self, kind: &str) -> PathBuf {
        self.cache_dir().join(format!("{kind}.json"))
    }
    pub fn assets_dir(&self) -> PathBuf {
        self.cache_dir().join("assets")
    }
    pub fn assets_index(&self) -> PathBuf {
        self.assets_dir().join("index.json")
    }
    pub fn logs_dir(&self) -> PathBuf {
        self.root.join("logs")
    }
    pub fn log_file(&self) -> PathBuf {
        self.logs_dir().join("board.log")
    }
    pub fn local_settings(&self) -> PathBuf {
        self.root.join("local-settings.json")
    }
    pub fn maintenance_flag(&self) -> PathBuf {
        self.root.join("maintenance.flag")
    }
    pub fn heartbeat_file(&self) -> PathBuf {
        self.state_dir().join("heartbeat.json")
    }
}
