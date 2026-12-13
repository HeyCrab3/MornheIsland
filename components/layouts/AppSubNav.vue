<template>
  <aside
    v-if="group"
    class="hidden md:flex flex-col shrink-0 overflow-hidden transition-[width] duration-150"
    :class="collapsed ? 'w-16' : 'w-52'"
    data-tour="subnav"
  >
    <!-- 组标题：告诉用户「你现在在哪个一级分类里」 -->
    <div v-if="!collapsed" class="h-11 flex items-center gap-2 px-4 shrink-0">
      <span class="text-xs font-medium tracking-wide text-gray-400 truncate">{{ group.label }}</span>
    </div>
    <div v-else class="h-2 shrink-0"></div>

    <nav class="flex-1 overflow-y-auto px-2 py-1 space-y-0.5" :aria-label="group.label">
      <!-- （2026-12-12 21:34）折叠后只剩图标，用 el-tooltip 补名称；
           展开时文字就在旁边，把它禁掉，避免鼠标划过弹两个提示 -->
      <el-tooltip
        v-for="item in group.items"
        :key="item.path"
        :content="item.label"
        placement="right"
        :disabled="!collapsed"
        :show-after="120"
        :hide-after="0"
      >
        <NuxtLink
          :to="item.path"
          :target="item.target"
          :rel="item.target ? 'noopener noreferrer' : undefined"
          class="nav-item text-gray-500 dark:text-gray-300"
          :class="{ active: isActive(item), 'justify-center': collapsed }"
          :aria-current="isActive(item) ? 'page' : undefined"
        >
          <el-icon :size="17"><component :is="item.icon" /></el-icon>
          <span v-if="!collapsed" class="truncate">{{ item.label }}</span>
          <span v-if="item.target && !collapsed" class="ml-auto text-[10px] opacity-50">↗</span>
        </NuxtLink>
      </el-tooltip>
    </nav>

    <!-- 折叠开关：编辑类页面（wide）会自动收起，给画布让出宽度 -->
    <el-tooltip :content="collapsed ? t('nav.expand') : t('nav.collapse')" placement="right" :show-after="120">
      <button
        type="button"
        class="collapse-btn"
        :aria-label="collapsed ? t('nav.expand') : t('nav.collapse')"
        @click="emit('toggle')"
      >
        <el-icon :size="16"><CaretRight v-if="collapsed" /><CaretLeft v-else /></el-icon>
      </button>
    </el-tooltip>
  </aside>
</template>

<script setup lang="ts">
// （2026-12-05 19:32）二级栏：只画「当前一级」下的条目（最多七八项）。
// 它现在是一张浮起来的卡片（圆角/阴影/间距由 layouts/default.vue 传进来），
// 和右侧内容区之间有 12–16px 的间隙。
import { CaretLeft, CaretRight } from "@element-plus/icons-vue";

defineProps<{ collapsed: boolean }>();
const emit = defineEmits<{ (e: "toggle"): void }>();

const { t } = useI18n();
const { activeGroup: group, isActive } = useNavMenu();
</script>

<style scoped>
.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: var(--mi-radius-md);
  font-size: 14px;
  text-decoration: none;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.nav-item:hover {
  background: var(--mi-brand-light);
  color: var(--mi-brand-deep);
}

.nav-item.active {
  background: var(--mi-brand-light);
  color: var(--mi-brand-deep);
  font-weight: 600;
}

.collapse-btn {
  height: 38px;
  border: none;
  border-top: 1px solid var(--el-border-color-lighter);
  background: transparent;
  cursor: pointer;
  color: var(--el-text-color-secondary);
}

.collapse-btn:hover {
  color: var(--mi-brand-deep);
}
</style>
