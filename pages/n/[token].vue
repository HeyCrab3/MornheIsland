<!--
  （2026-12-12 18:55）旧链接入口：/n/<token>。

  界面本体已抽到 components/NotifyPanel.vue；新二维码改用 /n?t=<token>
  （静态页，不依赖托管对动态路径的 SPA 回退）。这个路由保留，旧码还能用。
-->
<template>
  <NotifyPanel :token="token" />
</template>

<script setup lang="ts">
definePageMeta({ layout: false, title: "pageTitle.notify" });

const route = useRoute();
const token = computed(() => String(route.params.token ?? ""));
</script>
