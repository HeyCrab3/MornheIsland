<script setup lang="ts">
import { useMediaQuery } from "@vueuse/core";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";

/**
 * 桌面端居中 Dialog、移动端底部 Drawer，两者都是模态层（reka-ui / vaul）。
 *
 * 模态层会把 document.body 设成 pointer-events:none，只给自己的内容恢复 auto；
 * 因此**不要在这里放会把浮层 teleport 到 body 的组件**（el-select / el-date-picker /
 * el-cascader / el-autocomplete 等）：浮层会继承 none，表现为“能展开但点不中选项”，
 * 而且浮层没有 data-dismissable-layer 祖先，还会被判为“点击外部”而直接关掉抽屉。
 * 需要选择时请用文档流内的控件（如 el-radio-group / el-checkbox 列表）。
 */
// panelClass 可选：桌面端 Dialog 的宽度（如 "sm:max-w-2xl"），移动端底部抽屉始终全宽
// dismissible 可选（默认 true）：为 false 时点遮罩不关闭（对应 el-dialog 的 :close-on-click-modal="false"）
const props = withDefaults(defineProps<{ title: string; panelClass?: string; dismissible?: boolean }>(), {
  dismissible: true,
});
const open = defineModel<boolean>("open", { default: false });

// 2026-12-27：表单类弹窗禁止点遮罩误关，防止已填内容丢失
function guardOutside(e: Event) {
  if (!props.dismissible) e.preventDefault();
}

// 移动端 vaul 的 dismissible 会同时禁掉 Esc，这里补回：不可点遮罩关闭时，Esc 仍然可以关
// （与 el-dialog 的 close-on-click-modal=false 行为一致）
function onEscKey(e: KeyboardEvent) {
  if (e.key === "Escape" && !props.dismissible && open.value) {
    e.preventDefault();
    open.value = false;
  }
}
onMounted(() => window.addEventListener("keydown", onEscKey, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onEscKey, true));

// 桌面端用居中 Dialog，移动端用底部 Drawer
const isDesktop = useMediaQuery("(min-width: 768px)");
</script>

<template>
  <Dialog v-if="isDesktop" v-model:open="open">
    <!-- （2026-12-27 16:20）外层改成 flex 列 + max-h-[85vh]：以前是「内容区 max-h-[60vh] 自己滚」，
         窗口一矮（<= ~580px）内容区就被压到 60vh 而截断；现在整框最高 85vh，头部/底部固定，
         只有中间内容区滚动。再配 .mi-dialog-scroll 的常显细滚动条，溢出时一眼能看出来。 -->
    <DialogContent
      :class="[panelClass || 'sm:max-w-lg', 'flex max-h-[85vh] flex-col gap-4 overflow-hidden']"
      @interact-outside="guardOutside"
    >
      <DialogHeader class="shrink-0 pr-8">
        <DialogTitle>{{ title }}</DialogTitle>
      </DialogHeader>
      <div class="mi-dialog-scroll -mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
        <slot />
      </div>
      <div v-if="$slots.footer" class="flex shrink-0 justify-end gap-2">
        <slot name="footer" />
      </div>
    </DialogContent>
  </Dialog>

  <Drawer v-else v-model:open="open" :dismissible="dismissible">
    <DrawerContent class="flex max-h-[85vh] flex-col" @interact-outside="guardOutside">
      <DrawerHeader class="shrink-0">
        <DrawerTitle>{{ title }}</DrawerTitle>
      </DrawerHeader>
      <div class="mi-dialog-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <slot />
      </div>
      <div v-if="$slots.footer" class="flex shrink-0 justify-end gap-2 px-4 pb-4">
        <slot name="footer" />
      </div>
    </DrawerContent>
  </Drawer>
</template>
