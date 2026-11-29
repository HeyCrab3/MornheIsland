<template>
  <ResourceList collection="layout" label="主页面布局" />
</template>
<script setup lang="ts">
const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.layout" });
</script>
