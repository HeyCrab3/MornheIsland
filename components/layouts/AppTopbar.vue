<template>
  <!-- （2026-12-05 20:58）三块独立区域：左（菜单+品牌）/ 中（一级导航）/ 右（语言·主题·用户）。
       （2026-12-05 22:35）材质回到三块各自身上（用户要求「还是改成三块，不要动」）。
       三块的表面类**永远存在**，没有壁纸时由 surface.css 的
       `.mi-page-bg:not(.mi-wall) .mi-topbar-surface` 规则把它们擦成透明 ——
       这样不会再出现「某个状态下 class 凭空消失」的调试困难。 -->
  <header
    class="h-14 shrink-0 grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-2"
    data-tour="topbar"
  >
    <div
      class="top-block mi-topbar-surface shrink-0 justify-self-start"
      :class="blockClass"
    >
      <!-- （2026-12-05 19:47）汉堡常驻：桌面也保留，作为「功能去哪了」的兜底入口，
         点开是抽屉里的完整分组菜单 -->
      <el-tooltip :content="t('nav.allMenu')">
        <el-button
          circle
          text
          :title="t('nav.allMenu')"
          @click="layoutStore.showMobileSidebar()"
        >
          <el-icon :size="20"><Menu /></el-icon>
        </el-button>
      </el-tooltip>

      <!-- 品牌 -->
      <NuxtLink to="/" class="flex items-center gap-2.5 shrink-0">
        <img
          src="https://coss.crabapi.cn/crabmtr/mmexport1782563887148.gif"
          alt="MornheIsland"
          class="w-8 h-8 rounded-xl"
        />
        <span class="font-semibold tracking-wide hidden sm:inline"
          >MornheIsland</span
        >
      </NuxtLink>
    </div>

    <!-- 一级导航：作为中间那块 -->
    <nav
      class="top-block top-block-nav mi-topbar-surface hidden md:flex w-fit max-w-full min-w-0 justify-self-center"
      :class="blockClass"
      :aria-label="t('nav.menu')"
    >
      <!-- （2026-12-05 20:16）补图标：纯文字在顶栏里辨识度太低 -->
      <button
        v-for="g in topGroups"
        :key="g.key"
        type="button"
        class="top-item"
        :class="{ active: activeGroup?.key === g.key }"
        :aria-current="activeGroup?.key === g.key ? 'page' : undefined"
        @click="goGroup(g)"
      >
        <el-icon :size="16" class="top-icon"
          ><component :is="g.icon"
        /></el-icon>
        <span>{{ g.label }}</span>
      </button>
    </nav>

    <!-- 右侧：语言 / 主题 / 用户，作为第三块 -->
    <div
      class="top-block mi-topbar-surface shrink-0 justify-self-end"
      :class="blockClass"
    >
      <el-tooltip :content="t('nav.language')"
        ><el-dropdown trigger="click" @command="onLocale">
          <button type="button" class="icon-btn" :title="t('nav.language')">
            <el-icon :size="18"><Compass /></el-icon>
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item
                v-for="l in locales"
                :key="l.code"
                :command="l.code"
                :disabled="l.code === locale"
              >
                {{ l.name }}
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown></el-tooltip
      >

      <el-tooltip :content="t('sidebar.switchTheme')"
        ><button
          type="button"
          class="icon-btn"
          :title="t('sidebar.switchTheme')"
          @click="dark.toggle"
        >
          <el-icon :size="18"
            ><Sunny v-if="dark.isDark.value" /><Moon v-else
          /></el-icon></button
      ></el-tooltip>

      <el-dropdown trigger="click" @command="onCommand">
        <button type="button" class="user-btn">
          <el-avatar
            :size="28"
            class="shrink-0 font-semibold"
            style="background: var(--mi-gradient); color: #fff"
          >
            {{ (userStore.userName || "?").charAt(0).toUpperCase() }}
          </el-avatar>
          <span
            class="text-sm font-medium truncate max-w-[110px] hidden sm:inline"
          >
            {{ userStore.userName || t("sidebar.notLoggedIn") }}
          </span>
          <el-icon :size="12" class="opacity-60"><ArrowDown /></el-icon>
        </button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="profile">{{
              t("sidebar.items.profile")
            }}</el-dropdown-item>
            <el-dropdown-item command="security">{{
              t("sidebar.items.security")
            }}</el-dropdown-item>
            <el-dropdown-item command="appearance" divided>{{
              t("nav.appearance")
            }}</el-dropdown-item>
            <el-dropdown-item command="logout" divided>{{
              t("sidebar.logout")
            }}</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </header>
</template>

<script setup lang="ts">
// （2026-12-05 19:30）顶栏按设计稿重做：品牌左、一级导航居中（纯文字）、
// 右侧语言是下拉而不是大长条。语言/主题/用户都收成图标按钮，避免占宽。
import { Menu, Sunny, Moon, ArrowDown, Compass } from "@element-plus/icons-vue";
import type { NavGroup } from "~/composables/useNavMenu";

const emit = defineEmits<{ (e: "openAppearance"): void }>();

// 三块共用的卡片类由父布局给：设了壁纸才有 mi-surface / mi-liquid，没壁纸就是空数组
defineProps<{ blockClass?: any }>();

const { t, locale, setLocale, locales } = useI18n();
const dark = useDarkMode();
const userStore = useUserStore();
const layoutStore = useLayoutStore();
const { topGroups, activeGroup } = useNavMenu();

/** 点一级导航 = 去这一组的第一个页面（组的顺序就是常用程度） */
function goGroup(g: NavGroup) {
  const first = g.items[0];
  if (!first) return;
  navigateTo(first.path);
}

function onLocale(code: string) {
  setLocale(code as any);
}

function onCommand(cmd: string) {
  if (cmd === "profile") return navigateTo("/profile");
  if (cmd === "security") return navigateTo("/security");
  if (cmd === "appearance") return emit("openAppearance");
  if (cmd === "logout") {
    userStore.logout();
    navigateTo("/login");
  }
}
</script>

<style scoped>
/* 三块独立区域的公共外观：高度对齐顶栏、圆角与内容区一致 */
.top-block {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  padding: 0 10px;
  border-radius: 16px;
}

/* （2026-12-05 21:25）中间那块按内容宽度收缩（w-fit），项过多时才横向滚动 */
.top-block-nav {
  width: fit-content;
  max-width: 100%;
  justify-content: center;
  overflow-x: auto;
  scrollbar-width: none;
}

.top-block-nav::-webkit-scrollbar {
  display: none;
}

.top-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;

  white-space: nowrap;
  padding: 6px 14px;
  border: none;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
  font-family: inherit;
  font-size: 14px;
  color: var(--el-text-color-regular);
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.top-item:hover {
  background: var(--mi-brand-light);
  color: var(--mi-brand-deep);
}

.top-icon {
  opacity: 0.75;
}

.top-item.active .top-icon {
  opacity: 1;
}

.top-item.active {
  color: var(--mi-brand-deep);
  font-weight: 600;
  background: var(--mi-brand-light);
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: none;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
  color: var(--el-text-color-regular);
}

.icon-btn:hover {
  background: var(--mi-brand-light);
  color: var(--mi-brand-deep);
}

.user-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 6px 3px 3px;
  border: none;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
  font-family: inherit;
  color: inherit;
}

.user-btn:hover {
  background: var(--mi-brand-light);
}
</style>
