<template>
  <ResourceEditor collection="timelayout" :label="$t('components.home.quickstartupguide.timeLayout')">
    <template #default="{ doc, save, viewOnly }">
      <TimeLayoutEditor v-if="doc" :model-value="doc.data" :name="doc.name" :view-only="viewOnly" @save="save" />
    </template>
  </ResourceEditor>
</template>
<script setup lang="ts">
const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.timelayoutEdit" });
</script>
