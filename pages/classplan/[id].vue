<template>
  <ResourceEditor collection="classplan" :label="$t('composables.useciresource.plan')">
    <template #default="{ doc, save, saving, viewOnly }">
      <ClassPlanEditor v-if="doc" :model-value="doc.data" :view-only="viewOnly" @save="save" />
    </template>
  </ResourceEditor>
</template>
<script setup lang="ts">
const { t } = useI18n();
definePageMeta({
  // （2026-12-05 19:18）编辑器要宽屏：进页面时自动收起二级栏
  wide: true, protected: true, title: "pageTitle.classplanEdit" });
</script>
