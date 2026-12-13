// （2026-12-05 18:58）外观偏好：壁纸 / 高斯模糊强度 / 容器不透明度。
// 只存在 localStorage —— 教室机器基本一人一机，不值得为此加后端字段；
// 以后要跨设备同步再补一个 PUT /v1/user/prefs 即可，这里是唯一入口。
import { effectScope, getCurrentInstance, onMounted, reactive, watch } from "vue";

export interface UiPrefs {
  wallpaper: string | null;
  /** 0–20（px）。0 等于关掉模糊 */
  blur: number;
  /** 0.6–1。下限 0.6 是为了保证正文对比度，不让人把容器拖成几乎透明 */
  opacity: number;
  /** （2026-12-05 19:58）液态玻璃：在毛玻璃上再叠加饱和度提升与掠射高光。
   *  只有设了壁纸时才看得出效果，纯色底上允许开但视觉差异很小。 */
  liquid: boolean;
}

const KEY = "mi-ui-prefs-v1";
const MIN_OPACITY = 0.6;

const prefs = reactive<UiPrefs>({ wallpaper: null, blur: 8, opacity: 0.85, liquid: false });
let loaded = false;
let watched = false;

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<UiPrefs>;
    if (typeof saved.wallpaper === "string") prefs.wallpaper = saved.wallpaper;
    if (typeof saved.blur === "number") prefs.blur = clamp(Math.round(saved.blur), 0, 20);
    if (typeof saved.opacity === "number") prefs.opacity = clamp(saved.opacity, MIN_OPACITY, 1);
    if (typeof saved.liquid === "boolean") prefs.liquid = saved.liquid;
  } catch {
    /* 隐私模式下读不到就用默认值 */
  }
}

function save(): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
    return true;
  } catch {
    // 配额爆了（壁纸太大）：本次会话仍然生效，但刷新后会丢。
    // 返回 false 让调用方有机会提示用户，而不是无声无息地丢设置。
    return false;
  }
}

/** 把偏好落到 CSS 变量上；没有壁纸时强制不透明 + 不模糊，视觉回到改造前。
 *  （2026-12-05 21:55）液态玻璃的加成也走变量：
 *  这样即使 .mi-liquid 类因为任何原因没挂上，模糊与饱和度依然生效。 */
function apply() {
  if (!import.meta.client) return;
  const el = document.documentElement;
  const on = !!prefs.wallpaper;
  const glass = on && !!prefs.liquid;
  // 开了液态玻璃但把模糊拉到 0 时给个下限，否则「玻璃」只剩一层白
  const base = glass ? Math.max(prefs.blur, 10) : prefs.blur;
  el.style.setProperty("--mi-surface-alpha", on ? String(prefs.opacity) : "1");
  el.style.setProperty("--mi-surface-blur", on ? `${base}px` : "0px");
  // （2026-12-05 23:05）顶栏单独一套变量：不再依赖 .mi-wall / .mi-surface 这些类是否挂上，
  // 完全由 JS 变量决定「有没有背景、要不要模糊」。没有壁纸时 alpha=0 即透明。
  el.style.setProperty("--mi-topbar-alpha", on ? String(Math.max(0.72, prefs.opacity)) : "0");
  el.style.setProperty("--mi-topbar-blur", on ? `${base}px` : "0px");
  el.style.setProperty("--mi-liquid-extra", glass ? "12px" : "0px");
  el.style.setProperty("--mi-liquid-sat", glass ? "220%" : "100%");
  el.style.setProperty("--mi-liquid-bright", glass ? "1.12" : "1");
}

function init() {
  if (!import.meta.client || loaded) return;
  loaded = true;
  load();
  apply();
}

export function useUiPrefs() {
  // （2026-12-12 16:49）不能在 setup() 同步读 localStorage：
  // SSR 时 prefs 是默认值（无壁纸/无液态玻璃），若在客户端水合前同步改写 prefs，
  // 会导致水合阶段 class/style mismatch，Vue 不会将 mi-glass / mi-liquid / pageStyle 补丁到 DOM；
  // 延后到 onMounted（水合完成后）再加载，才能触发正常响应式 diff 更新真实 DOM。
  if (import.meta.client && !loaded) {
    if (getCurrentInstance()) {
      onMounted(init);
    } else {
      init();
    }
  }

  function update(patch: Partial<UiPrefs>) {
    if (patch.blur !== undefined) prefs.blur = clamp(Math.round(patch.blur), 0, 20);
    if (patch.opacity !== undefined) prefs.opacity = clamp(patch.opacity, MIN_OPACITY, 1);
    if (patch.wallpaper !== undefined) prefs.wallpaper = patch.wallpaper;
    if (patch.liquid !== undefined) prefs.liquid = !!patch.liquid;
    apply();
    return save();
  }

  // （2026-12-05 21:25）深监听：任何来源（含以后可能加的跨设备同步）改动 prefs
  // 都会重新落 CSS 变量，避免「值改了但样式没跟上」。
  // （2026-12-12 16:49）改用独立 effectScope + 单例标记，避免每次调用重复注册或随组件卸载失效。
  if (import.meta.client && !watched) {
    watched = true;
    effectScope(true).run(() => {
      watch(prefs, () => apply(), { deep: true });
    });
  }

  return {
    prefs,
    minOpacity: MIN_OPACITY,
    update,
    /** 手动重放一次（布局 onMounted 用，兜住首次 setup 时 DOM 尚未就绪的极端情况） */
    apply,
    /** 流畅模式：关掉模糊、容器不透明，给低端机用 */
    smoothMode(on: boolean) {
      update(on ? { blur: 0, opacity: 1, liquid: false } : { blur: 8, opacity: 0.85 });
    },
  };
}
