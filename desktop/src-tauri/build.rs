// （2026-12-19 04:00）Tauri v2 构建脚本：生成权限上下文与编译期配置。
// （2026-12-19 17:20）显式监听图标目录：tauri-build 不会为 icons/*.ico 发 rerun-if-changed，
// 换 Logo 后 resource.lib（exe 图标 + 默认窗口图标）会沿用旧缓存，这里补上。
fn main() {
    println!("cargo:rerun-if-changed=icons");
    println!("cargo:rerun-if-changed=icons/icon.ico");
    tauri_build::build();
}
