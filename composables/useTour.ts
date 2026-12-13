//（2026-12-05 21:20）新手导览（el-tour）的注册表与状态。
// 设计取舍：
// 1. 每个功能一条独立的导览（tour），第一次进入该功能时自动播一次，之后不再打扰；
//    播过没播过记在 localStorage（mi-tour-seen-v1），换设备会重播一次，可以接受。
// 2. 导览步骤只认「data-tour="xxx"」这种稳定的选择器，不用 class，避免改样式就失效；
//    目标元素找不到时 el-tour 会自动居中显示，不会把整条导览卡死。
// 3. 有些页面在空账号下没有任何卡片（设备、班级），ref 拿不到值也没东西可指，
//    这类导览带 demo: true —— 导览期间页面渲染一份假数据，退出时自动消失。
import { computed, readonly, ref } from "vue";

export type TourPlacement =
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "top-start"
  | "top-end"
  | "bottom-start"
  | "bottom-end"
  | "left-start"
  | "left-end"
  | "right-start"
  | "right-end";

export interface TourStep {
  /** CSS 选择器；null 表示居中显示（用在开场/收尾那种没有目标的步骤） */
  target: string | null;
  titleKey: string;
  descKey: string;
  placement?: TourPlacement;
  /** 进入这一步之前先跳到这个路由（跨页面的导览用） */
  route?: string;
  /** （2026-12-12 17:14）仅桌面端可见的元素（如 hidden md:flex 的二级侧栏），移动端跳过以免指向不可见区域 */
  desktopOnly?: boolean;
}

export interface TourDef {
  id: string;
  /** 导览期间是否注入假数据 */
  demo?: boolean;
  /** 自动播放前必须存在的元素（比如详情页要先真的有这条数据），找不到就跳过且不记「已看过」 */
  requiredTarget?: string;
  steps: TourStep[];
}

/** 所有导览。key 就是路由映射里用的 id。 */
export const TOURS: Record<string, TourDef> = {
  dashboard: {
    id: "dashboard",
    steps: [
      { target: null, titleKey: "tour.dashboard.s1.title", descKey: "tour.dashboard.s1.desc" },
      { target: '[data-tour="topbar"]', titleKey: "tour.dashboard.s2.title", descKey: "tour.dashboard.s2.desc", placement: "bottom" },
      { target: '[data-tour="subnav"]', titleKey: "tour.dashboard.s3.title", descKey: "tour.dashboard.s3.desc", placement: "right", desktopOnly: true },
      { target: '[data-tour="dash-todo"]', titleKey: "tour.dashboard.s4.title", descKey: "tour.dashboard.s4.desc", placement: "right" },
      { target: '[data-tour="dash-overview"]', titleKey: "tour.dashboard.s5.title", descKey: "tour.dashboard.s5.desc", placement: "left" },
    ],
  },
  classes: {
    id: "classes",
    demo: true,
    steps: [
      { target: null, titleKey: "tour.classes.s1.title", descKey: "tour.classes.s1.desc" },
      { target: '[data-tour="cls-stats"]', titleKey: "tour.classes.s2.title", descKey: "tour.classes.s2.desc", placement: "bottom" },
      { target: '[data-tour="cls-toolbar"]', titleKey: "tour.classes.s3.title", descKey: "tour.classes.s3.desc", placement: "bottom" },
      { target: '[data-tour="cls-card"]', titleKey: "tour.classes.s4.title", descKey: "tour.classes.s4.desc", placement: "bottom" },
    ],
  },
  classDetail: {
    id: "classDetail",
    requiredTarget: '[data-tour="cd-tabs"]',
    steps: [
      { target: '[data-tour="cd-tabs"]', titleKey: "tour.classDetail.s1.title", descKey: "tour.classDetail.s1.desc", placement: "bottom" },
      { target: '[data-tour="cd-grid"]', titleKey: "tour.classDetail.s2.title", descKey: "tour.classDetail.s2.desc", placement: "bottom" },
      { target: '[data-tour="cd-actions"]', titleKey: "tour.classDetail.s3.title", descKey: "tour.classDetail.s3.desc", placement: "bottom" },
    ],
  },
  devices: {
    id: "devices",
    demo: true,
    steps: [
      { target: null, titleKey: "tour.devices.s1.title", descKey: "tour.devices.s1.desc" },
      { target: '[data-tour="dev-list"]', titleKey: "tour.devices.s2.title", descKey: "tour.devices.s2.desc", placement: "top" },
      { target: '[data-tour="dev-detail"]', titleKey: "tour.devices.s3.title", descKey: "tour.devices.s3.desc", placement: "left" },
      { target: '[data-tour="dev-online"]', titleKey: "tour.devices.s4.title", descKey: "tour.devices.s4.desc", placement: "bottom" },
    ],
  },
  quickcreate: {
    id: "quickcreate",
    demo: true,
    steps: [
      { target: null, titleKey: "tour.quickcreate.s1.title", descKey: "tour.quickcreate.s1.desc" },
      { target: '[data-tour="qc-mode"]', titleKey: "tour.quickcreate.s2.title", descKey: "tour.quickcreate.s2.desc", placement: "bottom" },
      { target: '[data-tour="qc-chat"]', titleKey: "tour.quickcreate.s3.title", descKey: "tour.quickcreate.s3.desc", placement: "bottom" },
      { target: '[data-tour="qc-input"]', titleKey: "tour.quickcreate.s4.title", descKey: "tour.quickcreate.s4.desc", placement: "top" },
    ],
  },
  developer: {
    id: "developer",
    steps: [
      { target: null, titleKey: "tour.developer.s1.title", descKey: "tour.developer.s1.desc" },
      { target: '[data-tour="dev-endpoint"]', titleKey: "tour.developer.s2.title", descKey: "tour.developer.s2.desc", placement: "bottom" },
      { target: '[data-tour="dev-tokens"]', titleKey: "tour.developer.s3.title", descKey: "tour.developer.s3.desc", placement: "bottom" },
      { target: '[data-tour="dev-scope"]', titleKey: "tour.developer.s4.title", descKey: "tour.developer.s4.desc", placement: "top" },
    ],
  },
  security: {
    id: "security",
    steps: [
      { target: null, titleKey: "tour.security.s1.title", descKey: "tour.security.s1.desc" },
      { target: '[data-tour="sec-mfa"]', titleKey: "tour.security.s2.title", descKey: "tour.security.s2.desc", placement: "bottom" },
      { target: '[data-tour="sec-passkey"]', titleKey: "tour.security.s3.title", descKey: "tour.security.s3.desc", placement: "bottom" },
      { target: '[data-tour="sec-logs"]', titleKey: "tour.security.s4.title", descKey: "tour.security.s4.desc", placement: "top" },
    ],
  },
};

/**
 * 导览用的示例设备。cuid 一律以 demo- 开头，真设备永远不会撞上；
 * 设备列表与设备详情页共用这一份，点进详情也能看到完整的样子。
 */
export const DEMO_DEVICES = [
  {
    cuid: "demo-0000-1111-2222-000000000001",
    identity: "demo-高一3班",
    className: "高一3班",
    mac: "00:1A:2B:3C:4D:01",
    online: true,
    lastSeen: Date.now() - 40 * 1000,
    plugins: ["ClassIsland.Plugin.Automation", "ClassIsland.Plugin.DateLite"],
    pluginsUpdatedAt: Date.now() - 2 * 3600 * 1000,
    demo: true,
  },
  {
    cuid: "demo-0000-1111-2222-000000000002",
    identity: "demo-高一4班",
    className: "高一4班",
    mac: "00:1A:2B:3C:4D:02",
    online: true,
    lastSeen: Date.now() - 3 * 60 * 1000,
    plugins: [],
    pluginsUpdatedAt: 0,
    demo: true,
  },
  {
    cuid: "demo-0000-1111-2222-000000000003",
    identity: "demo-高二1班",
    className: "高二1班",
    mac: "00:1A:2B:3C:4D:03",
    online: false,
    lastSeen: Date.now() - 26 * 3600 * 1000,
    plugins: ["ClassIsland.Plugin.Automation"],
    pluginsUpdatedAt: Date.now() - 26 * 3600 * 1000,
    demo: true,
  },
];

/** 路由 → 导览 id。只有列表页精确匹配，详情页用前缀。 */export function tourIdForPath(path: string): string | null {
  const clean = path.replace(/\/+$/, "") || "/";
  if (clean === "/") return "dashboard";
  if (clean === "/classes") return "classes";
  if (/^\/classes\/[^/]+$/.test(clean)) return "classDetail";
  if (clean === "/devices") return "devices";
  if (clean === "/quickcreate") return "quickcreate";
  if (clean === "/security") return "security";
  if (clean === "/developer") return "developer";
  return null;
}

const SEEN_KEY = "mi-tour-seen-v1";

function readSeen(): Record<string, number> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

const seen = ref<Record<string, number>>(readSeen());
const open = ref(false);
const current = ref(0);
const activeId = ref<string | null>(null);

/** 需要假数据的导览 id；页面用 isDemoTour(id) 判断 */
const demoId = ref<string | null>(null);

const activeTour = computed(() => (activeId.value ? TOURS[activeId.value] || null : null));
const steps = computed(() => activeTour.value?.steps || []);

export function tourSeen(id: string): boolean {
  return !!seen.value[id];
}

/** 当前是否需要给这条导览注入假数据 */
export function isDemoTour(id?: string): boolean {
  if (!demoId.value) return false;
  if (!id) return true;
  return demoId.value === id;
}

/**
 * 开始一条导览。
 * @param force 为 true 时忽略「已经看过」，用于帮助菜单里的「再看一遍」。
 * @returns 是否真的开始了
 */
export function startTour(id: string, force = false): boolean {
  const tour = TOURS[id];
  if (!tour) return false;
  if (!force && tourSeen(id)) return false;
  activeId.value = id;
  current.value = 0;
  demoId.value = tour.demo ? id : null;
  open.value = true;
  return true;
}

/** 开始当前路径对应的导览（帮助菜单用） */
export function startTourForPath(path: string, force = true): boolean {
  const id = tourIdForPath(path);
  return id ? startTour(id, force) : false;
}

export function markTourSeen(id: string) {
  seen.value = { ...seen.value, [id]: Date.now() };
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(seen.value));
    } catch {
      /* 存不下就算了，最多下次再播一遍 */
    }
  }
}

/**
 * 收尾。
 * @param markSeen 关掉时默认记成「看过了」，否则每次进页面都会弹。
 */
export function endTour(markSeenFlag = true) {
  if (markSeenFlag && activeId.value) markTourSeen(activeId.value);
  open.value = false;
  demoId.value = null;
  activeId.value = null;
  current.value = 0;
}

/** 全部重置（设置页里「重新观看新手导览」用） */
export function resetTours() {
  seen.value = {};
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.removeItem(SEEN_KEY);
    } catch {
      /* ignore */
    }
  }
}

export function useTour() {
  return {
    open,
    current,
    activeId,
    activeTour,
    steps,
    seen: readonly(seen),
    startTour,
    startTourForPath,
    endTour,
    resetTours,
    tourSeen,
    isDemoTour,
    tourIdForPath,
  };
}

/** 页面里判断自己要不要渲染假数据 */
export function useTourDemo() {
  return { demoId: readonly(demoId), isDemoTour };
}
