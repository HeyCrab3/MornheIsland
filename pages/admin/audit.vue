<template>
  <div>
    <div class="flex items-start justify-between mb-5 flex-wrap gap-3">
      <div>
        <h1 class="text-2xl font-semibold mb-1">登录审计</h1>
        <p class="text-sm text-gray-500">
          全站登录与敏感操作记录。日志长期保留（不设过期），用于排查盗号、撞库与误操作。
        </p>
      </div>
      <el-button :loading="loading" @click="search">刷新</el-button>
    </div>

    <el-alert v-if="!isAdmin" type="warning" :closable="false" show-icon class="mb-4 max-w-4xl">
      <template #title>没有管理员权限</template>
      这个页面只对 JWT 里带 <code>admin: true</code> 的账号开放。
    </el-alert>

    <template v-else>
      <el-card shadow="never" class="mb-4">
        <div class="flex flex-wrap items-center gap-2">
          <el-input
            v-model="q"
            placeholder="账号名 / IP / 说明 / 账号 ID"
            clearable
            class="!w-64"
            @keyup.enter="search"
            @clear="search"
          />
          <el-select v-model="event" clearable placeholder="全部事件" class="!w-44" @change="search">
            <el-option
              v-for="e in eventOptions"
              :key="e.value"
              :value="e.value"
              :label="e.count ? `${e.label}（${e.count}）` : e.label"
            />
          </el-select>
          <el-select v-model="success" class="!w-32" @change="search">
            <el-option value="" label="全部结果" />
            <el-option value="1" label="仅成功" />
            <el-option value="0" label="仅失败" />
          </el-select>
          <el-date-picker
            v-model="range"
            type="daterange"
            value-format="YYYY-MM-DD"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            class="!w-64"
            @change="search"
          />
          <el-checkbox v-model="onlyNewIp" @change="search">只看新 IP 登录</el-checkbox>
          <el-button type="primary" plain @click="search">查询</el-button>
          <el-button text @click="reset">重置</el-button>
        </div>
      </el-card>

      <el-card v-loading="loading" shadow="never">
        <el-table :data="rows" size="small" empty-text="没有匹配的记录">
          <el-table-column label="时间" width="150">
            <template #default="{ row }">
              <span class="text-xs">{{ fmt(row.at) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="账号" min-width="160">
            <template #default="{ row }">
              <div class="text-sm">{{ row.userName || "（匿名）" }}</div>
              <div class="text-xs text-gray-400 font-mono">{{ row.userId || "—" }}</div>
            </template>
          </el-table-column>
          <el-table-column label="事件" width="120">
            <template #default="{ row }">
              <el-tag :type="eventType(row.event)" size="small" effect="plain">{{ eventLabel(row.event) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="结果" width="70">
            <template #default="{ row }">
              <el-tag :type="row.success ? 'success' : 'danger'" size="small" effect="plain">
                {{ row.success ? "成功" : "失败" }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="IP" width="140">
            <template #default="{ row }">
              <span class="text-xs font-mono">{{ row.ip || "—" }}</span>
              <el-tag v-if="row.newIp" size="small" type="warning" effect="plain" class="ml-1">新</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="说明" min-width="200">
            <template #default="{ row }">
              <span class="text-xs text-gray-500">{{ row.detail || "—" }}</span>
            </template>
          </el-table-column>
          <el-table-column label="客户端" width="80">
            <template #default="{ row }">
              <el-tooltip :content="row.ua || '（无）'" placement="top">
                <span class="text-xs text-gray-400">{{ shortUa(row.ua) }}</span>
              </el-tooltip>
            </template>
          </el-table-column>
        </el-table>

        <div class="flex justify-end mt-4">
          <el-pagination
            v-model:current-page="page"
            v-model:page-size="limit"
            :page-sizes="[20, 50, 100, 200]"
            :total="total"
            background
            layout="total, sizes, prev, pager, next, jumper"
            @current-change="load"
            @size-change="onSizeChange"
          />
        </div>
      </el-card>
    </template>
  </div>
</template>

<script setup lang="ts">
import api from "@/util/api";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.adminAudit" });

const userStore = useUserStore();
const isAdmin = computed(() => userStore.isAdmin);

const loading = ref(false);
const rows = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const limit = ref(50);

const q = ref("");
const event = ref("");
const success = ref("");
const range = ref<string[] | null>(null);
const onlyNewIp = ref(false);
const eventOptions = ref<any[]>([]);

const EVENT_LABELS: Record<string, string> = {
  login: "登录成功",
  login_fail: "登录失败",
  logout: "退出登录",
  reauth: "敏感操作复核",
  reauth_fail: "复核失败",
  token_revoke: "令牌吊销",
  sensitive: "敏感操作",
  mfa_enable: "开启两步验证",
  mfa_disable: "关闭两步验证",
  mfa_fail: "动态码错误",
};

function eventLabel(e: string) {
  return EVENT_LABELS[e] || e || "—";
}

function eventType(e: string) {
  if (e === "login_fail" || e === "mfa_fail" || e === "reauth_fail") return "danger";
  if (e === "sensitive" || e === "token_revoke" || e === "mfa_disable") return "warning";
  if (e === "login" || e === "mfa_enable") return "success";
  return "info";
}

function shortUa(ua: string) {
  if (!ua) return "—";
  if (/MicroMessenger/i.test(ua)) return "微信";
  if (/Edg\//.test(ua)) return "Edge";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Chrome\//.test(ua)) return ua.includes("Android") || ua.includes("iPhone") ? "手机浏览器" : "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  if (/curl|node|python/i.test(ua)) return "脚本";
  return "其他";
}

function fmt(v: any) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("zh-CN", { hour12: false });
}

function params() {
  return {
    q: q.value,
    event: event.value,
    success: success.value,
    newIp: onlyNewIp.value ? "1" : "",
    from: range.value?.[0] || "",
    to: range.value?.[1] || "",
    page: page.value,
    limit: limit.value,
  };
}

async function load() {
  if (!isAdmin.value) return;
  loading.value = true;
  try {
    const res: any = await api.get("/v1/console/admin/audit", { params: params() });
    rows.value = res?.logs || [];
    total.value = res?.total || 0;
    if (res?.page && res.page !== page.value) page.value = res.page;
    eventOptions.value = res?.eventOptions || [];
  } catch {
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

function search() {
  page.value = 1;
  load();
}

function onSizeChange() {
  page.value = 1;
  load();
}

function reset() {
  q.value = "";
  event.value = "";
  success.value = "";
  range.value = null;
  onlyNewIp.value = false;
  search();
}

onMounted(load);
</script>
