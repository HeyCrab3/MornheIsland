/**
 * CI 资源库通用逻辑。
 * 课表/时间表/科目/设置/策略的列表和编辑共用。
 */
export function useCiResource(collection: string, label: string) {
  const items = ref<any[]>([]);
  const loading = ref(false);

  const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem("token")}`,
  });

  async function fetchList() {
    loading.value = true;
    try {
      const res: any = await $fetch(`/api/v1/console/ci/${collection}/list`, {
        headers: authHeaders(),
      });
      items.value = res.data || [];
    } finally {
      loading.value = false;
    }
  }

  async function createItem(name: string, data?: any) {
    const res: any = await $fetch(`/api/v1/console/ci/${collection}`, {
      method: "POST",
      headers: authHeaders(),
      body: { name, data },
    });
    return res.data;
  }

  async function removeItem(id: string) {
    try {
      await $fetch(`/api/v1/console/ci/${collection}/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      ElMessage.success(`${label}已删除`);
      await fetchList();
    } catch (e: any) {
      const body = e?.response?._data || e?.data || {};
      // 删除属于破坏性操作，后端要求先过两步验证。这里不弹提示、直接上抛，
      // 交给调用方（ResourceList）弹复核框后重试一次 —— 否则用户会看到
      // 「删除失败」却不知道下一步该干什么。
      if (body?.needReauth === true) {
        const err: any = new Error(body?.msg || "需要先通过两步验证");
        err.needReauth = true;
        err.msg = body?.msg;
        throw err;
      }
      if (e?.response?.status === 409) {
        const msg = e?.response?._data?.msg || "该资源被班级引用，无法删除";
        ElMessageBox.alert(msg, "无法删除", { type: "warning", confirmButtonText: "知道了" });
      } else {
        ElMessage.error("删除失败");
      }
    }
  }

  /**
   * 重命名。走专用的 rename 接口：只改显示名，**不动 version、不写历史版本**，
   * 否则客户端会把配置当成有新版本白白重拉一遍。
   */
  async function renameItem(id: string, currentName: string) {
    let input: string;
    try {
      const res = await ElMessageBox.prompt(`给「${currentName}」起个新名字`, `重命名${label}`, {
        confirmButtonText: "确定",
        cancelButtonText: "取消",
        inputValue: currentName,
        inputValidator: (v: string) => {
          const t = String(v ?? "").trim();
          if (!t) return "名称不能为空";
          if (t.length > 100) return "名称不能超过 100 个字符";
          return true;
        },
      });
      input = String(res.value).trim();
    } catch {
      return; // 用户取消
    }
    if (input === currentName) return;

    try {
      await $fetch(`/api/v1/console/ci/${collection}/${id}/rename`, {
        method: "POST",
        headers: authHeaders(),
        body: { name: input },
      });
      ElMessage.success(`已重命名为「${input}」`);
      await fetchList();
    } catch (e: any) {
      ElMessage.error(e?.data?.msg || "重命名失败");
    }
  }

  return { items, loading, fetchList, createItem, removeItem, renameItem, authHeaders };
}

/**
 * 资源编辑器通用逻辑。
 */
export function useCiResourceEditor(collection: string, label: string) {
  const route = useRoute();
  const id = route.params.id as string;
  const doc = ref<any>(null);
  // 已保存内容供复制使用；doc.data 是子编辑器的加载输入，保存响应不能重置它。
  const persistedData = ref<any>(null);
  watch(doc, (value) => {
    persistedData.value = value?.data == null ? value?.data : JSON.parse(JSON.stringify(value.data));
  }, { flush: "sync" });
  const loading = ref(false);
  const dataReady = ref(false);

  const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem("token")}`,
  });

  async function fetchDoc() {
    loading.value = true;
    try {
      const res: any = await $fetch(`/api/v1/console/ci/${collection}/${id}`, {
        headers: authHeaders(),
      });
      doc.value = res.data;
      nextTick(() => { dataReady.value = true; });
    } finally {
      loading.value = false;
    }
  }

  async function save(data: any, name?: string) {
    // 固定本次提交的数据，避免请求期间继续编辑改变保存成功后的副本。
    const savedData = JSON.parse(JSON.stringify(data));
    const savingDoc = doc.value;
    const body: any = { data: savedData };
    if (name !== undefined) body.name = name;
    const res: any = await $fetch(`/api/v1/console/ci/${collection}/${id}`, {
      method: "PUT",
      headers: authHeaders(),
      body,
    });
    ElMessage.success(`${label}已保存，v${res.data?.version}`);
    if (doc.value && doc.value === savingDoc) {
      persistedData.value = savedData;
      doc.value.version = res.data?.version;
      if (name !== undefined) doc.value.name = name;
    }
  }

  onMounted(fetchDoc);

  return { doc, persistedData, loading, dataReady, save, authHeaders };
}

/** 所有资源类型及其标签 */
export const CI_RESOURCES = {
  classplan: { collection: "classplan", label: "课表" },
  timelayout: { collection: "timelayout", label: "时间表" },
  subjects:  { collection: "subjects",  label: "科目" },
  settings:  { collection: "settings",  label: "设置" },
  policy:    { collection: "policy",    label: "策略" },
} as const;
