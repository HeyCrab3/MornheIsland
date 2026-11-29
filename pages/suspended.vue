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
        <h1 class="text-3xl mb-2" style="font-family: 'Source Han Serif SC'">{{ t('suspended.title') }}</h1>
        <p>{{ t('suspended.body') }}</p>
    </div>
  </div>
</template>

<style></style>

<script setup lang="ts">
import { useUserStore } from "@/stores/user";
import axios from 'axios'

const { t } = useI18n();

const a = ElLoading.service({
    lock: true,
    text: t('suspended.loading')
})

onMounted(() => {
    axios.get('/api/v1/user/auth', {
        headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
    }).then(res => {
        a.close()
        if (res.data.code === 0) {
            ElMessageBox.confirm(t('suspended.normalBody'), t('suspended.normalTitle'))
            .then(() => {
                useRouter().push('/')
            }).catch(() => {
                // 留在当前页面
            });
        } else {
            window.location.href = '/login';
        }
    }).catch(err => {
        ElMessage.error(t('login.errors.loginFailed'));
    })
})

definePageMeta({ layout: false, protected: true, title: "pageTitle.suspended" });
</script>
