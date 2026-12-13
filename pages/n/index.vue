<!--
  （2026-12-12 18:55）扫码发通知的**新入口**：/n?t=<token>。

  为什么要这个页：/n/<token> 是动态路由，静态托管上没有对应的 index.html，
  有的托管会 404 再按回退规则把用户丢回首页（线上反馈「/n 一律跳回控制台」）。
  /n 是静态路由，构建时会预渲染，任何托管都能直接命中。
-->
<template>
  <NotifyPanel :token="token" />
</template>

<script setup lang="ts">
definePageMeta({ layout: false, title: "pageTitle.notify" });

const route = useRoute();
const token = computed(() => String(route.query.t || route.query.token || ""));
</script>
