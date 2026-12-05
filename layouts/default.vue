<template>
  <el-watermark
    class="h-full"
    :content="watermarkContent"
    :font="{
      color: dark.isDark.value ? 'rgba(255,255,255,.15)' : 'rgba(0,0,0,.15)',
    }"
  >
    <!-- （2026-12-05 19:35）三段式：顶栏（不占卡片）+ 左侧二级栏卡片 + 内容区卡片。
         两块卡片都从外沿往里缩，彼此留 12–16px 间隙，所以页面本身是浅灰底。 -->
    <!-- （2026-12-05 20:36）.mi-glass 只在液态玻璃生效（有壁纸 + 开启）时挂上，
         用来把内容区里的白卡片也换成玻璃，避免「磨砂玻璃上贴一张白纸」 -->
    <div
      class="h-full flex flex-col overflow-hidden mi-page-bg p-3 lg:p-4 gap-3"
      :class="{ 'mi-glass': liquid, 'mi-wall': hasWallpaper }"
      :style="pageStyle"
    >
      <!-- （2026-12-05 20:05）顶栏：没设壁纸时完全透明（贴着浅灰底，不额外加一层白）；
           设了壁纸就跟内容区用同一套卡片类，免得它变成一条突兀的透明带。 -->
      <LayoutsAppTopbar
        :block-class="topbarClass"
        @open-appearance="showPrefs = true"
      />

      <div class="flex-1 flex min-h-0 gap-3 lg:gap-4">
        <LayoutsAppSubNav
          class="mi-surface mi-surface-blur rounded-2xl shadow-sm ring-1 ring-black/5 dark:ring-white/5"
          :class="{ 'mi-liquid': liquid }"
          :collapsed="subCollapsed"
          @toggle="onToggleSub"
        />

        <main
          class="flex-1 min-w-0 overflow-y-auto mi-surface mi-surface-blur rounded-2xl shadow-sm ring-1 ring-black/5 dark:ring-white/5 p-4 lg:p-6"
          :class="{ 'mi-liquid': liquid }"
        >
          <!-- 超宽屏不把一行拉到 2000px，读起来太累 -->
          <el-scrollbar height="100%">
            <div class="mx-auto w-full max-w-[1280px]">
              <slot />
            </div>
          </el-scrollbar>
        </main>
      </div>
    </div>

    <!-- 移动端抽屉：<768 仍然用完整的分组菜单（顶栏横向导航在窄屏挤不下） -->
    <el-drawer
      v-model="layoutStore.mobileSidebarVisible"
      direction="ltr"
      size="280px"
      :with-header="false"
    >
      <LayoutsAppSidebar />
    </el-drawer>

    <!-- 帮助按钮 -->
    <div class="fixed bottom-6 right-6">
      <ClientOnly><LayoutsHelpButtons /></ClientOnly>
    </div>

    <UiPrefsDialog v-model="showPrefs" />

    <!-- （2026-12-05 21:32）新手导览：全局只挂一个 el-tour，第一次进入某个功能页时自动播 -->
    <ClientOnly><TourRunner /></ClientOnly>
  </el-watermark>
</template>

<script setup lang="ts">
const dark = useDarkMode();
const { t } = useI18n();
const userStore = useUserStore();
const layoutStore = useLayoutStore();
const route = useRoute();
const { prefs, apply: applyPrefs } = useUiPrefs();

const showPrefs = ref(false);

/** 壁纸只作用在页面底上；两块卡片靠 --mi-surface-* 变半透明 */
const pageStyle = computed(() => ({
  backgroundImage: prefs.wallpaper ? `url(${prefs.wallpaper})` : undefined,
}));

// （2026-12-05 22:38）液态玻璃只在「设了壁纸」时生效：纯色底上没有可折射的内容，
// 强行加反光只会显得脏，所以这里与 wallpaper 绑定。
const liquid = computed(() => !!prefs.liquid && !!prefs.wallpaper);
const hasWallpaper = computed(() => !!prefs.wallpaper);

/** 顶栏：背景与模糊由 .mi-topbar-surface + --mi-topbar-* 变量提供（与 class 无关，
 *  所以就算这里判断失手也不会整条消失）；圆角 / 描边 / 阴影这些**装饰**只在有壁纸时挂。
 *  （2026-12-05 23:20）用户反馈：清除壁纸后三块还留着边框和阴影 —— 装饰类必须跟着壁纸走。 */
const topbarClass = computed(() => {
  if (!hasWallpaper.value) return [];
  return [
    "rounded-2xl",
    "shadow-sm",
    "ring-1",
    "ring-black/5",
    "dark:ring-white/5",
    ...(liquid.value ? ["mi-liquid"] : []),
  ];
});

// ---------- 二级栏折叠 ----------
// 编辑类页面（definePageMeta({ wide: true })）自动收起，给画布让宽度；
// 用户手动点过之后本次会话内不再强制。
const SUB_KEY = "mi-subnav-collapsed";
const subCollapsed = ref(false);
const subTouched = ref(false);

watch(
  () => route.meta.wide,
  (wide) => {
    if (wide && !subTouched.value) subCollapsed.value = true;
  },
  { immediate: true },
);

onMounted(() => {
  // （2026-12-05 21:32）兜底：确保 --mi-surface-* 一定落到 :root 上
  applyPrefs();
  if (route.meta.wide && !subTouched.value) return;
  try {
    subCollapsed.value = localStorage.getItem(SUB_KEY) === "1";
  } catch {
    /* 隐私模式读不到就默认展开 */
  }
});

function onToggleSub() {
  subTouched.value = true;
  subCollapsed.value = !subCollapsed.value;
  try {
    localStorage.setItem(SUB_KEY, subCollapsed.value ? "1" : "0");
  } catch {
    /* 忽略写入失败 */
  }
}

// 水印内容
// 时间每分钟刷新一次：截图能落到分钟，且不至于每次渲染都重画 canvas
const watermarkClock = ref(new Date());
let watermarkTimer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  watermarkTimer = setInterval(() => {
    watermarkClock.value = new Date();
  }, 60_000);
});
onBeforeUnmount(() => {
  if (watermarkTimer) clearInterval(watermarkTimer);
});

const watermarkContent = computed(() => {
  if (!userStore.isLoggedIn) return [];
  const who = userStore.isDelegate
    ? `${userStore.userName || ""}${t("layouts.default.delegateSuffix")}`
    : userStore.userName || "";
  return [
    who,
    String(userStore.userId || ""),
    watermarkClock.value.toLocaleString("zh-CN", { hour12: false }),
  ];
});
</script>
