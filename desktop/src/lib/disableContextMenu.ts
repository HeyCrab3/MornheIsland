// （2026-12-19 21:40）屏蔽看板 / 设置窗口的浏览器默认右键菜单（WebView2 的 context menu）。
// 捕获阶段拦截，不影响 antdv 控件自身的点击 / 选择行为；文本框里的右键菜单也一并屏蔽。
export function disableContextMenu(): void {
  if (typeof document === "undefined") return;
  document.addEventListener(
    "contextmenu",
    (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    },
    { capture: true },
  );
}
