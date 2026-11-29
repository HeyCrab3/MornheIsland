<template>
  <ResourceList collection="subjects" :label="$t('components.home.quickstartupguide.subjects')" />
</template>
<script setup lang="ts">
const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.subjects" });
</script>
