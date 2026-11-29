<template>
  <div>
    <div class="flex items-center justify-between mb-5">
      <div>
        <h1 class="text-2xl font-semibold mb-1">{{ $t('sidebar.items.classes') }}</h1>
        <p class="text-sm text-gray-500">
          {{ $t('pages.classes.index.extra.subtitle') }}
        </p>
      </div>
      <el-button type="primary" @click="showCreate = true">
        <el-icon class="mr-1"><Plus /></el-icon>{{ $t('pages.classes.index.createClass') }}
      </el-button>
    </div>

    <el-alert type="error" class="mb-4" :closable="false">
      <template #title>
        <span class="font-medium">{{ $t("pages.classes.thirdParty.title") }}</span>
      </template>
      <div class="text-xs leading-relaxed">
        <p>{{ $t("pages.classes.thirdParty.p1") }}</p>
        <p>{{ $t("pages.classes.thirdParty.p2") }}</p>
        <p>{{ $t("pages.classes.thirdParty.p3") }}</p>
        <p>{{ $t("pages.classes.thirdParty.p4") }}</p>
      </div>
    </el-alert>

    <!-- 同机构班级升级提示（用户主动点击，不做任何自动迁移） -->
    <el-alert
      v-for="c in schoolCandidates"
      :key="c.normalizedName"
      type="info"
      :closable="false"
      show-icon
      class="mb-4 school-hint"
    >
      <template #title>
        {{ $t('pages.classes.index.extra.hintTitle', { org: c.orgName, n: c.classCount }) }}
      </template>
      <div class="text-xs leading-relaxed">
        {{ $t('pages.classes.index.extra.hintBody', { n: c.classCount }) }}
        <span v-if="c.sharedResources.length">{{ $t('pages.classes.index.extra.hintResources', { n: c.sharedResources.length }) }}</span>
        <span v-if="c.devices.length">
          {{ $t('pages.classes.index.extra.hintDevices', { devices: c.devices.length, online: c.onlineDeviceCount }) }}
        </span>
      </div>
      <div class="mt-2">
        <el-button size="small" type="primary" @click="openUpgrade(c)">{{ $t('pages.classes.index.extra.reviewAndUpgrade') }}</el-button>
      </div>
    </el-alert>

    <!-- 班级卡片网格 -->
    <div v-loading="loading" class="min-h-40">
      <div
        v-if="classes.length"
        class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
      >
        <el-card
          v-for="cls in classes"
          :key="cls._id"
          shadow="hover"
          class="class-card"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-3 min-w-0">
              <div class="class-avatar">
                {{ (cls.name || cls.identity || "?").charAt(0) }}
              </div>
              <div class="min-w-0">
                <div class="font-semibold text-base truncate">
                  {{ cls.name || cls.identity }}
                </div>
                <div class="text-xs text-gray-400 font-mono truncate">
                  {{ cls.identity }}
                </div>
              </div>
            </div>
            <el-tag
              v-if="cls.orgName"
              size="small"
              type="info"
              effect="plain"
              class="shrink-0"
            >
              {{ cls.orgName }}
            </el-tag>
          </div>

          <!-- 资源关联进度 -->
          <div class="mt-4">
            <div
              class="flex items-center justify-between text-xs text-gray-400 mb-1.5"
            >
              <span>{{ $t('pages.classes.id.requiredResources') }}</span>
              <span>{{ requiredLinked(cls) }} / {{ REQUIRED_KEYS.length }}</span>
            </div>
            <el-progress
              :percentage="(requiredLinked(cls) / REQUIRED_KEYS.length) * 100"
              :show-text="false"
              :stroke-width="6"
            />
            <div class="mt-1.5 text-xs text-gray-400">
              {{ cls.policyId ? $t('pages.classes.index.policyLinked') : $t('pages.classes.index.policyNotLinkedOptional') }}
            </div>
          </div>

          <div class="mt-4 flex items-center gap-1.5">
            <el-button
              size="small"
              type="primary"
              @click="navigateTo(`/classes/${cls._id}`)"
            >
              {{ $t('pages.classes.index.extra.manage') }}
            </el-button>
            <template v-if="canDeploy(cls)">
              <el-button size="small" @click="openPreset(cls)">
                <el-icon class="mr-0.5"><Download /></el-icon>{{ $t('pages.classes.index.extra.deployConfig') }}
              </el-button>
            </template>
            <template v-else>
              <el-tooltip
                :content="$t('pages.classes.index.linkResourcesBeforePush')"
                placement="top"
              >
                <el-button size="small" disabled>
                  <el-icon class="mr-0.5"><Download /></el-icon>{{ $t('pages.classes.index.extra.deployConfig') }}
                </el-button>
              </el-tooltip>
            </template>
            <el-popconfirm
              :title="$t('pages.classes.index.confirmDeleteClass')"
              @confirm="remove(cls._id)"
            >
              <template #reference>
                <el-button size="small" text type="danger">{{ $t('components.resourceeditor.delete') }}</el-button>
              </template>
            </el-popconfirm>
          </div>
        </el-card>
      </div>

      <el-empty
        v-else
        :image-size="100"
        :description="$t('pages.classes.index.noClassesHint')"
      />
    </div>

    <!-- 新建班级弹窗 -->
    <el-dialog v-model="showCreate" :title="$t('pages.classes.index.createClass')" width="420px">
      <el-form :model="form" label-position="top">
        <el-form-item :label="$t('pages.classes.index.classIdentity')" required>
          <el-input v-model="form.identity" :placeholder="$t('pages.classes.index.classIdentityExample')" />
        </el-form-item>
        <el-form-item :label="$t('pages.classes.index.className')" required>
          <el-input v-model="form.name" :placeholder="$t('pages.classes.index.classNameExample')" />
        </el-form-item>
        <el-form-item :label="$t('pages.classes.index.organization')">
          <el-input v-model="form.orgName" :placeholder="$t('pages.classes.index.organizationExample')" />
        </el-form-item>
        <el-form-item :label="$t('pages.classes.index.schoolOptional')">
          <el-select v-model="form.schoolId" :placeholder="$t('pages.classes.index.noSchoolMeansPersonal')" clearable class="w-full">
            <el-option v-for="s in mySchools" :key="s.id" :label="s.name" :value="s.id" />
          </el-select>
          <div class="text-xs text-gray-400 mt-1">
            {{ $t('pages.classes.index.extra.schoolLinkHint') }}
            <span v-if="!mySchools.length">
              {{ $t('pages.classes.index.extra.noSchoolHint') }}
            </span>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showCreate = false">{{ $t('reauth.cancel') }}</el-button>
        <el-button type="primary" :loading="creating" @click="create"
          >{{ $t('components.resourceeditor.confirm') }}</el-button
        >
      </template>
    </el-dialog>

    <!-- 升级为学校维度 -->
    <el-dialog v-model="showUpgrade" :title="$t('pages.classes.index.upgradeToSchoolManagement')" width="560px">
      <div v-if="upgradeTarget" class="space-y-3 text-sm">
        <div>
          <div class="text-xs text-gray-400 mb-1">{{ $t('pages.classes.index.extra.upgradeIncludes', { n: upgradeTarget.classCount }) }}</div>
          <div class="flex flex-wrap gap-1">
            <el-tag v-for="c in upgradeTarget.classes" :key="c.id" size="small" effect="plain">
              {{ c.name || c.identity }}
            </el-tag>
          </div>
        </div>

        <div>
          <div class="text-xs text-gray-400 mb-1">
            {{ $t('pages.classes.index.extra.upgradeSharedTitle', { n: upgradeTarget.sharedResources.length }) }}
          </div>
          <div v-if="upgradeTarget.sharedResources.length" class="space-y-1">
            <div
              v-for="r in upgradeTarget.sharedResources"
              :key="r.type + r.id"
              class="flex items-center justify-between gap-2 text-xs"
            >
              <span class="truncate">{{ r.label }} · {{ r.name }}</span>
              <span class="text-gray-400 shrink-0">{{ $t('pages.classes.index.extra.usedByClasses', { n: r.usedByCount }) }}</span>
            </div>
          </div>
          <div v-else class="text-xs text-gray-400">{{ $t('pages.classes.index.extra.noSharedResources') }}</div>
        </div>

        <div>
          <div class="text-xs text-gray-400 mb-1">
            {{ $t('pages.classes.index.extra.upgradeDevicesTitle', { devices: upgradeTarget.devices.length, online: upgradeTarget.onlineDeviceCount }) }}
          </div>
          <div v-if="upgradeTarget.devices.length" class="space-y-1">
            <div
              v-for="d in upgradeTarget.devices"
              :key="d.cuid"
              class="flex items-center justify-between gap-2 text-xs"
            >
              <span class="truncate">{{ d.className || d.identity || d.cuid }}</span>
              <el-tag size="small" :type="d.online ? 'success' : 'info'" effect="plain">
                {{ d.online ? $t('dashboard.online') : $t('dashboard.offline') }}
              </el-tag>
            </div>
          </div>
          <div v-else class="text-xs text-gray-400">{{ $t('pages.classes.index.extra.noLinkedDevices') }}</div>
        </div>

        <div>
          <div class="text-xs text-gray-400 mb-1">{{ $t('pages.schools.id.schoolName') }}</div>
          <el-input v-model="upgradeName" :placeholder="$t('pages.classes.index.organizationExample')" />
        </div>

        <div class="text-xs text-gray-400 leading-relaxed">
          {{ $t('pages.classes.index.extra.upgradeScopeHint') }}
        </div>
      </div>
      <template #footer>
        <el-button @click="showUpgrade = false">{{ $t('reauth.cancel') }}</el-button>
        <el-button type="primary" :loading="upgrading" @click="doUpgrade">{{ $t('pages.classes.index.extra.confirmUpgrade') }}</el-button>
      </template>
    </el-dialog>

    <!-- 下发配置弹窗 -->
    <ResponsiveDrawer v-model:open="showPreset" :title="$t('pages.classes.index.extra.presetDrawerTitle', { name: currentActiveRow.name })">
      <div class="py-2">
        <!-- 加入模式 -->
        <div class="mb-4">
          <div class="text-sm font-medium mb-2">{{ $t('pages.classes.index.extra.joinMode') }}</div>
          <el-radio-group v-model="presetMode" class="mb-3">
            <el-radio-button value="serverless">{{ $t('pages.classes.index.extra.staticConfig') }}</el-radio-button>
            <el-radio-button value="grpc">{{ $t('pages.classes.index.extra.grpcServer') }}</el-radio-button>
          </el-radio-group>
          <div v-if="presetMode === 'grpc'">
            <el-input v-model="grpcAddress" size="small" :placeholder="$t('pages.classes.index.hostUrlExample')">
              <template #prepend>{{ $t('pages.classes.index.extra.grpcAddress') }}</template>
            </el-input>
            <div class="text-xs text-gray-400 mt-1">{{ $t('pages.classes.index.extra.grpcModeHint') }}</div>
            <GrpcProxyNotice :address="grpcAddress" />
          </div>
        </div>

        <!-- 插件分发的前提：先手动装一次引导插件 -->
        <el-alert v-if="bootstrapUrl && presetMode === 'grpc'" type="info" :closable="false" class="my-4">
          <template #title>{{ $t('pages.classes.index.extra.bootstrapTitle') }}</template>
          <div class="text-xs leading-relaxed">
            {{ $t('pages.classes.index.extra.bootstrapHint') }}
            <div class="flex items-center gap-2 mt-2 flex-wrap">
              <el-input :model-value="bootstrapUrl" size="small" readonly class="max-w-md" />
              <el-button size="small" @click="copyBootstrapUrl">{{ $t('pages.classes.index.extra.copy') }}</el-button>
              <el-button size="small" type="primary" plain @click="openBootstrapUrl">{{ $t('pages.classes.index.extra.download') }}</el-button>
            </div>
          </div>
        </el-alert>

        <p>{{ $t('pages.classes.index.extra.threeStepsHint') }}</p>
        <el-steps direction="vertical" class="mt-4" style="height: 220px">
          <el-step
            :title="$t('pages.classes.index.downloadConfigFile')"
            :description="$t('pages.classes.index.extra.stepDownloadDesc', { name: currentActiveRow.name })"
          />
          <el-step
            :title="$t('pages.classes.index.installToClassIsland')"
            :description="$t('pages.classes.index.extra.stepInstallDesc', { name: currentActiveRow.name })"
          />
          <el-step
            :title="$t('pages.classes.index.configComplete')"
            :description="$t('pages.classes.index.configSuccessHint')"
          />
        </el-steps>
      </div>
      <template #footer>
        <el-button type="primary" @click="doDownloadPreset">{{ $t('pages.classes.index.downloadConfigFile') }}</el-button>
      </template>
    </ResponsiveDrawer>
  </div>
</template>

<script setup lang="ts">
import { Plus, Download } from "@element-plus/icons-vue";
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.classes" });

const { downloadPreset, defaultGrpcAddress, loadGrpcEndpoint, grpcEndpoint } = useManagementPreset();
const {
  url: bootstrapUrl,
  loaded: bootstrapLoaded,
  fetchUrl: fetchBootstrapUrl,
  copy: copyBootstrapUrl,
  open: openBootstrapUrl,
} = useBootstrapPlugin();

const currentActiveRow = ref<any>({});
const showPreset = ref(false);
const presetMode = ref<"serverless" | "grpc">("serverless");
const grpcAddress = ref("");

const loading = ref(false);
const creating = ref(false);
const showCreate = ref(false);
const classes = ref<any[]>([]);

const form = reactive({ identity: "", name: "", orgName: "", schoolId: "" });
/** 我加入的学校，供新建班级时可选关联 */
const mySchools = ref<any[]>([]);

/**
 * 下发前必须关联的资源（和班级详情页的 required 字段保持一致）。
 * 策略可选，不计入门槛。
 *
 * 注意这里刻意不包含 settingsId：详情页没有「设置」入口，只有备份导入会带进来，
 * 而旧代码把它算进 linkedCount、模板却写死 /4 和 ==4，
 * 于是一旦某班从备份恢复了设置，计数变成 5，部署按钮就永久置灰。
 */
const REQUIRED_KEYS = ["classplanId", "timelayoutId", "subjectsId"];

function requiredLinked(cls: any): number {
  return REQUIRED_KEYS.filter((k) => cls[k]).length;
}

function canDeploy(cls: any): boolean {
  return requiredLinked(cls) === REQUIRED_KEYS.length;
}

async function openPreset(cls: any) {
  currentActiveRow.value = cls;
  if (!grpcAddress.value) grpcAddress.value = defaultGrpcAddress();
  if (!bootstrapLoaded.value) fetchBootstrapUrl();
  // 服务端可能配了 public_grpc_address，拿到后刷新默认值
  if (!grpcEndpoint.value.loaded) {
    const initial = grpcAddress.value;
    await loadGrpcEndpoint();
    if (grpcAddress.value === initial) grpcAddress.value = defaultGrpcAddress();
  }
  showPreset.value = true;
}

function doDownloadPreset() {
  downloadPreset(currentActiveRow.value, presetMode.value, grpcAddress.value);
  ElMessage.success(t("pages.backup.downloadStarted"));
}

async function fetchClasses() {
  loading.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/class/list", {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    });
    classes.value = res.data || [];
  } finally {
    loading.value = false;
  }
}

async function create() {
  if (!form.identity || !form.name) {
    ElMessage.warning(t("pages.classes.index.enterClassIdentityAndName"));
    return;
  }
  creating.value = true;
  try {
    await $fetch("/api/v1/console/ci/class", {
      method: "POST",
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      // schoolId 为空串时不传，后端按"不关联学校"处理
      body: { ...form, schoolId: form.schoolId || undefined },
    });
    ElMessage.success(t("pages.classes.index.createdSuccessfully"));
    showCreate.value = false;
    form.identity = "";
    form.name = "";
    form.orgName = "";
    form.schoolId = "";
    await fetchClasses();
  } catch {
    ElMessage.error(t("components.resourcelist.createFailed"));
  } finally {
    creating.value = false;
  }
}

async function remove(id: string) {
  try {
    await $fetch(`/api/v1/console/ci/class/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    });
    ElMessage.success(t("components.resourceeditor.deleted"));
    await fetchClasses();
  } catch {
    ElMessage.error(t("composables.useciresource.deleteFailed"));
  }
}

// ── 同机构班级 → 升级为学校维度（用户主动，不做自动迁移）──
const schoolCandidates = ref<any[]>([]);
const showUpgrade = ref(false);
const upgrading = ref(false);
const upgradeTarget = ref<any>(null);
const upgradeName = ref("");

async function fetchSchoolCandidates() {
  try {
    const res: any = await $fetch("/api/v1/console/ci/schools/candidates", {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    });
    schoolCandidates.value = res?.data?.candidates || [];
  } catch {
    // 拿不到就不显示提示，不影响班级管理本身
    schoolCandidates.value = [];
  }
}

function openUpgrade(c: any) {
  upgradeTarget.value = c;
  upgradeName.value = c.orgName || "";
  showUpgrade.value = true;
}

async function doUpgrade() {
  const target = upgradeTarget.value;
  if (!target) return;
  upgrading.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/schools/upgrade", {
      method: "POST",
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      body: {
        classIds: target.classes.map((x: any) => x.id),
        schoolName: upgradeName.value.trim() || target.orgName,
      },
    });
    const d = res?.data || {};
    ElMessage.success(
      t("pages.classes.index.extra.upgradeSuccess", { name: d.schoolName, classes: d.linkedClasses, resources: d.adoptedResources, devices: d.devices }),
    );
    showUpgrade.value = false;
    await Promise.all([fetchClasses(), fetchSchoolCandidates()]);
  } catch (e: any) {
    // 409 + needInvite：同名学校已被别人创建，不能用「同名机构」硬并进去
    if (e?.data?.data?.needInvite || e?.data?.code === 409) {
      ElMessageBox.alert(
        e?.data?.msg ||
          t("pages.classes.index.schoolCreatedByAnotherAccount"),
        t("pages.classes.index.inviteLinkRequired"),
        { type: "warning", confirmButtonText: t("composables.useciresource.gotIt") },
      ).catch(() => {});
      return;
    }
    ElMessage.error(e?.data?.msg || t("pages.classes.index.upgradeFailed"));
  } finally {
    upgrading.value = false;
  }
}

/** 拉取我加入的学校，供「归属学校」下拉使用 */
async function fetchMySchools() {
  try {
    const res: any = await $fetch("/api/v1/console/ci/schools", {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    });
    mySchools.value = Array.isArray(res?.data) ? res.data : [];
  } catch {
    mySchools.value = [];
  }
}

onMounted(() => {
  fetchClasses();
  fetchSchoolCandidates();
  fetchMySchools();
});
</script>

<style scoped>
.class-card {
  border-radius: 12px;
  transition:
    transform 0.15s ease,
    box-shadow 0.15s ease;
}
.class-card:hover {
  transform: translateY(-2px);
}
.class-card :deep(.el-card__body) {
  padding: 18px;
}
.class-avatar {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: var(--mi-brand-light);
  color: var(--mi-brand-deep);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 20px;
  flex-shrink: 0;
}
</style>
