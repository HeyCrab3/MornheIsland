<!--（2026-12-05 21:24）新手导览的渲染器：全局只挂一个 el-tour，步骤来自 composables/useTour.ts。
     自动播放：进入某个功能页时，如果这条导览没看过，等页面数据落定（900ms）再播一次。
     手动播放：右下角帮助按钮里的「功能导览」，会强制重播当前页面这条。 -->
<template>
  <el-tour
    v-model="tourOpen"
    v-model:current="current"
    :mask="maskStyle"
    :gap="{ offset: 8, radius: 10 }"
    :z-index="4000"
    :show-arrow="true"
    :scroll-into-view-options="{ block: 'nearest', inline: 'nearest' }"
    @change="onChange"
    @finish="onFinish"
    @close="onClose"
  >
    <el-tour-step
      v-for="(s, i) in visibleSteps"
      :key="`${activeId}-${isMobile ? 'm' : 'd'}-${i}`"
      :target="resolveTarget(s.target)"
      :title="$t(s.titleKey)"
      :description="$t(s.descKey)"
      :placement="resolvePlacement(s.placement)"
      :next-button-props="{
        children: i === visibleSteps.length - 1
          ? $t('tour.common.done')
          : $t('tour.common.next'),
      }"
      :prev-button-props="{ children: $t('tour.common.prev') }"
    />
  </el-tour>
</template>

<script setup lang="ts">
import { computed, nextTick, watch } from "vue";
import { useWindowSize } from "@vueuse/core";
import { useRoute, navigateTo } from "#imports";
import { useTour, TOURS, type TourPlacement } from "@/composables/useTour";

const route = useRoute();
const { open, current, activeId, steps, startTour, endTour, tourSeen, tourIdForPath } = useTour();
const { width: viewportWidth, height: viewportHeight } = useWindowSize();
const isMobile = computed(() => viewportWidth.value > 0 && viewportWidth.value < 768);

// （2026-12-12 17:14）移动端隐藏 desktopOnly 步骤（如 hidden md:flex 的二级侧栏）
const visibleSteps = computed(() =>
  steps.value.filter((s) => !(isMobile.value && s.desktopOnly)),
);

watch(visibleSteps, (list) => {
  if (list.length > 0 && current.value >= list.length) {
    current.value = list.length - 1;
  }
});

/** el-tour 的 v-model 是布尔；关掉就走统一的 endTour（会记「已看过」） */
const tourOpen = computed({
  get: () => open.value,
  set: (v: boolean) => {
    if (!v) endTour(true);
  },
});

/** 遮罩走品牌色，比默认黑好认 */
const maskStyle = { color: "rgba(15, 23, 42, 0.55)" };

/** （2026-12-12 17:14）窄屏下左侧/右侧没有横向空间，把左右 placement 折回上下 */
function resolvePlacement(p?: TourPlacement): TourPlacement {
  const base = p || "bottom";
  if (!isMobile.value) return base;
  if (base.startsWith("left") || base.startsWith("right")) return "bottom";
  return base;
}

function isElementVisible(el: HTMLElement | null): el is HTMLElement {
  if (!el) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/** （2026-12-12 17:14）将超长/超宽目标元素的可视矩形裁剪到视口安全范围内，
 *  保证给导览弹窗留出足够展示空间，避免长表格/大列表（如安全日志）把弹窗顶出视口外。 */
function getClampedRect(el: HTMLElement): DOMRect {
  const raw = el.getBoundingClientRect();
  const vw = viewportWidth.value || window.innerWidth || document.documentElement.clientWidth;
  const vh = viewportHeight.value || window.innerHeight || document.documentElement.clientHeight;
  const pad = 12;
  const reserve = Math.min(260, Math.max(200, Math.round(vh * 0.44)));

  const left = Math.max(raw.left, 8);
  const right = Math.max(left + 1, Math.min(raw.right, vw - 8));
  const top = Math.max(raw.top, pad);
  let bottom = Math.max(top + 40, Math.min(raw.bottom, vh - pad));

  if (top < reserve && vh - bottom < reserve) {
    bottom = Math.max(top + 60, vh - reserve);
  }
  return new DOMRect(left, top, right - left, Math.max(1, bottom - top));
}

/** 步骤目标是选择器字符串，交给 el-tour 自己查；不可见时返回 null 居中展示 */
function resolveTarget(sel: string | null) {
  if (!sel) return null;
  return () => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!isElementVisible(el)) return null;

    let scrolled = false;
    return {
      scrollIntoView(opts?: boolean | ScrollIntoViewOptions) {
        scrolled = true;
        const rect = el.getBoundingClientRect();
        const vh = viewportHeight.value || window.innerHeight || document.documentElement.clientHeight;
        // 超高元素按顶部对齐滚入，让用户能看到卡片标题与筛选栏，而不是滚到表格正中间
        if (rect.height > vh * 0.55) {
          el.scrollIntoView({ block: "start", inline: "nearest" });
        } else {
          el.scrollIntoView(
            typeof opts === "object" && opts ? opts : { block: "center", inline: "nearest" },
          );
        }
      },
      getBoundingClientRect() {
        const raw = el.getBoundingClientRect();
        const vw = viewportWidth.value || window.innerWidth || document.documentElement.clientWidth;
        const vh = viewportHeight.value || window.innerHeight || document.documentElement.clientHeight;
        // 首次检测是否需要滚动时：若元素在视口外，返回原始矩形让 el-tour 触发 scrollIntoView
        if (!scrolled && (raw.bottom > vh && raw.top > vh * 0.4 || raw.top < 0 || raw.right > vw || raw.left < 0)) {
          return raw;
        }
        scrolled = false;
        return getClampedRect(el);
      },
    } as unknown as HTMLElement;
  };
}

/** 跨步骤跳页：这一步声明了 route 就先跳过去，等目标元素出来 */
async function onChange(index: number) {
  const step = visibleSteps.value[index];
  if (!step?.route) return;
  const target = step.route;
  if (route.path.replace(/\/+$/, "") === target.replace(/\/+$/, "")) return;
  await navigateTo(target);
  await nextTick();
}

function onFinish() {
  endTour(true);
}

function onClose() {
  endTour(true);
}

/** 自动播放：每个功能第一次进入时播一次；同一会话里不重复触发 */
const autoTried = new Set<string>();

async function maybeAutoStart(path: string) {
  const id = tourIdForPath(path);
  if (!id) return;
  if (open.value) return;
  if (tourSeen(id)) return;
  if (autoTried.has(id)) return;
  const tour = TOURS[id];
  if (!tour) return;
  autoTried.add(id);
  // 等接口回来、卡片渲染完。详情页要先确认目标存在，否则说明这条数据还没加载出来。
  await new Promise((r) => setTimeout(r, 900));
  if (open.value) return;
  if (tour.requiredTarget && !document.querySelector(tour.requiredTarget)) return;
  startTour(id);
}

watch(
  () => route.path,
  (p) => {
    // 每进入一个新页面重置「自动尝试」与步骤指针
    maybeAutoStart(p);
  },
  { immediate: true },
);

// 帮助按钮那边通过 window 事件请求重播（避免再引一个 store）
if (typeof window !== "undefined") {
  window.addEventListener("mi-tour:start", (e: any) => {
    const id = e?.detail?.id || tourIdForPath(route.path);
    if (id) startTour(id, true);
  });
}
</script>

<style>
/* （2026-12-12 17:14）el-tour 默认 --el-tour-width 为 520px，居中步骤 max-width 为 100vw；
   限制在视口安全宽度内，防止窄屏/移动端超宽或被挤扁。 */
.el-tour .el-tour__content {
  width: min(var(--el-tour-width, 520px), calc(100vw - 24px));
  max-width: calc(100vw - 24px) !important;
  max-height: calc(100vh - 24px);
  overflow-y: auto;
}
</style>
