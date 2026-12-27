<template>
  <ResponsiveDrawer v-model:open="open" :title="t('nav.appearance')">
    <div class="space-y-5">
      <div>
        <div class="text-sm font-medium mb-2">{{ t('nav.appearanceWallpaper') }}</div>
        <div class="flex items-center gap-2">
          <el-button size="small" @click="pick">{{ t('nav.appearanceUpload') }}</el-button>
          <el-button size="small" :disabled="!prefs.wallpaper" @click="update({ wallpaper: null })">
            {{ t('nav.appearanceClear') }}
          </el-button>
          <input ref="fileRef" type="file" accept="image/*" class="hidden" @change="onFile" />
        </div>
        <div class="text-xs text-gray-400 mt-1">{{ t('nav.appearanceHint') }}</div>
      </div>

      <div>
        <div class="text-sm font-medium mb-1">{{ t('nav.appearanceBlur') }}</div>
        <el-slider
          :model-value="prefs.blur"
          :min="0"
          :max="20"
          :step="1"
          :disabled="!prefs.wallpaper"
          @update:model-value="(v: any) => update({ blur: Number(v) })"
        />
      </div>

      <div>
        <div class="text-sm font-medium mb-1">{{ t('nav.appearanceOpacity') }}</div>
        <el-slider
          :model-value="prefs.opacity"
          :min="minOpacity"
          :max="1"
          :step="0.05"
          :disabled="!prefs.wallpaper"
          @update:model-value="(v: any) => update({ opacity: Number(v) })"
        />
      </div>

      <!-- （2026-12-05 20:00）液态玻璃：毛玻璃之上再叠加饱和度与掠射高光 -->
      <div class="flex items-center justify-between">
        <div>
          <div class="text-sm font-medium">{{ t('nav.appearanceLiquid') }}</div>
          <div class="text-xs text-gray-400">{{ t('nav.appearanceLiquidHint') }}</div>
        </div>
        <el-switch
          :model-value="prefs.liquid"
          :disabled="!prefs.wallpaper"
          @update:model-value="(v: any) => update({ liquid: Boolean(v) })"
        />
      </div>

      <div class="flex items-center justify-between">
        <div>
          <div class="text-sm font-medium">{{ t('nav.appearanceSmooth') }}</div>
          <div class="text-xs text-gray-400">{{ t('nav.appearanceSmoothHint') }}</div>
        </div>
        <el-switch :model-value="smooth" @update:model-value="(v: any) => onSmooth(Boolean(v))" />
      </div>
    </div>
  </ResponsiveDrawer>
</template>

<script setup lang="ts">
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";
// （2026-12-05 19:02）外观设置：壁纸 + 模糊 + 不透明度 + 流畅模式。
// 壁纸在浏览器里先降采样再存 localStorage，避免一张 4K 图直接把配额打爆。
const open = defineModel<boolean>({ default: false });

const { t } = useI18n();
const { prefs, minOpacity, update, smoothMode } = useUiPrefs();
const fileRef = ref<HTMLInputElement | null>(null);

const smooth = computed(() => prefs.blur === 0 && prefs.opacity === 1);

function onSmooth(v: boolean) {
  smoothMode(v);
}

function pick() {
  fileRef.value?.click();
}

function compress(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const encode = (maxSide: number, quality: number) => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return "";
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/jpeg", quality);
      };
      // （2026-12-05 21:32）逐级退让：localStorage 通常只有 5MB，
      // 而 base64 存进去还要再膨胀，所以目标压到 120 万字符以内。
      const steps: [number, number][] = [
        [1920, 0.82],
        [1600, 0.72],
        [1280, 0.62],
      ];
      let out = "";
      for (const [side, q] of steps) {
        out = encode(side, q);
        if (out.length <= 1_200_000) break;
      }
      URL.revokeObjectURL(img.src);
      resolve(out);
    };
    img.onerror = () => reject(new Error("图片读取失败"));
    img.src = URL.createObjectURL(file);
  });
}

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const dataUrl = await compress(file);
    if (!dataUrl) return;
    // update() 返回 false 说明 localStorage 写不进去：本次能看，刷新会丢，必须说清楚
    if (!update({ wallpaper: dataUrl })) {
      ElMessage.warning(t("nav.appearanceQuota"));
    }
  } catch {
    ElMessage.error(t('nav.appearanceFailed'));
  } finally {
    input.value = "";
  }
}
</script>
