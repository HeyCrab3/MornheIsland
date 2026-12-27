<template>
  <div class="ai-bg h-full rounded-xl overflow-hidden flex items-center justify-center p-3 sm:p-6" :style="{
    background: `url(${AIBackground}) no-repeat`,
    backgroundSize: '150% 125%',
    backgroundPosition: '50% 50%'
  }">
    <div class="ai-panel w-full max-w-4xl rounded-2xl p-5 sm:p-8">
      <!-- 头部 -->
      <div class="flex items-center gap-3 mb-2">
        <div class="ai-badge">
          <el-icon :size="18"><MagicStick /></el-icon>
        </div>
        <h1 class="text-2xl font-semibold">{{ $t('pages.quickcreate.quickCreateResource') }}</h1>
      </div>
      <p class="text-sm text-gray-500 mb-4">{{ $t('pages.quickcreate.extra.subtitle') }}</p>

      <!-- 两种入口：AI 对话（多轮、可带附件）与传统「上传图片识别」 -->
      <el-radio-group v-model="mode" class="mb-5" data-tour="qc-mode">
        <el-radio-button value="chat">
          <el-icon class="mr-1"><ChatDotRound /></el-icon>{{ $t('pages.quickcreate.extra.modeChat') }}
        </el-radio-button>
        <el-radio-button value="image">{{ $t('pages.quickcreate.extra.modeImage') }}</el-radio-button>
      </el-radio-group>

      <!-- ==================== AI 对话 ==================== -->
      <div v-if="mode === 'chat'" class="chat-wrap">
        <div ref="chatScroll" class="chat-scroll" data-tour="qc-chat">
          <div v-for="(m, i) in chatMessages" :key="i" class="chat-row" :class="m.role">
            <div class="chat-avatar">{{ m.role === 'user' ? '我' : 'AI' }}</div>
            <div class="chat-body">
              <div v-if="m.attachments?.length" class="chat-chips">
                <el-tag v-for="a in m.attachments" :key="a" size="small" type="info">{{ a }}</el-tag>
              </div>
              <div v-if="m.display" class="chat-bubble">{{ m.display }}</div>
              <div v-if="m.created?.length" class="chat-created">
                <div class="chat-created-head">{{ $t('pages.quickcreate.extra.chatCreated') }}</div>
                <div v-for="c in m.created" :key="c.type + c.id" class="chat-created-row">
                  <el-tag size="small" :type="c.type === 'class' ? 'warning' : 'success'" effect="plain">
                    {{ createdLabel(c.type) }}
                  </el-tag>
                  <span class="chat-created-name">{{ c.name }}</span>
                  <span v-if="c.extra" class="chat-created-extra">{{ c.extra }}</span>
                  <el-button link type="primary" size="small" @click="openCreated(c)">
                    {{ $t('pages.quickcreate.extra.chatOpen') }}
                  </el-button>
                </div>
              </div>
              <div v-if="m.updated?.length" class="chat-created">
                <div class="chat-created-head">{{ $t('pages.quickcreate.extra.chatUpdated') }}</div>
                <div v-for="c in m.updated" :key="'u' + c.type + c.id" class="chat-created-row">
                  <el-tag size="small" :type="c.type === 'class' ? 'warning' : 'info'" effect="plain">
                    {{ createdLabel(c.type) }}
                  </el-tag>
                  <span class="chat-created-name">{{ c.name }}</span>
                  <span v-if="c.extra" class="chat-created-extra">{{ c.extra }}</span>
                  <el-button link type="primary" size="small" @click="openCreated(c)">
                    {{ $t('pages.quickcreate.extra.chatOpen') }}
                  </el-button>
                </div>
              </div>
            </div>
          </div>
          <div v-if="chatSending" class="chat-row assistant">
            <div class="chat-avatar">AI</div>
            <div class="chat-body">
              <div class="chat-bubble chat-thinking">
                <el-icon class="is-loading"><Loading /></el-icon>
                {{ $t('pages.quickcreate.extra.chatThinking') }}
              </div>
            </div>
          </div>
        </div>

        <div class="chat-compose">
          <div v-if="pendingAttachments.length" class="chat-chips mb-2">
            <el-tag
              v-for="(a, i) in pendingAttachments"
              :key="i"
              size="small"
              closable
              @close="pendingAttachments.splice(i, 1)"
            >
              {{ a.name }}
            </el-tag>
          </div>
          <el-input
            v-model="chatInput"
            type="textarea"
            :rows="2"
            resize="none"
            :placeholder="$t('pages.quickcreate.extra.chatPlaceholder')"
            @keydown.enter.exact.prevent="sendChat"
          />
          <div class="chat-actions">
            <div class="chat-actions-left">
              <el-button text :loading="uploading" @click="pickAttachment">
                <el-icon class="mr-1"><Paperclip /></el-icon>{{ $t('pages.quickcreate.extra.chatAttach') }}
              </el-button>
              <span class="chat-hint">{{ $t('pages.quickcreate.extra.chatAttachHint') }}</span>
            </div>
            <div class="chat-actions-right">
              <el-button text :disabled="chatSending || !chatMessages.length" @click="resetChat">
                {{ $t('pages.quickcreate.extra.chatNewSession') }}
              </el-button>
              <el-button
                type="primary"
                class="ai-btn"
                :loading="chatSending"
                :disabled="!chatInput.trim() && !pendingAttachments.length"
                @click="sendChat"
              >
                <el-icon class="mr-1"><Promotion /></el-icon>{{ $t('pages.quickcreate.extra.chatSend') }}
              </el-button>
            </div>
          </div>
          <input
            ref="fileInput"
            type="file"
            accept="image/*,.txt,.csv,.tsv,.md,.json,.yml,.yaml"
            hidden
            @change="onAttachmentChange"
          />
        </div>
      </div>

      <template v-if="mode === 'image'">
        <el-steps :active="step" finish-status="success" align-center simple class="mb-7">
          <el-step :title="$t('pages.quickcreate.uploadImage')" />
          <el-step :title="$t('pages.quickcreate.confirmResult')" />
          <el-step :title="$t('pages.quickcreate.saveResource')" />
        </el-steps>
      </template>


      <!-- ==================== Step 0: 上传 ==================== -->
      <div v-if="mode === 'image' && step === 0" class="max-w-lg mx-auto">
        <div class="text-sm font-medium mb-2">{{ $t('pages.quickcreate.extra.createType') }}</div>
        <el-radio-group v-model="resourceType" class="mb-4">
          <el-radio-button value="timelayout">{{ $t('pages.quickcreate.extra.scheduleType') }}</el-radio-button>
          <el-radio-button value="classplan">{{ $t('components.home.quickstartupguide.subjects') }}</el-radio-button>
        </el-radio-group>

        <div
          class="drop-zone"
          :class="{ 'drop-active': dragOver }"
          @dragover.prevent="dragOver = true"
          @dragleave="dragOver = false"
          @drop.prevent="onDrop"
        >
          <template v-if="!previewUrl">
            <el-icon size="30" class="text-gray-300 mb-2"><UploadFilled /></el-icon>
            <p class="text-sm text-gray-400">
              {{ $t('pages.quickcreate.extra.dragHint') }}
              <label class="text-[var(--mi-brand)] cursor-pointer underline">
                {{ $t('pages.quickcreate.extra.clickSelect') }}
                <input type="file" accept="image/*" hidden @change="onFileChange" />
              </label>
            </p>
            <p class="text-xs text-gray-300 mt-1">{{ $t('pages.quickcreate.extra.supportedPhotos') }}</p>
          </template>
          <img v-else :src="previewUrl" class="max-h-56 rounded-lg mx-auto" />
        </div>

        <el-button
          type="primary"
          size="large"
          class="ai-btn w-full mt-4"
          :loading="analyzing"
          :disabled="!imageBase64"
          @click="doAnalyze"
        >
          <el-icon class="mr-1"><MagicStick /></el-icon>{{ $t('pages.quickcreate.extra.startRecognize') }}
        </el-button>
      </div>

      <!-- ==================== Step 1: 确认结果 ==================== -->
      <div v-if="mode === 'image' && step === 1" v-loading="analyzing">
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <!-- 左：原图 + OCR 标注 -->
          <div>
            <div class="text-sm font-medium mb-2 flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full" style="background: var(--mi-accent)" />
              {{ $t('pages.quickcreate.extra.originalImage') }}
            </div>
            <div v-if="previewUrl" class="relative rounded-lg overflow-hidden border dark:border-neutral-700 bg-white">
              <img :src="previewUrl" class="w-full block" />
              <div
                v-for="(b, i) in ocrBlocks"
                :key="i"
                class="ocr-box"
                :style="boxStyle(b)"
                :title="b.text"
              />
            </div>
            <el-collapse class="mt-3">
              <el-collapse-item :title="$t('pages.quickcreate.viewOcrOriginal')">
                <pre class="text-xs whitespace-pre-wrap bg-gray-50 dark:bg-neutral-700 rounded p-3 max-h-48 overflow-auto m-0">{{ result.ocrText }}</pre>
              </el-collapse-item>
            </el-collapse>
          </div>

          <!-- 右：结构化结果 -->
          <div>
            <div class="text-sm font-medium mb-2 flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full" style="background: #8B5CF6" />
              {{ $t('pages.quickcreate.extra.aiStructured') }}
            </div>

            <!-- 时间表 -->
            <template v-if="result?.type === 'timelayout'">
              <el-table :data="result.periods || []" stripe size="small">
                <el-table-column label="#" width="50">
                  <template #default="{ $index }">{{ $index + 1 }}</template>
                </el-table-column>
                <el-table-column :label="$t('components.cw2centralpanel.name')" min-width="110">
                  <template #default="{ row }">
                    <el-input v-model="row.name" size="small" />
                  </template>
                </el-table-column>
                <el-table-column :label="$t('components.timelayouteditor.start')" width="110">
                  <template #default="{ row }">
                    <el-input v-model="row.start" size="small" />
                  </template>
                </el-table-column>
                <el-table-column :label="$t('components.timelayouteditor.end')" width="110">
                  <template #default="{ row }">
                    <el-input v-model="row.end" size="small" />
                  </template>
                </el-table-column>
              </el-table>
            </template>

            <!-- 课表 -->
            <template v-if="result?.type === 'classplan'">
              <div class="mb-1 text-xs text-gray-400">{{ $t('pages.quickcreate.extra.recognizedSubjects') }}</div>
              <div class="flex flex-wrap gap-1 mb-3">
                <el-tag v-for="s in result.subjects" :key="s" size="small">{{ s }}</el-tag>
              </div>
              <div class="text-xs text-gray-400 mb-2">{{ $t('pages.quickcreate.extra.schedulePreview') }}</div>
              <div v-for="day in result.days || []" :key="day" class="mb-2">
                <div class="text-xs font-medium mb-1">{{ day }}</div>
                <div class="flex flex-wrap gap-1">
                  <el-tag v-for="(slot, i) in result.schedule?.[day] || []" :key="i" size="small" type="info">
                    {{ Number(i) + 1 }}. {{ slot.subject || '—' }}
                  </el-tag>
                  <span v-if="!result.schedule?.[day]?.length" class="text-xs text-gray-400">—</span>
                </div>
              </div>
            </template>
          </div>
        </div>

        <div class="flex gap-3 mt-6">
          <el-button @click="step = 0">{{ $t('pages.quickcreate.extra.backAndReupload') }}</el-button>
          <el-button type="primary" class="ai-btn" @click="step = 2">{{ $t('pages.quickcreate.extra.confirmNext') }}</el-button>
        </div>
      </div>

      <!-- ==================== Step 2: 保存 ==================== -->
      <div v-if="mode === 'image' && step === 2" class="max-w-md mx-auto">
        <el-form label-position="top">
          <el-form-item :label="$t('pages.quickcreate.resourceName')" required>
            <el-input v-model="saveName" :placeholder="$t('pages.quickcreate.resourceNameExample')" />
          </el-form-item>
          <el-button type="primary" class="ai-btn w-full" :loading="saving" @click="doSave">
            {{ $t('pages.quickcreate.saveResource') }}
          </el-button>
        </el-form>
        <div v-if="savedId" class="mt-4 p-3 bg-green-50 dark:bg-green-900/20 rounded text-sm">
          {{ $t('pages.quickcreate.extra.saved') }}
          <el-button size="small" type="primary" class="ml-3" @click="goBind">{{ $t('pages.quickcreate.extra.bindToClass') }}</el-button>
          <el-button size="small" class="ml-2" @click="navigateTo(resourceType === 'timelayout' ? '/timelayout' : '/classplan')">
            {{ $t('pages.quickcreate.extra.backToResources') }}
          </el-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  UploadFilled,
  MagicStick,
  ChatDotRound,
  Paperclip,
  Promotion,
  Loading,
} from "@element-plus/icons-vue";
import AIBackground from '@/assets/images/ai_background.jpeg'

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.quickCreate" });

type ChatMode = "chat" | "image";
const mode = ref<ChatMode>("chat");

// ---------------------------------------------------------------------------
// AI 对话
// ---------------------------------------------------------------------------
interface CreatedItem {
  type: string;
  id: string;
  name: string;
  extra?: string;
}
interface ChatMessage {
  role: "user" | "assistant";
  /** 真正发给模型的内容（含附件正文） */
  content: string;
  /** 气泡里显示的文字（不含附件正文） */
  display: string;
  attachments?: string[];
  created?: CreatedItem[];
  updated?: CreatedItem[];
}

const chatMessages = ref<ChatMessage[]>([]);

/** （2026-12-05 21:40）新手导览期间塞两轮示例对话：空白聊天区没法讲「这里会发生什么」 */
const demoActive = computed(() => isDemoTour("quickcreate"));
watch(demoActive, (on) => {
  if (on) {
    if (!chatMessages.value.length) {
      chatMessages.value = [
        {
          role: "user",
          content: "帮我建一个上午 4 节课、下午 3 节课，每节 40 分钟、课间 10 分钟的作息",
          display: "帮我建一个上午 4 节课、下午 3 节课，每节 40 分钟、课间 10 分钟的作息",
        },
        {
          role: "assistant",
          content:
            "建好了「示例作息」：上午 08:00–11:50 四节，下午 14:00–16:30 三节，中间都留了 10 分钟课间。需要我接着按这份作息排一张高一3班课表吗？",
          display:
            "建好了「示例作息」：上午 08:00–11:50 四节，下午 14:00–16:30 三节，中间都留了 10 分钟课间。需要我接着按这份作息排一张高一3班课表吗？",
          created: [
            { type: "timelayout", id: "demo-tl", name: "示例作息", extra: "7 节 + 6 课间" },
          ],
        },
      ];
    }
  } else if (chatMessages.value.every((m) => m.role !== "user" || m.content.includes("示例"))) {
    // 只清掉导览塞进去的那两条，用户自己聊过的保留
    if (chatMessages.value.length === 2 && chatMessages.value[1]?.created?.[0]?.id === "demo-tl") {
      chatMessages.value = [];
    }
  }
});
const chatInput = ref("");
const chatSending = ref(false);
const uploading = ref(false);
const pendingAttachments = ref<{ name: string; kind: string; text: string }[]>([]);
const chatScroll = ref<HTMLElement | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);

const RESOURCE_ROUTE: Record<string, string> = {
  classplan: "/classplan",
  timelayout: "/timelayout",
  subjects: "/subjects",
  policy: "/policy",
  layout: "/layout",
  class: "/classes",
};

function createdLabel(type: string) {
  const key = `pages.quickcreate.extra.created_${type}`;
  // 未知类型退回原始 type，避免界面出现裸 key
  return t(key) === key ? type : t(key);
}

function openCreated(item: CreatedItem) {
  const base = RESOURCE_ROUTE[item.type];
  if (base) navigateTo(`${base}/${item.id}`);
}

function scrollChatToEnd() {
  nextTick(() => {
    const el = chatScroll.value;
    if (el) el.scrollTop = el.scrollHeight;
  });
}

function resetChat() {
  chatMessages.value = [];
  pendingAttachments.value = [];
  chatInput.value = "";
}

function pickAttachment() {
  fileInput.value?.click();
}

async function onAttachmentChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  if (file.size > 12 * 1024 * 1024) {
    ElMessage.warning(t("pages.quickcreate.extra.chatTooBig"));
    return;
  }
  uploading.value = true;
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("read failed"));
      reader.readAsDataURL(file);
    });
    const res: any = await $fetch("/api/v1/console/ai/upload", {
      method: "POST",
      headers: auth(),
      body: { name: file.name, dataUrl },
    });
    const text = String(res?.data?.text || "");
    if (!text.trim()) {
      ElMessage.warning(t("pages.quickcreate.extra.chatEmptyAttachment"));
      return;
    }
    pendingAttachments.value.push({
      name: file.name,
      kind: String(res?.data?.kind || "text"),
      text,
    });
    scrollChatToEnd();
  } catch (e: any) {
    ElMessage.error(e?.response?._data?.msg || t("pages.quickcreate.extra.chatUploadFailed"));
  } finally {
    uploading.value = false;
  }
}

async function sendChat() {
  if (chatSending.value) return;
  const text = chatInput.value.trim();
  if (!text && !pendingAttachments.value.length) return;

  const attachments = pendingAttachments.value.slice();
  const content =
    (text || t("pages.quickcreate.extra.chatAttachmentOnly")) +
    (attachments.length
      ? "\n\n" +
        attachments.map((a) => `【附件：${a.name}】\n${a.text}`).join("\n\n")
      : "");

  chatMessages.value.push({
    role: "user",
    content,
    display: text,
    attachments: attachments.map((a) => a.name),
  });
  chatInput.value = "";
  pendingAttachments.value = [];
  chatSending.value = true;
  scrollChatToEnd();

  try {
    const history = chatMessages.value.map((m) => ({ role: m.role, content: m.content }));
    const res: any = await $fetch("/api/v1/console/ai/chat", {
      method: "POST",
      headers: auth(),
      body: { messages: history },
    });
    const data: any = res?.data || {};
    chatMessages.value.push({
      role: "assistant",
      content: String(data.reply || ""),
      display: String(data.reply || ""),
      created: Array.isArray(data.created) ? data.created : [],
      updated: Array.isArray(data.updated) ? data.updated : [],
    });
  } catch (e: any) {
    chatMessages.value.push({
      role: "assistant",
      content: "",
      display: e?.response?._data?.msg || t("pages.quickcreate.extra.chatFailed"),
    });
  } finally {
    chatSending.value = false;
    scrollChatToEnd();
  }
}

// ---------------------------------------------------------------------------
// 上传图片识别（原有流程）
// ---------------------------------------------------------------------------
const step = ref(0);
const resourceType = ref<"timelayout" | "classplan">("timelayout");
const dragOver = ref(false);
const previewUrl = ref("");
const imageBase64 = ref("");
const imageSize = ref({ width: 0, height: 0 });
const analyzing = ref(false);
const saving = ref(false);
const result = ref<any>(null);
const saveName = ref("");
const savedId = ref("");

const ocrBlocks = computed(() => result.value?.ocrBlocks || []);

function auth() {
  return { Authorization: `Bearer ${localStorage.getItem("token")}` };
}

function toBase64(file: File) {
  return new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) =>
      resolve((e.target?.result as string)?.split(",")[1] || "");
    reader.readAsDataURL(file);
  });
}

function readFile(file: File) {
  previewUrl.value = URL.createObjectURL(file);
  // 记录原始尺寸，用于 OCR 标注坐标换算
  const img = new Image();
  img.onload = () => {
    imageSize.value = { width: img.naturalWidth, height: img.naturalHeight };
  };
  img.src = previewUrl.value;
  toBase64(file).then((b64) => {
    imageBase64.value = b64;
  });
}

function onDrop(e: DragEvent) {
  dragOver.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file) readFile(file);
}

function onFileChange(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) readFile(file);
}

// OCR 文字块 → 百分比定位（图片缩放时标注自动跟随）
function boxStyle(b: any) {
  const poly = b.polygon || [];
  const w = imageSize.value.width;
  const h = imageSize.value.height;
  if (!poly.length || !w || !h) return { display: "none" };
  const xs = poly.map((p: any) => p.X);
  const ys = poly.map((p: any) => p.Y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    left: (minX / w) * 100 + "%",
    top: (minY / h) * 100 + "%",
    width: ((maxX - minX) / w) * 100 + "%",
    height: ((maxY - minY) / h) * 100 + "%",
  };
}

async function doAnalyze() {
  analyzing.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/quick-create", {
      method: "POST",
      headers: auth(),
      body: {
        imageBase64: imageBase64.value,
        resourceType: resourceType.value,
      },
    });
    result.value = res.data;
    step.value = 1;
  } catch (e: any) {
    ElMessage.error(e?.response?._data?.msg || t('pages.quickcreate.recognitionFailed'));
  } finally {
    analyzing.value = false;
  }
}

async function doSave() {
  if (!saveName.value.trim()) {
    ElMessage.warning(t('pages.quickcreate.enterResourceName'));
    return;
  }
  saving.value = true;
  try {
    const collection = resourceType.value === "timelayout" ? "timelayout" : "classplan";
    const res: any = await $fetch(`/api/v1/console/ci/${collection}`, {
      method: "POST",
      headers: auth(),
      body: { name: saveName.value, data: result.value.data },
    });
    savedId.value = res.data._id;
    ElMessage.success(t('pages.quickcreate.resourceCreated'));
  } catch (e: any) {
    ElMessage.error(e?.response?._data?.msg || t('components.resourceeditor.saveFailed'));
  } finally {
    saving.value = false;
  }
}

function goBind() {
  navigateTo(`/classes`);
}
</script>

<style scoped>
.ai-panel {
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(16px);
  box-shadow: 0 24px 60px -12px rgba(0, 0, 0, 0.4);
}
.dark .ai-panel {
  background: rgba(30, 30, 40, 0.85);
}
.ai-badge {
  width: 38px;
  height: 38px;
  border-radius: 11px;
  background: linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 16px -4px rgba(109, 40, 217, 0.5);
}
.ai-btn {
  background: linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%) !important;
  border: none !important;
  color: #fff !important;
  box-shadow: 0 8px 20px -6px rgba(109, 40, 217, 0.5);
}
.ai-btn:hover {
  filter: brightness(1.08);
}
.drop-zone {
  border: 2px dashed var(--el-border-color, #d1d5db);
  border-radius: 14px;
  padding: 32px 20px;
  text-align: center;
  transition: all 0.2s;
  cursor: pointer;
  min-height: 130px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.drop-zone.drop-active {
  border-color: #8b5cf6;
  background: rgba(139, 92, 246, 0.08);
}
.ocr-box {
  position: absolute;
  border: 1.5px solid rgba(139, 92, 246, 0.85);
  background: rgba(139, 92, 246, 0.14);
  border-radius: 2px;
  pointer-events: none;
  transition: background-color 0.15s;
}
.ocr-box:hover {
  background: rgba(139, 92, 246, 0.28);
}

/*（2026-12-05 21:05）AI 对话模式 */
.chat-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.chat-scroll {
  height: min(46vh, 420px);
  overflow-y: auto;
  padding: 4px 2px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.chat-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}
.chat-row.user {
  flex-direction: row-reverse;
}
.chat-avatar {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  /* （2026-12-26 01:25）白字 on #9ca3af 只有 2.54:1；压深到 #4b5563 → 7:1 */
  background: #4b5563;
}
.chat-row.user .chat-avatar {
  background: linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%);
}
.chat-body {
  min-width: 0;
  max-width: 78%;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.chat-row.user .chat-body {
  align-items: flex-end;
}
.chat-bubble {
  padding: 9px 12px;
  border-radius: 12px;
  font-size: 13px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid rgba(0, 0, 0, 0.06);
}
.dark .chat-bubble {
  background: rgba(40, 40, 52, 0.85);
  border-color: rgba(255, 255, 255, 0.08);
}
.chat-row.user .chat-bubble {
  background: rgba(139, 92, 246, 0.1);
  border-color: rgba(139, 92, 246, 0.25);
}
.chat-thinking {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--el-text-color-secondary, #6b7280);
}
.chat-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chat-created {
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-radius: 10px;
  padding: 8px 10px;
  background: rgba(255, 255, 255, 0.7);
}
.dark .chat-created {
  background: rgba(40, 40, 52, 0.7);
  border-color: rgba(255, 255, 255, 0.08);
}
.chat-created-head {
  font-size: 12px;
  color: var(--el-text-color-secondary, #6b7280);
  margin-bottom: 4px;
}
.chat-created-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 0;
  font-size: 13px;
}
.chat-created-name {
  font-weight: 500;
}
.chat-created-extra {
  font-size: 12px;
  color: var(--el-text-color-placeholder, #9ca3af);
}
.chat-compose {
  border-top: 1px solid rgba(0, 0, 0, 0.06);
  padding-top: 10px;
}
.dark .chat-compose {
  border-color: rgba(255, 255, 255, 0.08);
}
.chat-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 8px;
}
.chat-actions-left,
.chat-actions-right {
  display: flex;
  align-items: center;
  gap: 6px;
}
.chat-hint {
  font-size: 12px;
  color: var(--el-text-color-placeholder, #9ca3af);
}
@media (max-width: 640px) {
  .chat-hint {
    display: none;
  }
  .chat-body {
    max-width: 86%;
  }
}
</style>
