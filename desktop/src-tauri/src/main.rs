// （2026-12-19 04:50）Windows 发布构建隐藏控制台窗口；入口转发到 lib::run。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    mornheisland_board_lib::run()
}
