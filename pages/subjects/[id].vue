<template>
  <ResourceEditor collection="subjects" :label="$t('composables.useciresource.subject')">
    <template #default="{ doc, save }">
      <SubjectsEditor v-if="doc" :model-value="doc.data" @save="save" />
    </template>
  </ResourceEditor>
</template>
<script setup lang="ts">
const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.subjectEdit" });
</script>
