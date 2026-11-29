<template>
  <ResourceList collection="timelayout" :label="$t('components.home.quickstartupguide.timeLayout')" />
</template>
<script setup lang="ts">
const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.timelayout" });
</script>
