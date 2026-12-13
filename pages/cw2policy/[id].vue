<template>
  <ResourceEditor collection="cw2policy" :label="$t('pages.cw2policy.id.extra.label')">
    <template #default="{ doc, save, saving, viewOnly }">
      <div v-if="pickDoc(doc)" class="cw2p-root">
        <el-alert type="info" :closable="false" class="mb-3" show-icon
          :title="$t('pages.cw2policy.id.extra.hint')" />

        <el-tabs v-model="tab" class="cw2p-tabs">
          <el-tab-pane :label="$t('pages.cw2policy.id.extra.tabConfig')" name="config">
            <div v-loading="schemaLoading" class="cw2p-groups">
              <el-card v-for="g in groups" :key="g.key" shadow="never" class="cw2p-group">
                <template #header>
                  <div class="cw2p-group-head">
                    <span class="cw2p-group-name">{{ $t(`pages.cw2policy.groups.${g.key}`) }}</span>
                    <span class="cw2p-group-count">{{ takenCount(g) }} / {{ groupFields(g).length }}</span>
                  </div>
                </template>

                <div v-for="f in groupFields(g)" :key="f.key" class="cw2p-row">
                  <el-checkbox
                    :model-value="isTaken(f.key)"
                    :disabled="viewOnly"
                    @change="(v: any) => toggle(f, Boolean(v))"
                  />
                  <div class="cw2p-label">
                    <div class="cw2p-name" :class="{ 'is-off': !isTaken(f.key) }">
                      {{ fieldLabel(f) }}
                    </div>
                    <div class="cw2p-key">{{ f.key }}</div>
                  </div>
                  <div class="cw2p-control">
                    <el-switch
                      v-if="f.kind === 'bool'"
                      :model-value="Boolean(overrides[f.key])"
                      :disabled="viewOnly || !isTaken(f.key)"
                      @change="(v: any) => setValue(f.key, Boolean(v))"
                    />
                    <el-input-number
                      v-else-if="f.kind === 'int'"
                      :model-value="Number(overrides[f.key] ?? 0)"
                      :min="f.min ?? -9999"
                      :max="f.max ?? 9999"
                      :step="1"
                      :precision="0"
                      :disabled="viewOnly || !isTaken(f.key)"
                      controls-position="right"
                      class="cw2p-number"
                      @change="(v: any) => setValue(f.key, Number(v))"
                    />
                    <el-input-number
                      v-else-if="f.kind === 'number'"
                      :model-value="Number(overrides[f.key] ?? 0)"
                      :min="f.min ?? -9999"
                      :max="f.max ?? 9999"
                      :step="0.05"
                      :precision="2"
                      :disabled="viewOnly || !isTaken(f.key)"
                      controls-position="right"
                      class="cw2p-number"
                      @change="(v: any) => setValue(f.key, Number(v))"
                    />
                    <el-select
                      v-else-if="f.kind === 'enum'"
                      :model-value="overrides[f.key] ?? ''"
                      :disabled="viewOnly || !isTaken(f.key)"
                      class="cw2p-select"
                      @change="(v: any) => setValue(f.key, v)"
                    >
                      <el-option v-for="opt in f.enum || []" :key="String(opt)" :label="enumLabel(f, opt)" :value="opt" />
                    </el-select>
                    <el-input
                      v-else
                      :model-value="String(overrides[f.key] ?? '')"
                      :disabled="viewOnly || !isTaken(f.key)"
                      class="cw2p-text"
                      @update:model-value="(v: string) => setValue(f.key, v)"
                    />
                  </div>
                </div>
              </el-card>
            </div>
          </el-tab-pane>

          <el-tab-pane :label="$t('pages.cw2policy.id.extra.tabLock')" name="lock">
            <el-card shadow="never">
              <p class="cw2p-desc">{{ $t('pages.cw2policy.id.extra.lockHint') }}</p>
              <el-select
                v-model="lockedKeys"
                multiple
                filterable
                allow-create
                default-first-option
                :disabled="viewOnly"
                :placeholder="$t('pages.cw2policy.id.extra.lockPlaceholder')"
                class="w-full"
              >
                <el-option v-for="f in allFields" :key="f.key" :label="`${fieldLabel(f)}（${f.key}）`" :value="f.key" />
              </el-select>
              <div class="mt-3">
                <el-checkbox v-model="scheduleReadonly" :disabled="viewOnly">
                  {{ $t('pages.cw2policy.id.extra.scheduleReadonly') }}
                </el-checkbox>
              </div>
            </el-card>
          </el-tab-pane>

          <el-tab-pane :label="$t('pages.cw2policy.id.extra.tabPublish')" name="publish">
            <el-card shadow="never">
              <p class="cw2p-desc">{{ $t('pages.cw2policy.id.extra.publishHint') }}</p>
              <div class="cw2p-publish">
                <el-select v-model="publishClassId" filterable :placeholder="$t('pages.cw2policy.id.extra.pickClass')" class="cw2p-select-class">
                  <el-option v-for="c in classes" :key="c._id" :label="c.name" :value="c._id" />
                </el-select>
                <el-button type="primary" :loading="publishing" :disabled="!publishClassId" @click="publish">
                  {{ $t('pages.cw2policy.id.extra.publishNow') }}
                </el-button>
              </div>
              <div v-if="publishResult" class="cw2p-result">{{ publishResult }}</div>
            </el-card>
          </el-tab-pane>
        </el-tabs>

        <div v-if="!viewOnly" class="cw2p-save">
          <el-button type="primary" :loading="saving" @click="doSave(save)">
            {{ $t('pages.cw2policy.id.extra.save') }}
          </el-button>
        </div>
      </div>
    </template>
  </ResourceEditor>
</template>

<script setup lang="ts">
/**
 * CW2 策略编辑页。
 *
 * 表单完全由 `/api/v1/console/ci/central/policy-schema` 驱动：键表在后端
 * `util/cw2_policy_schema.ts` 里维护，前端不硬编码字段，插件客户端升级后
 * 只需要改后端那张表。
 *（2026-12-13 18:05）新建。
 */
const { t, te } = useI18n();
definePageMeta({ wide: true, protected: true, title: "pageTitle.cw2policyEdit" });

const route = useRoute();
const id = computed(() => String(route.params.id ?? ""));

const tab = ref<"config" | "lock" | "publish">("config");
const schemaLoading = ref(false);
const allFields = ref<any[]>([]);
const groups = ref<any[]>([]);

const overrides = reactive<Record<string, any>>({});
const lockedKeys = ref<string[]>([]);
const scheduleReadonly = ref(true);

const classes = ref<any[]>([]);
const publishClassId = ref("");
const publishing = ref(false);
const publishResult = ref("");

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

function fieldLabel(f: any) {
  const key = `pages.cw2policy.fields.${f.key}`;
  // 没有翻译时退回后端给的中文标签；不用「返回值等于 key」判断，
  // 那会在控制台刷一堆 missing 警告
  return te(key) ? t(key) : f.label || f.key;
}

function enumLabel(f: any, opt: any) {
  const key = `pages.cw2policy.enums.${f.key}.${opt}`;
  return te(key) ? t(key) : String(opt);
}

function isTaken(key: string) {
  return Object.prototype.hasOwnProperty.call(overrides, key);
}

function defaultFor(f: any) {
  if (f.default !== undefined && f.default !== null) return f.default;
  if (f.kind === "bool") return false;
  if (f.kind === "int" || f.kind === "number") return f.min ?? 0;
  if (f.kind === "enum") return (f.enum || [])[0] ?? "";
  return "";
}

function toggle(f: any, on: boolean) {
  if (on) {
    if (!isTaken(f.key)) overrides[f.key] = defaultFor(f);
  } else {
    delete overrides[f.key];
  }
}

function setValue(key: string, v: any) {
  overrides[key] = v;
}

function groupFields(g: any) {
  //（2026-12-13 17:22）后端旧版只给扁平 fields，groups 里没有 fields；
  // 这里兜一层，避免 g.fields.length 直接抛错。新后端会在每组里带上 fields。
  if (Array.isArray(g?.fields)) return g.fields;
  return allFields.value.filter((f: any) => f.group === g?.key);
}

function takenCount(g: any) {
  return groupFields(g).filter((f: any) => isTaken(f.key)).length;
}

async function loadSchema() {
  schemaLoading.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/central/policy-schema", { headers: authHeaders() });
    const data = res.data || {};
    allFields.value = data.fields || [];
    groups.value = data.groups || [];
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.cw2policy.id.extra.schemaFailed"));
  } finally {
    schemaLoading.value = false;
  }
}

async function loadClasses() {
  try {
    const res: any = await $fetch("/api/v1/console/ci/class/list", { headers: authHeaders() });
    classes.value = res.data || [];
  } catch {
    classes.value = [];
  }
}

/** ResourceEditor 通过插槽把 doc 给出来，没有 v-model 可绑；这里用一次性的
 *  「看到新版本就同步」代替 watch，避免保存后反复覆盖用户正在编辑的值 */
const syncedKey = ref("");
function pickDoc(doc: any) {
  if (!doc) return false;
  const key = `${doc._id}@${doc.version}`;
  if (syncedKey.value !== key) {
    syncedKey.value = key;
    syncFromDoc(doc);
  }
  return true;
}

function syncFromDoc(doc: any) {
  if (!doc?.data) return;
  for (const k of Object.keys(overrides)) delete overrides[k];
  const src = doc.data.overrides || {};
  for (const [k, v] of Object.entries(src)) overrides[k] = v;
  lockedKeys.value = Array.isArray(doc.data.locked_keys) ? [...doc.data.locked_keys] : [];
  scheduleReadonly.value = doc.data.schedule_readonly !== false;
}

async function doSave(save: any) {
  await save({
    overrides: { ...overrides },
    locked_keys: lockedKeys.value,
    schedule_readonly: scheduleReadonly.value,
  });
}

async function publish() {
  if (!publishClassId.value) return;
  publishing.value = true;
  publishResult.value = "";
  try {
    const res: any = await $fetch("/api/v1/console/ci/central/publish/policy", {
      method: "POST",
      headers: authHeaders(),
      body: { classId: publishClassId.value, cw2PolicyId: id.value },
    });
    publishResult.value = t("pages.cw2policy.id.extra.published", { revision: res?.data?.revision ?? "?" });
    ElMessage.success(publishResult.value);
  } catch (e: any) {
    const msg = e?.data?.msg || t("pages.cw2policy.id.extra.publishFailed");
    publishResult.value = msg;
    ElMessage.error(msg);
  } finally {
    publishing.value = false;
  }
}

onMounted(async () => {
  await Promise.all([loadSchema(), loadClasses()]);
});
</script>

<style scoped>
.cw2p-root {
  width: 100%;
}
.cw2p-groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
  gap: 12px;
}
.cw2p-group {
  border-radius: 12px;
}
.cw2p-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cw2p-group-name {
  font-weight: 600;
  font-size: 14px;
}
.cw2p-group-count {
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
  font-variant-numeric: tabular-nums;
}
.cw2p-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
  border-bottom: 1px solid var(--el-border-color-lighter, #ebeef5);
}
.cw2p-row:last-child {
  border-bottom: none;
}
.cw2p-label {
  flex: 1;
  min-width: 0;
}
.cw2p-name {
  font-size: 13px;
}
.cw2p-name.is-off {
  color: var(--el-text-color-placeholder, #a8abb2);
}
.cw2p-key {
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--el-text-color-placeholder, #a8abb2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cw2p-control {
  flex-shrink: 0;
}
.cw2p-number {
  width: 120px;
}
.cw2p-select {
  width: 150px;
}
.cw2p-text {
  width: 180px;
}
.cw2p-select-class {
  width: 240px;
}
.cw2p-desc {
  font-size: 13px;
  color: var(--el-text-color-secondary, #909399);
  margin-bottom: 12px;
  line-height: 1.6;
}
.cw2p-publish {
  display: flex;
  align-items: center;
  gap: 10px;
}
.cw2p-result {
  margin-top: 12px;
  font-size: 13px;
  color: var(--el-color-success, #67c23a);
}
.cw2p-save {
  margin-top: 16px;
}
</style>
