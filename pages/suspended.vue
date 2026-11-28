<template>
  <div class="h-full p-6" style="background-color: var(--mi-bg-page);">
    <div class="flex items-center gap-3 px-5 h-16 shrink-0">
      <img
        src="https://coss.crabapi.cn/crabmtr/mmexport1782563887148.gif"
        alt="MornheIsland"
        class="w-9 h-9 rounded-xl"
      />
      <h1 class="font-medium text-2xl">MornheIsland</h1>
    </div>
    <div class="p-6">
        <h1 class="text-3xl mb-2" style="font-family: 'Source Han Serif SC'">未能完成您的请求</h1>
        <p>由于您违反了我们的《使用条款》，您使用 MornheIsland 的权限已被限制。您可以导出您的数据或就此提出上诉。</p>
    </div>
  </div>
</template>

<style></style>

<script setup lang="ts">
import { useUserStore } from "@/stores/user";
import axios from 'axios'

const a = ElLoading.service({
    lock: true,
    text: '稍等片刻'
})

onMounted(() => {
    axios.get('/api/v1/user/auth', {
        headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
    }).then(res => {
        a.close()
        if (res.data.code === 0) {
            ElMessageBox.confirm("您的账号状态正常。点击确定回到控制台首页，或者点击取消留在这里。", "你是怎么来到这里的？")
            .then(() => {
                useRouter().push('/')
            }).catch(() => {
                // 留在当前页面
            });
        } else {
            window.location.href = '/login';
        }
    }).catch(err => {
        ElMessage.error('请求失败，请稍后再试');
    })
})

definePageMeta({
  title: "账号已被冻结",
  layout: false,
  protected: true
});
</script>
