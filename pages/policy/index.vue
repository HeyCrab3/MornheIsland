<template>
  <ResourceList collection="policy" :label="$t('composables.useciresource.policy')" />
</template>
<script setup lang="ts">
const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.policy" });
</script>
