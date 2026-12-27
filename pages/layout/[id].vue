<template>
  <ResourceEditor collection="layout" label="主页面布局">
    <template #default="{ save, saving }">
      <div v-if="loaded" class="le-root">
        <div class="le-bar">
          <div class="le-bar-info">
            <span class="le-bar-title">共 {{ lines.length }} 行 · {{ totalChildren }} 个组件</span>
            <span class="le-bar-tip">改动只影响这一份布局，保存后需要「下发到班级」客户端才会变</span>
          </div>
          <div class="le-bar-actions">
            <el-button size="small" @click="addLine">加一行</el-button>
            <el-button size="small" :disabled="!selected" @click="openLineJson">
              行 JSON
            </el-button>
            <el-button size="small" @click="openImport">导入</el-button>
            <el-button type="primary" size="small" :loading="saving" @click="doSave(save)">
              保存布局
            </el-button>
          </div>
        </div>

        <!-- （2026-12-05 23:58）实时预览：结构 + 设置值的近似渲染，点组件直接进设置，
             拖动能调顺序。真像素级渲染要靠客户端插件运行时，网页端拿不到。 -->
        <div class="le-panel le-preview">
          <div class="le-panel-head le-preview-head">
            实时预览
            <div class="le-preview-ctl">
              <span class="le-preview-zoom">{{ Math.round(previewScale * 100) }}%</span>
              <el-slider
                v-model="previewScale"
                class="le-preview-slider"
                :min="0.6"
                :max="1.6"
                :step="0.1"
                size="small"
              />
            </div>
          </div>
          <LayoutPreview
            :lines="lines"
            :scale="previewScale"
            :active-line="selected"
            :active-child="activeChildIndex"
            :override="previewOverride"
            @select="onPreviewSelect"
            @reorder-child="onPreviewReorderChild"
            @reorder-line="onPreviewReorderLine"
          />
        </div>

        <el-row :gutter="14">
          <el-col :span="9">
            <div class="le-panel">
              <div class="le-panel-head">行</div>
              <div
                v-for="(line, li) in lines"
                :key="li"
                class="le-line"
                :class="{ 'is-active': selected === li }"
                @click="select(li)"
              >
                <div class="le-line-top">
                  <span class="le-line-name">
                    第 {{ li + 1 }} 行
                    <el-tag v-if="line.IsMainLine" size="small" type="success" effect="plain">
                      主行
                    </el-tag>
                  </span>
                  <span class="le-line-meta">{{ (line.Children || []).length }} 个组件</span>
                </div>
                <div class="le-line-ctl">
                  <el-switch
                    v-model="line.IsVisible"
                    size="small"
                    inline-prompt
                    active-text="显"
                    inactive-text="隐"
                    @click.stop
                  />
                  <el-button-group size="small">
                    <el-button :disabled="li === 0" @click.stop="move(lines, li, -1)">上移</el-button>
                    <el-button
                      :disabled="li === lines.length - 1"
                      @click.stop="move(lines, li, 1)"
                    >下移</el-button>
                  </el-button-group>
                  <el-button size="small" type="danger" plain @click.stop="removeLine(li)">
                    删除
                  </el-button>
                </div>
              </div>
            </div>
          </el-col>

          <el-col :span="15">
            <div class="le-panel">
              <div class="le-panel-head">
                第 {{ selected === null ? "-" : selected + 1 }} 行的组件
                <el-button
                  v-if="selected !== null"
                  size="small"
                  class="le-add-child"
                  @click="addChild"
                >加组件</el-button>
              </div>
              <template v-if="selected !== null && lines[selected]">
                <div
                  v-for="(child, ci) in lines[selected].Children || []"
                  :key="ci"
                  class="le-child"
                >
                  <div class="le-child-main">
                    <div class="le-child-name">
                      {{ componentName(child.Id) }}
                      <el-tag v-if="!isBuiltin(child.Id)" size="small" type="warning" effect="plain">
                        插件组件
                      </el-tag>
                    </div>
                    <div class="le-child-sub font-mono">{{ shortGuid(child.Id) }}</div>
                  </div>
                  <div class="le-child-ctl">
                    <el-button size="small" @click="editSettings(ci)">设置</el-button>
                    <el-button size="small" :disabled="ci === 0" @click="moveChild(ci, -1)">
                      上移
                    </el-button>
                    <el-button
                      size="small"
                      :disabled="ci === (lines[selected].Children || []).length - 1"
                      @click="moveChild(ci, 1)"
                    >下移</el-button>
                    <el-button size="small" type="danger" plain @click="removeChild(ci)">
                      删除
                    </el-button>
                  </div>
                </div>
                <el-empty
                  v-if="!(lines[selected].Children || []).length"
                  description="这一行还没有组件"
                  :image-size="60"
                />
              </template>
              <el-empty v-else description="左边选一行" :image-size="60" />
            </div>
          </el-col>
        </el-row>

        <div class="le-panel le-push">
          <div class="le-panel-head">下发到班级</div>
          <div class="le-push-row">
            <el-select
              v-model="pushClassId"
              placeholder="选择班级"
              filterable
              clearable
              class="le-push-select"
            >
              <el-option
                v-for="c in classes"
                :key="c._id"
                :label="c.name || c.identity || c._id"
                :value="c._id"
              />
            </el-select>
            <el-button
              type="primary"
              :disabled="!pushClassId"
              :loading="pushing"
              @click="pushLayout"
            >下发</el-button>
            <span v-if="pushResult" class="le-push-result">{{ pushResult }}</span>
          </div>
          <div class="le-push-tip">
            先「保存布局」再下发；下发的地址是 <code>/api/v1/ci/&lt;班级&gt;/layout.json</code>
          </div>
        </div>

        <el-drawer v-model="settingsOpen" title="组件设置" size="520px">
          <div class="text-xs text-gray-500 mb-2">
            {{ componentName(editingId) }} · {{ shortGuid(editingId) }}
          </div>

          <div v-if="fieldLoading" class="text-xs text-gray-400 mb-3">正在读取这个组件的可编辑字段…</div>
          <div v-else-if="fields.length" class="field-summary mb-3">
            共 {{ fields.length }} 个字段。<strong>只提交你改动过的字段</strong>，插件自己的其它设置原样保留。
          </div>
          <div v-else-if="fieldError" class="field-error mb-3">{{ fieldError }}</div>

          <div v-if="!fieldLoading && fields.length" class="field-form">
            <div v-for="f in fields" :key="f.jsonName" class="field-row">
              <div class="field-label" :title="f.jsonName">
                <span class="field-name">{{ labelOf(f) }}</span>
                <el-tag v-if="f.observed" size="small" type="info" effect="plain">客户端扩展</el-tag>
                <el-tag v-else-if="!f.inSample" size="small" type="warning" effect="plain">当前未使用</el-tag>
                <el-tag v-if="f.refined" size="small" type="success" effect="plain">按实际值</el-tag>
              </div>
              <div class="field-control">
                <el-switch v-if="f.kind === 'bool'" v-model="draft[f.jsonName]" @change="touch(f.jsonName)" />
                <el-input-number
                  v-else-if="f.kind === 'int'"
                  v-model="draft[f.jsonName]"
                  :step="1"
                  :precision="0"
                  controls-position="right"
                  @change="touch(f.jsonName)"
                />
                <el-input-number
                  v-else-if="f.kind === 'number'"
                  v-model="draft[f.jsonName]"
                  :step="0.1"
                  controls-position="right"
                  @change="touch(f.jsonName)"
                />
                <div v-else-if="f.kind === 'enum'" class="flex items-center gap-2">
                  <el-input-number
                    v-model="draft[f.jsonName]"
                    :step="1"
                    controls-position="right"
                    @change="touch(f.jsonName)"
                  />
                  <span class="text-xs text-gray-400">整数（枚举取值以客户端为准）</span>
                </div>
                <el-input
                  v-else-if="f.kind !== 'collection' && f.kind !== 'complex'"
                  v-model="draft[f.jsonName]"
                  @input="touch(f.jsonName)"
                />
                <el-input
                  v-else
                  v-model="draftJson[f.jsonName]"
                  type="textarea"
                  :rows="3"
                  class="font-mono text-xs"
                  @input="touch(f.jsonName)"
                />
              </div>
            </div>
          </div>

          <el-divider v-if="!fieldLoading && fields.length" content-position="left">整份 JSON（高级）</el-divider>
          <el-input
            v-model="settingsText"
            type="textarea"
            :rows="fields.length ? 8 : 18"
            class="font-mono text-xs"
          />
          <template #footer>
            <el-button @click="settingsOpen = false">取消</el-button>
            <el-button type="primary" :loading="fieldSaving" @click="submitSettings">确定</el-button>
          </template>
        </el-drawer>

        <ResponsiveDrawer v-model:open="lineJsonOpen" title="这一行的原始 JSON" panelClass="sm:max-w-2xl">
          <el-input v-model="lineJsonText" type="textarea" :rows="18" class="font-mono text-xs" />
          <template #footer>
            <el-button @click="lineJsonOpen = false">取消</el-button>
            <el-button type="primary" @click="applyLineJson">确定</el-button>
          </template>
        </ResponsiveDrawer>

        <!-- （2026-12-25 19:08）导入：ClassIsland 的组件配置方案 JSON（ComponentProfiles/*.json，含 Lines 数组），
             或直接粘贴 Lines 数组；组件 Settings 原样保留。 -->
        <ResponsiveDrawer v-model:open="importOpen" title="导入主界面布局" panelClass="sm:max-w-3xl">
          <div class="text-xs text-gray-500 leading-relaxed mb-2">
            支持 ClassIsland 的「组件配置方案」JSON（含 <code>Lines</code> 数组），也可以直接粘贴 <code>Lines</code> 数组，
            或选一个 <code>ComponentProfiles</code> 里的 <code>*.json</code> 文件。组件的 Settings 会原样保留，
            导入后仍需点「保存布局」才会写入。
          </div>
          <div class="flex flex-wrap items-center gap-3 mb-2">
            <input
              ref="importFileEl"
              type="file"
              accept=".json,application/json"
              class="text-xs"
              @change="onImportFile"
            />
            <el-radio-group v-model="importMode" size="small">
              <el-radio-button value="replace">替换当前布局</el-radio-button>
              <el-radio-button value="append">追加到末尾</el-radio-button>
            </el-radio-group>
          </div>
          <el-input
            v-model="importText"
            type="textarea"
            :rows="14"
            class="font-mono text-xs"
            placeholder='粘贴 JSON，例如 {"Lines":[{"Children":[{"Id":"…"}],"IsVisible":true}]}'
          />
          <template #footer>
            <el-button @click="importOpen = false">取消</el-button>
            <el-button type="primary" @click="applyImport">导入</el-button>
          </template>
        </ResponsiveDrawer>

        <ResponsiveDrawer v-model:open="pickerOpen" title="添加组件" panelClass="sm:max-w-3xl" @update:open="(v: boolean) => v && loadPicker()">
          <div class="picker-head">
            <el-input
              v-model="pickerSearch"
              placeholder="搜索组件名或 GUID"
              clearable
              style="max-width: 260px"
            />
            <el-button :loading="pickerLoading" @click="loadPicker">刷新组件库</el-button>
          </div>

          <el-scrollbar max-height="52vh">
            <div v-loading="pickerLoading">
              <div v-for="g in pickerGroups" :key="g.key" class="picker-group">
                <div class="picker-group-name">
                  {{ g.name }}
                  <span v-if="g.version" class="picker-plugin-version">v{{ g.version }}</span>
                  <span class="picker-group-count">{{ g.components.length }}</span>
                </div>
                <div
                  v-for="c in g.components"
                  :key="c.guid"
                  class="picker-item"
                  @click="pickComponent(c.guid)"
                >
                  <div class="picker-item-main">
                    <span class="picker-item-name">{{ pickerName(c) }}</span>
                    <span v-if="c.desc" class="picker-item-desc">{{ c.desc }}</span>
                    <span v-else-if="c.component" class="picker-item-desc">{{ c.component }}</span>
                  </div>
                  <div class="picker-item-tags">
                    <el-tag v-if="c.fieldCount" size="small" effect="plain">
                      {{ c.labelCount ? `${c.labelCount}/${c.fieldCount} 字段有中文` : `${c.fieldCount} 个字段` }}
                    </el-tag>
                    <el-tag v-else type="info" size="small" effect="plain">无字段表</el-tag>
                  </div>
                </div>
              </div>

              <el-empty v-if="!pickerGroups.length" description="没有匹配的组件" :image-size="80" />

              <div v-if="pickerSilent.length" class="picker-silent">
                <div class="picker-group-name">
                  已安装但没有可用组件
                  <span class="picker-group-count">{{ pickerSilent.length }}</span>
                </div>
                <div class="picker-silent-hint">
                  这些插件没有主界面组件（只是后台行为），或者它的组件信息读不出来，所以不能加进布局。
                </div>
                <div v-for="p in pickerSilent" :key="p.pluginId" class="picker-silent-item">
                  <span>{{ p.name }}</span>
                  <span v-if="p.version" class="picker-plugin-version">v{{ p.version }}</span>
                </div>
              </div>
            </div>
          </el-scrollbar>

          <div class="picker-manual">
            <el-input v-model="pickerManual" placeholder="也可以直接粘贴 GUID" clearable style="max-width: 380px">
              <template #append>
                <el-button @click="pickComponent(pickerManual)">添加</el-button>
              </template>
            </el-input>
            <span class="picker-manual-hint">GUID 不对会提示</span>
          </div>
        </ResponsiveDrawer>
      </div>
    </template>
  </ResourceEditor>
</template>

<script setup lang="ts">
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";
import api from "@/util/api";
import { componentName, isBuiltin, shortGuid, BUILTIN_COMPONENTS } from "@/composables/useCiComponents";

const { t } = useI18n();
definePageMeta({
  // （2026-12-05 19:18）编辑器要宽屏：进页面时自动收起二级栏
  wide: true, protected: true, title: "pageTitle.layoutEdit" });

const route = useRoute();
const id = route.params.id as string;

const loaded = ref(false);
const lines = ref<any[]>([]);
const selected = ref<number | null>(null);

const totalChildren = computed(() =>
  lines.value.reduce((n: number, l: any) => n + ((l.Children || []).length || 0), 0),
);

function clone(v: any) {
  return JSON.parse(JSON.stringify(v ?? null));
}

function newLine() {
  return {
    Children: [],
    IsMainLine: false,
    IsNotificationEnabled: false,
    IsResourceOverridingEnabled: true,
    IsVisible: true,
    IslandSeparationMode: 0,
    Opacity: 1,
  };
}

function newChild(guid: string) {
  return {
    Id: guid,
    NameCache: componentName(guid),
    Settings: null,
    HideOnRule: [],
    HidingRules: [],
    IsResourceOverridingEnabled: true,
    Opacity: 1,
    RelativeLineNumber: 0,
    HorizontalAlignment: 0,
  };
}

async function load() {
  if (!id) return;
  try {
    const res: any = await api.get(`/v1/console/ci/layout/${id}`);
    const data = res?.data ?? res;
    lines.value = Array.isArray(data?.Lines) ? clone(data.Lines) : [];
    selected.value = lines.value.length ? 0 : null;
    loaded.value = true;
  } catch {
    ElMessage.error("加载布局失败");
  }
}

function select(i: number | string) {
  selected.value = Number(i);
  lineJsonOpen.value = false;
}

function move(arr: any[], iRaw: number | string, delta: number) {
  const i = Number(iRaw);
  const j = i + delta;
  if (j < 0 || j >= arr.length) return;
  const [item] = arr.splice(i, 1);
  arr.splice(j, 0, item);
  if (selected.value === i) selected.value = j;
  else if (selected.value === j) selected.value = i;
}

// ── 预览与列表的双向联动 ────────────────────────────────────────────────────
// （2026-12-05 23:58）预览里点组件 = 选中所在行并打开它的设置；拖动 = 直接改顺序。
const previewScale = ref(1);
const activeChildIndex = ref<number | null>(null);

/** 抽屉里未提交的草稿值 → 预览即时跟着变（真正的「边改边看」） */
const previewOverride = computed(() => {
  if (!settingsOpen.value) return null;
  if (selected.value === null || activeChildIndex.value === null) return null;
  const settings: Record<string, any> = {};
  for (const f of fields.value) {
    const key = String(f.jsonName || f.name || "");
    if (!key) continue;
    settings[key] = draft[key];
  }
  if (!Object.keys(settings).length) return null;
  return { line: selected.value, child: activeChildIndex.value, settings };
});

function onPreviewSelect(lineIndex: number, childIndex: number) {
  if (lineIndex < 0 || !lines.value[lineIndex]) return;
  selected.value = lineIndex;
  if (childIndex >= 0) editSettings(childIndex);
  else activeChildIndex.value = null;
}

function onPreviewReorderChild(lineIndex: number, from: number, to: number) {
  const kids = lines.value[lineIndex]?.Children;
  if (!Array.isArray(kids)) return;
  if (from === to || from < 0 || to < 0 || from >= kids.length || to >= kids.length) return;
  const [item] = kids.splice(from, 1);
  kids.splice(to, 0, item);
}

function onPreviewReorderLine(from: number, to: number) {
  const arr = lines.value;
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return;
  const [item] = arr.splice(from, 1);
  arr.splice(to, 0, item);
  if (selected.value === from) selected.value = to;
  else if (selected.value === to) selected.value = from;
}

function addLine() {
  lines.value.push(newLine());
  selected.value = lines.value.length - 1;
}

function removeLine(iRaw: number | string) {
  const i = Number(iRaw);
  lines.value.splice(i, 1);
  if (selected.value !== null) {
    if (selected.value >= lines.value.length) selected.value = lines.value.length - 1;
    if (selected.value < 0) selected.value = null;
  }
}

function addChild() {
  if (selected.value === null) {
    ElMessage.info("先在左边选中一行");
    return;
  }
  pickerManual.value = "";
  pickerOpen.value = true;
}

const pickerOpen = ref(false)
const pickerLoading = ref(false)
const pickerSearch = ref("")
const pickerManual = ref("")
const pickerPlugins = ref<any[]>([])
const pickerSilent = ref<any[]>([])

const pickerGroups = computed(() => {
  const q = pickerSearch.value.trim().toLowerCase()
  const keep = (c: any) => {
    if (!q) return true
    const name = String(c.name || c.component || "").toLowerCase()
    return name.includes(q) || String(c.guid || "").toLowerCase().includes(q)
  }
  const groups: any[] = []

  const builtin = Object.entries(BUILTIN_COMPONENTS)
    .map(([guid, v]: [string, any]) => ({
      guid,
      name: v?.name || guid,
      desc: v?.desc || "",
      fieldCount: 0,
      labelCount: 0,
      builtin: true,
    }))
    .filter(keep)
  if (builtin.length) groups.push({ key: "builtin", name: "内置组件", components: builtin })

  for (const p of pickerPlugins.value) {
    const comps = (p.components || []).filter(keep)
    if (!comps.length) continue
    groups.push({ key: p.pluginId || p.name, name: p.name || p.pluginId, version: p.version, components: comps })
  }
  return groups
})

function pickerName(c: any) {
  if (c.builtin) return c.name
  const full = String(c.component || "")
  const short = full.replace(/^.*\./, "")
  return short || full || c.guid
}

async function loadPicker() {
  if (pickerLoading.value) return
  pickerLoading.value = true
  try {
    const res: any = await api.get("/v1/console/ci/layout/components")
    const data = res?.data || res || {}
    pickerPlugins.value = Array.isArray(data.plugins) ? data.plugins : []
    pickerSilent.value = Array.isArray(data.silent) ? data.silent : []
  } catch (e: any) {
    ElMessage.error(e?.msg || "组件库加载失败")
  } finally {
    pickerLoading.value = false
  }
}

function pickComponent(raw: string) {
  const guid = String(raw || "").trim().toLowerCase()
  if (!guid) return
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(guid)) {
    ElMessage.error("GUID 格式不对")
    return
  }
  if (selected.value === null) {
    ElMessage.info("先在左边选中一行")
    return
  }
  const line = lines.value[selected.value]
  if (!Array.isArray(line.Children)) line.Children = []
  line.Children.push(newChild(guid))
  activeChildIndex.value = line.Children.length - 1 // 预览里高亮刚加的那个
  pickerOpen.value = false
  pickerManual.value = ""
  ElMessage.success(`已添加：${componentName(guid)}`)
}

function moveChild(ciRaw: number | string, delta: number) {
  if (selected.value === null) return;
  move(lines.value[selected.value].Children, ciRaw, delta);
}

function removeChild(ciRaw: number | string) {
  if (selected.value === null) return;
  const ci = Number(ciRaw)
  lines.value[selected.value].Children.splice(ci, 1);
  if (activeChildIndex.value === ci) activeChildIndex.value = null
}

const settingsOpen = ref(false);
const settingsText = ref("");
const editingId = ref("");
let editingChildIndex = -1;

// ── 组件字段表（值驱动表单）────────────────────────────────────────────────
// 字段表来自后端 ci_component_schemas（离线读插件产物提取），再用这个布局里真实
// 的 Settings JSON 修正类型；没有字段表的组件自动退回纯 JSON 编辑。
const fieldLoading = ref(false);
const fieldSaving = ref(false);
const fieldError = ref("");
const fields = ref<any[]>([]);
const draft = reactive<Record<string, any>>({});
const draftJson = reactive<Record<string, string>>({});
const touchedKeys = new Set<string>();

function touch(key: string) {
  touchedKeys.add(key);
}

function labelOf(f: any) {
  // 优先用从插件界面文字里提取出的中文标签，没有就把 PascalCase 拆开当标签
  if (f?.label) return String(f.label);
  const base = String(f?.name || f?.jsonName || "");
  return base.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ");
}

function defaultFor(kind: string) {
  if (kind === "bool") return false;
  if (kind === "int" || kind === "number" || kind === "enum") return 0;
  return "";
}

/** 抽屉里当前这份 Settings（可能还没保存进布局文档），用来现场推字段表 */
function currentSettings(): any {
  try {
    const parsed = JSON.parse(settingsText.value || "null");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function resetFields() {
  fields.value = [];
  fieldError.value = "";
  touchedKeys.clear();
  for (const k of Object.keys(draft)) delete draft[k];
  for (const k of Object.keys(draftJson)) delete draftJson[k];
}

async function loadFields() {
  resetFields();
  if (selected.value === null || editingId.value === "") return;
  fieldLoading.value = true;
  try {
    // 按 GUID 取字段表：刚添加、还没保存的组件在布局文档里并不存在，
    // 走 /layout/:id/fields 会匹配不到，于是误报「没有可编辑字段」。
    const res: any = await api.post("/v1/console/ci/layout/fields", {
      guid: editingId.value,
      settings: currentSettings(),
    });
    const resolved = res?.data?.resolved || res?.resolved;
    if (!resolved || !Array.isArray(resolved.fields) || !resolved.fields.length) {
      fieldError.value =
        resolved && resolved.known === false
          ? "这个组件没有字段表（插件可能用了非标准写法，或还没提取过），只能编辑下面的原始 JSON。"
          : "这个组件暂时没有可编辑字段，只能编辑下面的原始 JSON。";
      return;
    }
    fields.value = resolved.fields;
    for (const f of resolved.fields) {
      if (f.kind === "collection" || f.kind === "complex") {
        draftJson[f.jsonName] = JSON.stringify(f.value ?? null, null, 2);
      } else {
        draft[f.jsonName] = f.value === undefined ? defaultFor(f.kind) : f.value;
      }
    }
  } catch (e: any) {
    fieldError.value = e?.msg || e?.message || "读取字段表失败，可以继续用原始 JSON 编辑";
  } finally {
    fieldLoading.value = false;
  }
}

/** 只把改动过的字段 PATCH 回去，插件自己的其它键不动 */
async function applyPatch() {
  if (selected.value === null) return;
  const patch: Record<string, any> = {};
  for (const key of touchedKeys) {
    const f = fields.value.find((x: any) => x.jsonName === key);
    if (!f) continue;
    if (f.kind === "collection" || f.kind === "complex") {
      try {
        patch[key] = JSON.parse(draftJson[key] ?? "null");
      } catch {
        ElMessage.error(`字段「${labelOf(f)}」的 JSON 格式错误`);
        return;
      }
    } else {
      patch[key] = draft[key];
    }
  }
  if (!Object.keys(patch).length) {
    ElMessage.info("没有改动任何字段");
    return;
  }
  fieldSaving.value = true;
  try {
    const res: any = await api.post(`/v1/console/ci/layout/${id}/child-settings`, {
      lineIndex: selected.value,
      childIndex: editingChildIndex,
      patch,
    });
    const child = lines.value[selected.value].Children[editingChildIndex];
    if (res?.settings !== undefined) {
      child.Settings = res.settings;
      settingsText.value = JSON.stringify(child.Settings ?? null, null, 2);
    }
    ElMessage.success(`已保存到服务端（v${res?.version ?? "?"}），记得下发到班级才会生效`);
    settingsOpen.value = false;
  } catch (e: any) {
    ElMessage.error(e?.message || "保存失败");
  } finally {
    fieldSaving.value = false;
  }
}

/** 抽屉的「确定」：有字段表就 PATCH，没有就走整份 JSON（只改本地，随保存布局提交） */
function submitSettings() {
  if (fields.value.length) return applyPatch();
  applySettings();
}

function editSettings(ciRaw: number | string) {
  if (selected.value === null) return;
  const ci = Number(ciRaw);
  const child = lines.value[selected.value].Children[ci];
  editingChildIndex = ci;
  activeChildIndex.value = ci; // 预览里同步高亮这个组件
  editingId.value = String(child?.Id || "");
  settingsText.value = JSON.stringify(child?.Settings ?? null, null, 2);
  settingsOpen.value = true;
  loadFields();
}

function applySettings() {
  if (selected.value === null) return;
  try {
    const parsed = JSON.parse(settingsText.value || "null");
    lines.value[selected.value].Children[editingChildIndex].Settings = parsed;
    settingsOpen.value = false;
    ElMessage.success("已更新，保存布局后生效");
  } catch {
    ElMessage.error("JSON 格式错误");
  }
}

const lineJsonOpen = ref(false);
const lineJsonText = ref("");

function openLineJson() {
  if (selected.value === null) return;
  lineJsonText.value = JSON.stringify(lines.value[selected.value], null, 2);
  lineJsonOpen.value = true;
}

function applyLineJson() {
  if (selected.value === null) return;
  try {
    const parsed = JSON.parse(lineJsonText.value);
    if (!parsed || typeof parsed !== "object") throw new Error("bad");
    if (!Array.isArray(parsed.Children)) parsed.Children = [];
    lines.value[selected.value] = parsed;
    lineJsonOpen.value = false;
  } catch {
    ElMessage.error("JSON 格式错误");
  }
}

// ── 导入布局（2026-12-25 19:10）────────────────────────────────────────────
// 兼容 ClassIsland 的组件配置方案文件（ComponentProfiles/*.json，{Lines:[...]}）、
// 我们后端 layout 文档的 data、以及裸 Lines 数组。
const importOpen = ref(false);
const importText = ref("");
const importMode = ref<"replace" | "append">("replace");

function openImport() {
  importText.value = "";
  importMode.value = "replace";
  importOpen.value = true;
}

function onImportFile(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const f = input.files?.[0];
  if (!f) return;
  if (f.size > 2 * 1024 * 1024) {
    ElMessage.error("文件太大（上限 2MB）");
    input.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    importText.value = String(reader.result || "");
  };
  reader.onerror = () => ElMessage.error("读取文件失败");
  reader.readAsText(f);
  input.value = "";
}

/** 从各种可能的输入形状里取出 Lines 数组 */
function extractLines(raw: any): any[] | null {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== "object") return null;
  if (Array.isArray(raw.Lines)) return raw.Lines;
  if (Array.isArray(raw.lines)) return raw.lines;
  if (raw.data && typeof raw.data === "object") return extractLines(raw.data);
  if (raw.Data && typeof raw.Data === "object") return extractLines(raw.Data);
  if (raw.ComponentProfile && typeof raw.ComponentProfile === "object") return extractLines(raw.ComponentProfile);
  return null;
}

function normalizeImportedChild(raw: any): any | null {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.Id ?? raw.id ?? "").trim();
  if (!id) return null;
  const base = newChild(id);
  const out: any = { ...base, ...raw, Id: id };
  if (!out.NameCache || typeof out.NameCache !== "string") out.NameCache = componentName(id);
  out.Settings = raw.Settings ?? raw.settings ?? null;
  if (!Array.isArray(out.HideOnRule)) out.HideOnRule = [];
  if (!Array.isArray(out.HidingRules)) out.HidingRules = [];
  return out;
}

function normalizeImportedLine(raw: any): any | null {
  if (!raw || typeof raw !== "object") return null;
  const base = newLine();
  const out: any = { ...base, ...raw };
  const kids = Array.isArray(raw.Children) ? raw.Children : Array.isArray(raw.children) ? raw.children : [];
  out.Children = kids.map(normalizeImportedChild).filter(Boolean);
  return out;
}

function applyImport() {
  const text = importText.value.trim();
  if (!text) {
    ElMessage.warning("请先粘贴或选择要导入的 JSON 文件");
    return;
  }
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    ElMessage.error("JSON 格式错误，请检查是否完整复制");
    return;
  }
  const rawLines = extractLines(raw);
  if (!Array.isArray(rawLines)) {
    ElMessage.error("没有找到 Lines 数组：需要 ClassIsland 的组件配置方案 JSON");
    return;
  }
  const normalized = rawLines.map(normalizeImportedLine).filter(Boolean) as any[];
  if (!normalized.length) {
    ElMessage.error("Lines 是空的，没有可导入的内容");
    return;
  }

  const rawKidCount = rawLines.reduce(
    (n: number, l: any) => n + (Array.isArray(l?.Children) ? l.Children.length : 0),
    0,
  );
  const childCount = normalized.reduce((n: number, l: any) => n + l.Children.length, 0);
  const skippedKids = rawKidCount - childCount;

  if (importMode.value === "replace") {
    lines.value = normalized;
    selected.value = 0;
  } else {
    const start = lines.value.length;
    lines.value.push(...normalized);
    selected.value = start;
  }
  activeChildIndex.value = null;
  importOpen.value = false;

  const unknown = new Set<string>();
  for (const l of normalized) for (const c of l.Children) if (!isBuiltin(c.Id)) unknown.add(c.Id);
  const parts = [`已导入 ${normalized.length} 行 / ${childCount} 个组件`];
  if (skippedKids > 0) parts.push(`跳过 ${skippedKids} 项无效组件`);
  if (unknown.size) parts.push(`含 ${unknown.size} 个非内置（插件）组件`);
  parts.push("点击「保存布局」后生效");
  ElMessage.success(parts.join("，"));
}

async function doSave(save: (data?: any) => Promise<void>) {
  await save({ Lines: clone(lines.value) });
}

const classes = ref<any[]>([]);
const pushClassId = ref("");
const pushing = ref(false);
const pushResult = ref("");

async function loadClasses() {
  try {
    const res: any = await api.get("/v1/console/ci/class/list");
    const list = res?.data?.classes ?? res?.data ?? res?.classes ?? [];
    classes.value = Array.isArray(list) ? list : [];
  } catch {
    classes.value = [];
  }
}

async function pushLayout() {
  if (!pushClassId.value) return;
  pushing.value = true;
  pushResult.value = "";
  try {
    const res: any = await api.post("/v1/console/ci/grpc/layout", {
      classId: pushClassId.value,
    });
    const d = res?.data ?? res;
    pushResult.value = `已下发 ${d?.sent ?? 0} 台，离线 ${d?.offline ?? 0} 台，失败 ${d?.failed ?? 0} 台`;
    if (!d?.sent) ElMessage.warning("没有在线设备收到下发");
    else ElMessage.success("下发成功");
  } catch (e: any) {
    ElMessage.error(e?.message || "下发失败");
  } finally {
    pushing.value = false;
  }
}

onMounted(async () => {
  await load();
  await loadClasses();
});
</script>

<style scoped>
.le-root :deep(.el-card__header) {
  font-weight: 600;
}
.le-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.le-bar-title {
  font-weight: 600;
  font-size: 14px;
}
.le-bar-tip {
  margin-left: 10px;
  font-size: 12px;
  color: #9ca3af;
}
.le-bar-actions {
  display: flex;
  gap: 8px;
}
.le-panel {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  padding: 10px;
  min-height: 120px;
}
/* （2026-12-05 23:58）实时预览面板 */
.le-preview {
  margin-bottom: 14px;
  min-height: 0;
}
.le-preview-head {
  gap: 10px;
}
.le-preview-ctl {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.le-preview-zoom {
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  min-width: 38px;
  text-align: right;
}
.le-preview-slider {
  width: 150px;
}
.le-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
  margin-bottom: 8px;
}
.le-add-child {
  margin-left: auto;
}
.le-line {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  padding: 8px 10px;
  margin-bottom: 8px;
  cursor: pointer;
  transition: all 0.15s;
}
.le-line:hover {
  border-color: var(--el-color-primary-light-5);
}
.le-line.is-active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.le-line-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.le-line-name {
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.le-line-meta {
  font-size: 12px;
  color: #9ca3af;
}
.le-line-ctl {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  flex-wrap: wrap;
}
.le-child {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  margin-bottom: 8px;
}
.le-child-name {
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.le-child-sub {
  font-size: 11px;
  color: #9ca3af;
}
.le-child-ctl {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.le-push {
  margin-top: 14px;
}
.le-push-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.le-push-select {
  width: 260px;
}
.le-push-result {
  font-size: 12px;
  color: var(--el-color-success);
}
.le-push-tip {
  margin-top: 8px;
  font-size: 12px;
  color: #9ca3af;
}
.field-summary {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-light);
  border-radius: 8px;
  padding: 8px 10px;
  line-height: 1.6;
}
.field-error {
  font-size: 12px;
  color: var(--el-color-warning);
  line-height: 1.6;
}
.field-form {
  max-height: 46vh;
  overflow-y: auto;
  padding-right: 6px;
}
.field-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 6px 0;
  border-bottom: 1px dashed var(--el-border-color-lighter);
}
.field-row:last-child {
  border-bottom: none;
}
.field-label {
  flex: 0 0 42%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  padding-top: 4px;
  word-break: break-word;
}
.field-name {
  font-weight: 500;
}
.field-control {
  flex: 1;
  min-width: 0;
}
.picker-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}
.picker-group {
  margin-bottom: 12px;
}
.picker-group-name {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 2px;
  font-size: 13px;
  font-weight: 600;
  color: #374151;
  border-bottom: 1px solid #f1f3f5;
}
.picker-plugin-version {
  font-size: 11px;
  font-weight: 400;
  color: #9ca3af;
}
.picker-group-count {
  margin-left: auto;
  font-size: 11px;
  font-weight: 400;
  color: #9ca3af;
}
.picker-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  cursor: pointer;
}
.picker-item:hover {
  background: var(--mi-brand-light, #eef2ff);
}
.picker-item-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.picker-item-name {
  font-size: 13px;
  color: #1f2937;
}
.picker-item-desc {
  font-size: 11px;
  color: #9ca3af;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.picker-item-tags {
  flex-shrink: 0;
  margin-left: auto;
}
.picker-manual {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #f1f3f5;
}
.picker-manual-hint {
  font-size: 11px;
  color: #9ca3af;
}
.picker-silent {
  margin-top: 16px;
  padding-top: 10px;
  border-top: 1px dashed #e5e7eb;
  opacity: 0.75;
}
.picker-silent-hint {
  padding: 6px 2px;
  font-size: 11px;
  line-height: 1.6;
  color: #9ca3af;
}
.picker-silent-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  font-size: 12px;
  color: #6b7280;
}
</style>
