<template>
  <!-- 极验的挂载点。未启用时不渲染任何东西，调用方也不用改代码 -->
  <div v-if="enabled" ref="host" class="geetest-host mt-3"></div>
</template>

<script setup lang="ts">
/**
 * 极验 v4 行为验证（bind 模式，内嵌在表单里）。
 *
 * 后端没配 GEETEST_ID/GEETEST_KEY 时 `enabled=false`，verify() 直接返回 null，
 * 调用方把 null 原样传给接口即可 —— 服务端同样短路。这样同一份前端代码
 * 在有凭据 / 无凭据两种环境下都能跑。
 *
 * 只用在没有 SSO 兜底的入口（子账户密码登录、代登录码）。
 */
const emit = defineEmits<{ (e: "change", enabled: boolean): void }>();

const host = ref<HTMLElement | null>(null);
const enabled = ref(false);
const captchaId = ref("");
const solved = ref(false);

let instance: any = null;
let scriptPromise: Promise<void> | null = null;
let lastValidate: Record<string, string> | null = null;

function loadScript(): Promise<void> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const w = window as any;
    if (w.initGeetest4) return resolve();
    const s = document.createElement("script");
    s.src = "https://static.geetest.com/v4/gt4.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("极验脚本加载失败"));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

onMounted(async () => {
  let cfg: any = null;
  try {
    const res: any = await $fetch("/api/v1/public/geetest/config");
    cfg = (res as any)?.data ?? res;
  } catch {
    return; // 拿不到配置就当作未启用，不能让登录页因为验证码挂掉
  }
  if (!cfg?.enabled || !cfg?.captchaId) return;

  captchaId.value = cfg.captchaId;
  enabled.value = true;
  emit("change", true);
  await nextTick();

  try {
    await loadScript();
    const w = window as any;
    w.initGeetest4({ captchaId: captchaId.value, product: "bind" }, (cap: any) => {
      instance = cap;
      if (host.value) cap.appendTo(host.value);
      cap.onSuccess?.(() => {
        lastValidate = cap.getValidate?.() || null;
        solved.value = !!lastValidate;
      });
      cap.onError?.(() => {
        lastValidate = null;
        solved.value = false;
      });
    });
  } catch {
    enabled.value = false;
    emit("change", false);
  }
});

/**
 * 取本次验证结果。未启用或没通过时返回 null；
 * 调用方把结果放进请求体的 `geetest` 字段，服务端再二次校验。
 */
function verify(): Record<string, string> | null {
  if (!enabled.value) return null;
  return lastValidate;
}

/** 一次验证结果只能用一次，服务端拒绝后要重新做 */
function reset() {
  lastValidate = null;
  solved.value = false;
  instance?.reset?.();
}

defineExpose({ verify, reset, enabled, solved });
</script>

<style scoped>
.geetest-host {
  /* 极验自己往这里插 iframe，容器不设高度 */
  line-height: 0;
}
</style>
