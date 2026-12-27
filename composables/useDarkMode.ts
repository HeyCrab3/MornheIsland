/**
 * 暗色模式。
 * 用法: const { isDark, toggle } = useDarkMode()
 *
 * （2026-12-26 23:58）修正：之前每个调用方（default 布局 / 顶栏 / 侧栏 / 登录页）各持一个
 * 独立 ref，只有被点击的那个会翻转——于是顶栏与侧栏的太阳/月亮图标、页面水印颜色互相不同步。
 * 改用 Nuxt 的 useState 共享同一份状态（SSR 下按请求隔离，不会串），并只由首个挂载的实例
 * 读取 localStorage 初始化，避免多处 onMounted 重复写。
 */
export function useDarkMode() {
  const isDark = useState<boolean>("mi-dark-mode", () => false);

  function apply() {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("dark", isDark.value);
  }

  function persist() {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem("mi-dark-mode", isDark.value ? "1" : "0");
  }

  onMounted(() => {
    if (inited) return;
    inited = true;
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem("mi-dark-mode") : null;
    if (saved === "1") {
      isDark.value = true;
    } else if (saved === null) {
      // 首次访问，跟随系统
      isDark.value = window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
    apply();
  });

  watch(isDark, () => {
    apply();
    persist();
  });

  const toggle = () => {
    isDark.value = !isDark.value;
  };

  return { isDark, toggle };
}

// 只在客户端首次挂载时初始化一次；模块级变量在浏览器里是单例，SSR 阶段不会走到（onMounted 不执行）。
let inited = false;
