<template>
  <!-- （2026-12-05 22:05）整块挂到 body：新版布局的内容区带 backdrop-filter，会生成
       包含块与层叠上下文，留在原地时右下角按钮会被卡片盖住 / 被裁掉（用户反馈
       「右下角三个点没了」）。定位改由 .help-fab / .help-list-pop 自己负责。 -->
  <Teleport to="body">
    <Transition name="slide-up">
      <div v-if="showExtra" class="help-list-pop">
        <div class="help-list">
          <el-button
            round
            type="primary"
            size="large"
            class="help-btn"
            style="margin-left: 0"
            @click="
              openExternalLink('https://github.com/HeyCrab3/MornheIsland')
            "
          >
            <el-icon class="mr-2"><Star /></el-icon>
            {{ $t('components.layouts.helpbuttons.extra.starUs') }}
          </el-button>
          <el-button
            round
            size="large"
            class="help-btn"
            style="margin-left: 0"
            @click="
              showDialog = true;
              showExtra = false;
              getData()
            "
          >
            <el-icon class="mr-2"><Tools /></el-icon>
            {{ $t('components.layouts.helpbuttons.diagnosticInfo') }}
          </el-button>
          <el-button
            @click="openExternalLink('https://qm.qq.com/q/rgRifYcGvm')"
            round
            size="large"
            class="help-btn"
            style="margin-left: 0"
          >
            <el-icon class="mr-2"><ChatDotRound /></el-icon>
            {{ $t('components.layouts.helpbuttons.extra.qqGroup') }}
          </el-button>
          <el-button
            round
            size="large"
            class="help-btn"
            style="margin-left: 0"
            @click="startTourHere"
          >
            <el-icon class="mr-2"><Guide /></el-icon>
            {{ $t('tour.common.replay') }}
          </el-button>
          <el-button
            @click="
              openExternalLink(
                'https://my.feishu.cn/wiki/BSvhwVQBdi3KxwkDxRuco1XRnQf?from=from_copylink',
              )
            "
            round
            size="large"
            class="help-btn"
            style="margin-left: 0"
          >
            <el-icon class="mr-2"><Help /></el-icon>
            {{ $t('components.layouts.helpbuttons.extra.helpCenter') }}
          </el-button>
          <el-button
            @click="openExternalLink('https://1087.3cx.cloud/crab')"
            round
            size="large"
            class="help-btn"
            style="margin-left: 0"
          >
            <el-icon class="mr-2"><Service /></el-icon>
            {{ $t('components.layouts.helpbuttons.extra.customerSupport') }}
          </el-button>
        </div>
      </div>
    </Transition>
    <div class="help-fab">
      <el-button circle size="large" type="primary" @click="showExtra = !showExtra">
        <el-icon><Transition name="fade"><More v-if="!showExtra" /><Close v-else /></Transition></el-icon>
      </el-button>
    </div>
  </Teleport>
  <!-- （2026-12-18 22:40）优化了一下诊断信息当中对于用户信息的获取，尽量避免 userId 是空置，同时为确保 onMounted 正常执行 诊断信息的dialog会在用户关闭之后销毁 -->
  <ResponsiveDrawer v-model:open="showDialog" :title="$t('components.layouts.helpbuttons.diagnosticInfo')">
    <el-alert
      :title="$t('components.layouts.helpbuttons.diagnosticPrivacyHint')"
      show-icon
      type="warning"
      class="mb-2"
    />
    <el-alert v-if="error" type="error" show-icon :title="t('components.layouts.helpbuttons.extra.fetchFingerprintFailed', { error })" class="mb-2"/>
    <p class="my-2">{{ $t('components.layouts.helpbuttons.extra.visitorId') }} {{data?.visitor_id}}</p>
    <p class="my-2">{{ $t('components.layouts.helpbuttons.extra.sessionId') }} {{data?.event_id}}</p>
    <p class="my-2">{{ $t('components.layouts.helpbuttons.extra.userAgent') }} {{diagnosedData.userAgent}}</p>
    <p class="my-2">{{ $t('components.layouts.helpbuttons.extra.platform') }} {{diagnosedData.platform}}</p>
    <p class="my-2">{{ $t('components.layouts.helpbuttons.extra.userId') }} {{store.userId}}</p>
    <p class="my-2">{{ $t('components.layouts.helpbuttons.extra.time') }} {{diagnosedData.time}}</p>
  </ResponsiveDrawer>
</template>

<style>
/* （2026-12-05 22:05）Teleport 到 body 后自己定位：比内容区高一层，
   但不挡住 el-dialog（2000+）与 el-tour（4000） */
.help-fab {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 1800;
}
.help-list-pop {
  position: fixed;
  right: 24px;
  bottom: 84px;
  z-index: 1801;
}
.help-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  white-space: nowrap;
}
.help-btn {
  display: inline-flex;
  margin-left: 0;
}
</style>

<script setup lang="ts">
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";
import {
  Service,
  More,
  Close,
  Help,
  ChatDotRound,
  Star,
  Tools,
  Guide,
} from "@element-plus/icons-vue";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { useUserStore } from "@/stores/user";
import { useVisitorData } from "@fingerprint/vue";
import { useRoute } from "#imports";
import { startTourForPath, tourIdForPath } from "@/composables/useTour";

const { t } = useI18n();
const route = useRoute();

/** 帮助菜单里的「功能导览」：强制重播当前页面这条；没有导览的页面给出提示 */
function startTourHere() {
  showExtra.value = false;
  if (!tourIdForPath(route.path)) {
    ElMessage.info(t("tour.common.none"));
    return;
  }
  startTourForPath(route.path, true);
}

const store = useUserStore();
const showExtra = ref(false);
const showDialog = ref(false);
const diagnosedData = ref({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    time: new Date().toISOString(),
})

const openExternalLink = (url: string) => {
  window.open(url, "_blank");
  showExtra.value = false;
};

const { data, error, isLoading, getData } = useVisitorData({
  immediate: false,
});

onMounted(() => {
  // （2026-12-05 22:38）首次挂载时预取一次，避免用户点「诊断信息」时卡顿
  getData();
  diagnosedData.value = {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    time: new Date().toISOString(),
  }
});
</script>

<style scoped>
.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 200ms ease;
}
.slide-up-enter-from {
  opacity: 0;
  transform: translateY(8px) scale(0.98);
}
.slide-up-enter-to {
  opacity: 1;
  transform: translateY(0) scale(1);
}
.slide-up-leave-from {
  opacity: 1;
  transform: translateY(0) scale(1);
}
.slide-up-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.98);
}
</style>
