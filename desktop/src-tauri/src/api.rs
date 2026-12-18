// （2026-12-19 04:25）HTTP 客户端：pair / sync / 天气 / 壁纸资源缓存。全部在 Rust 侧发请求，WebView 不直接跨域。
use crate::paths::AppPaths;
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::time::Duration;

#[derive(Debug, Clone, Serialize)]
pub struct ApiErr {
    pub status: u16,
    pub error: String,
    pub msg: String,
}

impl ApiErr {
    pub fn net(e: impl std::fmt::Display) -> Self {
        Self {
            status: 0,
            error: "network".into(),
            msg: e.to_string(),
        }
    }
    pub fn bad(status: u16, error: &str, msg: &str) -> Self {
        Self {
            status,
            error: error.into(),
            msg: msg.into(),
        }
    }
}

pub const DEFAULT_API_BASE: &str = "https://mornheisland.heycrab.xyz/api";

/// API 根：本地设置 apiBaseUrl（开发可指向 http://127.0.0.1:7000）→ 环境变量 → 生产默认。
/// 以 `/api` 结尾表示 `/api/v1/board/*` 反代别名；不带 `/api` 时同样可用（/v1/board/* 直连）。
pub fn api_base_from(ls: &Value) -> String {
    if let Some(v) = ls.get("apiBaseUrl").and_then(|v| v.as_str()) {
        let t = v.trim().trim_end_matches('/');
        if !t.is_empty() {
            return t.to_string();
        }
    }
    if let Ok(v) = std::env::var("MI_BOARD_API_BASE") {
        let t = v.trim().trim_end_matches('/');
        if !t.is_empty() {
            return t.to_string();
        }
    }
    DEFAULT_API_BASE.to_string()
}

pub fn api_base(p: &AppPaths) -> String {
    let ls = crate::cache::read_json(&p.local_settings()).unwrap_or(Value::Null);
    api_base_from(&ls)
}

/// 站点 origin：apiBase 去掉尾部 `/api`。
pub fn origin_of(base: &str) -> String {
    let b = base.trim_end_matches('/');
    b.strip_suffix("/api").unwrap_or(b).trim_end_matches('/').to_string()
}

fn client_for(timeout_secs: u64) -> Result<reqwest::Client, ApiErr> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .connect_timeout(Duration::from_secs(5))
        .user_agent(format!("MornheIslandBoard/{}", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(ApiErr::net)
}

async fn parse(resp: reqwest::Response) -> Result<Value, ApiErr> {
    let status = resp.status().as_u16();
    let text = resp.text().await.map_err(ApiErr::net)?;
    let val: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    if (200..300).contains(&status) {
        if val.is_null() {
            return Err(ApiErr::bad(status, "bad_response", "服务器返回了无法解析的内容"));
        }
        // （2026-12-19 08:02）业务错误可能以 HTTP 200 + {code:4xx, msg} 返回：express-jwt 的 UnauthorizedError
        // 就是 res.json({code:401,msg:'请先登录'})。旧服务端没有看板路由时也会走到这里——之前被当成功，
        // 配对因此误报「pair 成功」再在 WebView 里拿不到 deviceToken 而显示「绑定失败」。
        if let Some(code) = val.get("code").and_then(|v| v.as_i64()) {
            if code != 0 && code != 200 {
                let err = val
                    .get("error")
                    .and_then(|v| v.as_str())
                    .unwrap_or("request_failed")
                    .to_string();
                let msg = val
                    .get("msg")
                    .or_else(|| val.get("message"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("服务器返回了错误")
                    .to_string();
                let st = if (100..600).contains(&code) { code as u16 } else { status };
                return Err(ApiErr { status: st, error: err, msg });
            }
        }
        return Ok(val);
    }
    let err = val
        .get("error")
        .and_then(|v| v.as_str())
        .unwrap_or("request_failed")
        .to_string();
    let msg = val
        .get("msg")
        .or_else(|| val.get("message"))
        .and_then(|v| v.as_str())
        .unwrap_or("请求失败，请稍后再试")
        .to_string();
    Err(ApiErr {
        status,
        error: err,
        msg,
    })
}

/// 配对：POST {base}/v1/board/pair（公开，凭一次性配对码）。
pub async fn board_pair(p: &AppPaths, body: Value) -> Result<Value, ApiErr> {
    let base = api_base(p);
    let c = client_for(20)?;
    let resp = c
        .post(format!("{base}/v1/board/pair"))
        .json(&body)
        .send()
        .await
        .map_err(ApiErr::net)?;
    parse(resp).await
}

/// 同步：POST {base}/v1/board/sync（Bearer 设备令牌）。
pub async fn board_sync(p: &AppPaths, token: &str, body: Value) -> Result<Value, ApiErr> {
    let base = api_base(p);
    let c = client_for(12)?;
    let resp = c
        .post(format!("{base}/v1/board/sync"))
        .bearer_auth(token)
        .json(&body)
        .send()
        .await
        .map_err(ApiErr::net)?;
    parse(resp).await
}

/// 天气：GET {origin}/api/v1/public/weather.json?location=...（公开端点）。
pub async fn fetch_weather(p: &AppPaths, location: &str) -> Result<Value, ApiErr> {
    let base = api_base(p);
    let origin = origin_of(&base);
    let c = client_for(10)?;
    let mut url = format!("{origin}/api/v1/public/weather.json");
    let loc = location.trim();
    if !loc.is_empty() {
        url = format!("{url}?location={}", urlencoding(loc));
    }
    let resp = c.get(url).send().await.map_err(ApiErr::net)?;
    parse(resp).await
}

fn urlencoding(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(bytes);
    hex::encode(h.finalize())
}

fn ext_for(content_type: &str) -> &'static str {
    let ct = content_type.to_ascii_lowercase();
    if ct.contains("png") {
        "png"
    } else if ct.contains("webp") {
        "webp"
    } else if ct.contains("gif") {
        "gif"
    } else if ct.contains("svg") {
        "svg"
    } else {
        "jpg"
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct CachedAsset {
    pub path: String,
    pub hash: String,
    pub content_type: String,
    pub size: usize,
}

/// 下载壁纸并按 sha256 缓存到 cache/assets/<sha256>.<ext>（≤8 MB、只接受 image/*）。
pub async fn cache_asset(p: &AppPaths, url: &str) -> Result<CachedAsset, ApiErr> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err(ApiErr::bad(400, "bad_url", "壁纸地址无效"));
    }
    let c = client_for(15)?;
    let resp = c.get(url).send().await.map_err(ApiErr::net)?;
    let status = resp.status().as_u16();
    if !(200..300).contains(&status) {
        return Err(ApiErr::bad(status, "asset_fetch_failed", "壁纸下载失败"));
    }
    let ct = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    if !ct.to_ascii_lowercase().starts_with("image/") {
        return Err(ApiErr::bad(415, "asset_not_image", "壁纸地址返回的不是图片"));
    }
    if let Some(len) = resp.content_length() {
        if len > 8 * 1024 * 1024 {
            return Err(ApiErr::bad(413, "asset_too_large", "壁纸超过 8 MB"));
        }
    }
    let bytes = resp.bytes().await.map_err(ApiErr::net)?;
    if bytes.len() > 8 * 1024 * 1024 {
        return Err(ApiErr::bad(413, "asset_too_large", "壁纸超过 8 MB"));
    }
    let hash = sha256_hex(&bytes);
    let ext = ext_for(&ct);
    let dir = p.assets_dir();
    let _ = std::fs::create_dir_all(&dir);
    let target = dir.join(format!("{hash}.{ext}"));
    if !target.exists() {
        crate::cache::atomic_write(&target, &bytes).map_err(|e| ApiErr::net(e))?;
    }
    // 记录 assets/index.json（失败不影响显示）
    let mut index = crate::cache::read_json(&p.assets_index()).unwrap_or(Value::Array(vec![]));
    let arr = index.as_array_mut();
    if let Some(list) = arr {
        list.retain(|x| x.get("hash").and_then(|v| v.as_str()) != Some(hash.as_str()));
        list.push(serde_json::json!({
            "hash": hash, "url": url, "contentType": ct, "size": bytes.len(), "fetchedAt": crate::cache::now_iso()
        }));
        if list.len() > 24 {
            let drop_n = list.len() - 24;
            list.drain(0..drop_n);
        }
        if let Ok(s) = serde_json::to_vec(&Value::Array(list.clone())) {
            let _ = crate::cache::atomic_write(&p.assets_index(), &s);
        }
    }
    Ok(CachedAsset {
        path: target.to_string_lossy().to_string(),
        hash,
        content_type: ct,
        size: bytes.len(),
    })
}

/// 清理 assets 目录中不在保留集合里的旧文件（当前配置引用 + 最近 3 张历史）。
pub fn cleanup_assets(p: &AppPaths, keep: Vec<String>) -> Result<usize, String> {
    let keep: std::collections::HashSet<String> = keep.into_iter().collect();
    let mut removed = 0usize;
    if let Ok(rd) = std::fs::read_dir(p.assets_dir()) {
        for ent in rd.flatten() {
            let name = ent.file_name().to_string_lossy().to_string();
            if name == "index.json" || name.ends_with(".bak") {
                continue;
            }
            let stem = name.split('.').next().unwrap_or("").to_string();
            if !keep.contains(&stem) {
                if std::fs::remove_file(ent.path()).is_ok() {
                    removed += 1;
                }
            }
        }
    }
    Ok(removed)
}
