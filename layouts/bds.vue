<script setup lang="ts">
// （2026-12-19 18:58）重写 bds 独立落地页布局：暖纸色主题变量、毛玻璃浮动顶栏、移动端折叠菜单、深浅色切换与深墨页脚；仅 /bds 使用，不套主控制台侧栏。
import { onBeforeUnmount, onMounted, ref } from 'vue'

type BdsTheme = 'light' | 'dark'

const { t } = useI18n()
const theme = ref<BdsTheme>('light')
const scrolled = ref(false)
const menuOpen = ref(false)
const headerEl = ref<HTMLElement | null>(null)

const THEME_KEY = 'mornhe-board-landing-theme'

function readSavedTheme(): BdsTheme | null {
    try {
        const v = window.localStorage.getItem(THEME_KEY)
        return v === 'dark' || v === 'light' ? v : null
    } catch {
        return null
    }
}

function toggleTheme() {
    theme.value = theme.value === 'dark' ? 'light' : 'dark'
    try {
        window.localStorage.setItem(THEME_KEY, theme.value)
    } catch {
        //（2026-12-19 18:58）隐私模式或存储受限时忽略持久化失败，仅本次会话生效。
    }
}

function closeMenu() {
    menuOpen.value = false
}

function onScroll() {
    scrolled.value = window.scrollY > 12
}

function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && menuOpen.value) closeMenu()
}

function onDocClick(e: MouseEvent) {
    if (!menuOpen.value) return
    const el = headerEl.value
    if (el && e.target instanceof Node && !el.contains(e.target)) closeMenu()
}

let mq: MediaQueryList | null = null

function onSchemeChange(e: MediaQueryListEvent) {
    //（2026-12-19 18:58）用户没有手动选过主题时，跟随系统深浅色变化。
    if (readSavedTheme()) return
    theme.value = e.matches ? 'dark' : 'light'
}

onMounted(() => {
    //（2026-12-19 18:58）SSR 阶段不访问 window；主题偏好、滚动监听和外部点击监听都放在 onMounted。
    mq = window.matchMedia('(prefers-color-scheme: dark)')
    theme.value = readSavedTheme() ?? (mq.matches ? 'dark' : 'light')
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('keydown', onKeydown)
    document.addEventListener('click', onDocClick)
    mq.addEventListener?.('change', onSchemeChange)
})

onBeforeUnmount(() => {
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('keydown', onKeydown)
    document.removeEventListener('click', onDocClick)
    mq?.removeEventListener?.('change', onSchemeChange)
})
</script>

<template>
    <!-- （2026-12-19 18:58）独立布局：主题变量挂在 .bds-layout 上，页面与页脚共享；data-bds-theme 驱动深浅色。 -->
    <div class="bds-layout" :data-bds-theme="theme">
        <a class="bds-skip" href="#bds-content">{{ t('pages.bds.nav.skip') }}</a>

        <header ref="headerEl" class="bds-header" :class="{ 'is-scrolled': scrolled, 'is-open': menuOpen }">
            <div class="bds-header-inner">
                <a class="bds-brand" href="#top" :aria-label="t('pages.bds.nav.home')" @click="closeMenu">
                    <img src="/boards-logo.png" alt="" width="38" height="38" />
                    <span class="bds-brand-text">
                        <strong>{{ t('pages.bds.nav.brand') }}</strong>
                        <em>{{ t('pages.bds.nav.brandEn') }}</em>
                    </span>
                </a>

                <nav class="bds-nav" :aria-label="t('pages.bds.nav.label')">
                    <a href="#features" @click="closeMenu">{{ t('pages.bds.nav.features') }}</a>
                    <a href="#scenes" @click="closeMenu">{{ t('pages.bds.nav.scenes') }}</a>
                    <a href="#download" @click="closeMenu">{{ t('pages.bds.nav.download') }}</a>
                    <a href="#faq" @click="closeMenu">{{ t('pages.bds.nav.faq') }}</a>
                </nav>

                <div class="bds-header-actions">
                    <button
                        type="button"
                        class="bds-icon-btn"
                        :aria-label="theme === 'dark' ? t('pages.bds.nav.themeToLight') : t('pages.bds.nav.themeToDark')"
                        :title="theme === 'dark' ? t('pages.bds.nav.themeToLight') : t('pages.bds.nav.themeToDark')"
                        @click="toggleTheme"
                    >
                        <svg class="bds-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <use :href="theme === 'dark' ? '#bds-i-sun' : '#bds-i-moon'" />
                        </svg>
                    </button>

                    <NuxtLink to="/" class="bds-btn bds-btn--primary bds-header-cta">
                        {{ t('pages.bds.nav.console') }}
                        <svg class="bds-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <use href="#bds-i-arrow-right" />
                        </svg>
                    </NuxtLink>

                    <button
                        type="button"
                        class="bds-icon-btn bds-menu-btn"
                        :aria-label="menuOpen ? t('pages.bds.nav.menuClose') : t('pages.bds.nav.menuOpen')"
                        :aria-expanded="menuOpen"
                        aria-controls="bds-mobile-menu"
                        @click="menuOpen = !menuOpen"
                    >
                        <svg class="bds-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <use :href="menuOpen ? '#bds-i-x' : '#bds-i-menu'" />
                        </svg>
                    </button>
                </div>
            </div>

            <transition name="bds-menu">
                <div v-if="menuOpen" id="bds-mobile-menu" class="bds-mobile-menu">
                    <nav class="bds-mobile-nav" :aria-label="t('pages.bds.nav.label')">
                        <a href="#features" @click="closeMenu">
                            <span class="bds-mobile-index">01</span>{{ t('pages.bds.nav.features') }}
                            <svg class="bds-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#bds-i-arrow-right" /></svg>
                        </a>
                        <a href="#scenes" @click="closeMenu">
                            <span class="bds-mobile-index">02</span>{{ t('pages.bds.nav.scenes') }}
                            <svg class="bds-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#bds-i-arrow-right" /></svg>
                        </a>
                        <a href="#download" @click="closeMenu">
                            <span class="bds-mobile-index">03</span>{{ t('pages.bds.nav.download') }}
                            <svg class="bds-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#bds-i-arrow-right" /></svg>
                        </a>
                        <a href="#faq" @click="closeMenu">
                            <span class="bds-mobile-index">04</span>{{ t('pages.bds.nav.faq') }}
                            <svg class="bds-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#bds-i-arrow-right" /></svg>
                        </a>
                    </nav>
                    <NuxtLink to="/" class="bds-btn bds-btn--primary bds-mobile-cta" @click="closeMenu">
                        {{ t('pages.bds.nav.console') }}
                        <svg class="bds-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#bds-i-arrow-right" /></svg>
                    </NuxtLink>
                </div>
            </transition>
        </header>

        <main id="bds-content" class="bds-main">
            <slot />
        </main>

        <!-- （2026-12-19 18:58）深墨页脚：品牌、锚点、回到控制台与仓库链接。 -->
        <footer class="bds-footer">
            <div class="bds-footer-glow" aria-hidden="true"></div>
            <div class="bds-footer-inner">
                <div class="bds-footer-brand">
                    <a href="#top" class="bds-footer-logo" :aria-label="t('pages.bds.nav.home')">
                        <img src="/boards-logo.png" alt="" width="48" height="48" loading="lazy" />
                        <span>
                            <strong>{{ t('pages.bds.footer.brand') }}</strong>
                            <em>{{ t('pages.bds.footer.brandEn') }}</em>
                        </span>
                    </a>
                    <p>{{ t('pages.bds.footer.tagline') }}</p>
                    <div class="bds-footer-badges">
                        <span>{{ t('pages.bds.footer.badgeFree') }}</span>
                        <span>{{ t('pages.bds.footer.badgePreview') }}</span>
                    </div>
                </div>

                <nav class="bds-footer-col" :aria-label="t('pages.bds.footer.exploreTitle')">
                    <h3>{{ t('pages.bds.footer.exploreTitle') }}</h3>
                    <a href="#features">{{ t('pages.bds.footer.exploreFeatures') }}</a>
                    <a href="#scenes">{{ t('pages.bds.footer.exploreScenes') }}</a>
                    <a href="#download">{{ t('pages.bds.footer.exploreDownload') }}</a>
                    <a href="#faq">{{ t('pages.bds.footer.exploreFaq') }}</a>
                </nav>

                <nav class="bds-footer-col" :aria-label="t('pages.bds.footer.startTitle')">
                    <h3>{{ t('pages.bds.footer.startTitle') }}</h3>
                    <NuxtLink to="/">{{ t('pages.bds.footer.startConsole') }}</NuxtLink>
                    <NuxtLink to="/boards">{{ t('pages.bds.footer.startBoards') }}</NuxtLink>
                    <NuxtLink to="/login">{{ t('pages.bds.footer.startLogin') }}</NuxtLink>
                    <a href="https://github.com/HeyCrab3/MornheIsland" target="_blank" rel="noopener noreferrer">
                        {{ t('pages.bds.footer.startGithub') }}
                        <svg class="bds-icon bds-icon--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#bds-i-external" /></svg>
                    </a>
                </nav>
            </div>

            <div class="bds-footer-bottom">
                <div class="bds-footer-copy">
                    <span>{{ t('pages.bds.footer.bottomCopy') }}</span>
                    <span class="bds-footer-dot" aria-hidden="true">·</span>
                    <span>{{ t('pages.bds.footer.bottomProject') }}</span>
                    <!-- （2026-12-19 20:14）补回 ICP 备案号（与控制台侧栏一致）。 -->
                    <span class="bds-footer-dot" aria-hidden="true">·</span>
                    <a class="bds-footer-icp" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">鲁ICP备2020045185号-2</a>
                </div>
                <div class="bds-footer-links">
                    <NuxtLink to="/">
                        {{ t('pages.bds.footer.bottomConsole') }}
                        <svg class="bds-icon bds-icon--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#bds-i-arrow-right" /></svg>
                    </NuxtLink>
                    <a href="#top">
                        {{ t('pages.bds.footer.bottomTop') }}
                        <svg class="bds-icon bds-icon--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#bds-i-arrow-up" /></svg>
                    </a>
                </div>
            </div>
        </footer>

        <svg class="bds-sprite" aria-hidden="true" focusable="false" width="0" height="0">
            <symbol id="bds-i-arrow-right" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></symbol>
            <symbol id="bds-i-arrow-up" viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></symbol>
            <symbol id="bds-i-external" viewBox="0 0 24 24"><path d="M7 17 17 7M8 7h9v9" /></symbol>
            <symbol id="bds-i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></symbol>
            <symbol id="bds-i-moon" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></symbol>
            <symbol id="bds-i-menu" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" /></symbol>
            <symbol id="bds-i-x" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12" /></symbol>
        </svg>
    </div>
</template>

<style scoped>
/* （2026-12-19 18:58）主题变量：对齐新版看板 BoardApp.vue 的暖纸 / 深墨 / 橙色强调。 */
.bds-layout {
    --bds-bg: #f6f3ec;
    --bds-bg-soft: #eee9df;
    --bds-bg-elev: #fffdf8;
    --bds-ink: #1b1a17;
    --bds-ink-2: #6b665c;
    --bds-ink-3: #9a9385;
    --bds-line: rgba(27, 26, 23, 0.1);
    --bds-line-strong: rgba(27, 26, 23, 0.17);
    --bds-card: rgba(255, 253, 248, 0.78);
    --bds-card-strong: #fffdf8;
    --bds-chip: rgba(27, 26, 23, 0.06);
    --bds-accent: #e8590c;
    --bds-accent-strong: #cf4d08;
    --bds-accent-soft: rgba(232, 89, 12, 0.11);
    --bds-accent-tint: #fdeee1;
    --bds-accent-contrast: #fffaf5;
    --bds-highlight: rgba(246, 196, 83, 0.55);
    --bds-yellow: #f6c453;
    --bds-green: #2a9662;
    --bds-green-soft: rgba(42, 150, 98, 0.12);
    --bds-red: #d64545;
    --bds-red-soft: rgba(214, 69, 69, 0.1);
    --bds-shadow-sm: 0 2px 8px rgba(27, 26, 23, 0.03), 0 14px 34px -12px rgba(27, 26, 23, 0.1);
    --bds-shadow: 0 30px 70px -24px rgba(27, 26, 23, 0.3), 0 10px 28px -8px rgba(27, 26, 23, 0.08);
    --bds-font-ui: 'HarmonyOS Sans SC', 'MiSans', 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Segoe UI',
        system-ui, -apple-system, sans-serif;
    --bds-font-num: 'Bahnschrift', 'DIN Alternate', 'Segoe UI Variable Display', 'Segoe UI', var(--bds-font-ui);
    --bds-font-serif: Georgia, 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', serif;

    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    min-height: 100dvh;
    background: var(--bds-bg);
    color: var(--bds-ink);
    font-family: var(--bds-font-ui);
    font-size: 16px;
    line-height: 1.6;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    text-rendering: optimizeLegibility;
    overflow-x: clip;
    transition: background-color 0.3s ease, color 0.3s ease;
}

/* （2026-12-19 18:58）深色主题：沿用看板 html.mi-dark 的配色，橙色提亮为 #ff8a3d。 */
.bds-layout[data-bds-theme='dark'] {
    --bds-bg: #141517;
    --bds-bg-soft: #191b1e;
    --bds-bg-elev: #1d1f23;
    --bds-ink: #f2f0ea;
    --bds-ink-2: #a7a29a;
    --bds-ink-3: #7b766e;
    --bds-line: rgba(255, 255, 255, 0.11);
    --bds-line-strong: rgba(255, 255, 255, 0.19);
    --bds-card: rgba(32, 34, 38, 0.74);
    --bds-card-strong: #1e2024;
    --bds-chip: rgba(255, 255, 255, 0.07);
    --bds-accent: #ff8a3d;
    --bds-accent-strong: #ffa25f;
    --bds-accent-soft: rgba(255, 138, 61, 0.14);
    --bds-accent-tint: rgba(255, 138, 61, 0.1);
    --bds-accent-contrast: #1b1a17;
    --bds-highlight: rgba(246, 196, 83, 0.28);
    --bds-green: #4cc38a;
    --bds-green-soft: rgba(76, 195, 138, 0.14);
    --bds-red: #ff7b72;
    --bds-red-soft: rgba(255, 123, 114, 0.12);
    --bds-shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.22), 0 14px 34px -12px rgba(0, 0, 0, 0.42);
    --bds-shadow: 0 30px 70px -24px rgba(0, 0, 0, 0.72), 0 10px 28px -8px rgba(0, 0, 0, 0.36);
}

/* （2026-12-19 18:58）使用本布局时只给 html 加平滑滚动与深色 overscroll 底色，离开 /bds 自动失效。 */
:global(html:has(.bds-layout)) {
    scroll-behavior: smooth;
    /*（2026-12-19 19:26）锚点跳转时为 sticky 顶栏留出高度，章节标题不贴着顶栏。*/
    scroll-padding-top: 86px;
    background: #f6f3ec;
}

:global(html:has(.bds-layout[data-bds-theme='dark'])) {
    background: #141517;
}

@media (prefers-reduced-motion: reduce) {
    :global(html:has(.bds-layout)) {
        scroll-behavior: auto;
    }
}

.bds-layout *,
.bds-layout *::before,
.bds-layout *::after {
    box-sizing: border-box;
}

/* 站点的 fonts.css 用 * 指定了 OPPO Sans，这里把 bds 布局内所有元素收回到本地字体栈。 */
.bds-layout :where(button, input, select, textarea, a, p, h1, h2, h3, h4, ul, ol, li, span, strong, em, code, pre) {
    font-family: inherit;
}

.bds-layout ::selection {
    background: var(--bds-yellow);
    color: #1a1a1a;
}

.bds-icon {
    width: 18px;
    height: 18px;
    flex: none;
    display: block;
}

.bds-icon--sm {
    width: 14px;
    height: 14px;
}

.bds-sprite {
    position: absolute;
    width: 0;
    height: 0;
    overflow: hidden;
}

/* 键盘用户跳转链接 */
.bds-skip {
    position: fixed;
    top: 12px;
    left: 50%;
    z-index: 100;
    transform: translate(-50%, -160%);
    padding: 10px 18px;
    border-radius: 999px;
    background: var(--bds-ink);
    color: var(--bds-bg);
    font-size: 14px;
    font-weight: 600;
    text-decoration: none;
    transition: transform 0.2s ease;
}

.bds-skip:focus-visible {
    transform: translate(-50%, 0);
    outline: 2px solid var(--bds-accent);
    outline-offset: 3px;
}

/* ============ 顶栏：毛玻璃浮动岛 ============ */
.bds-header {
    position: sticky;
    top: 0;
    z-index: 60;
    padding: 14px 24px 0;
    pointer-events: none;
}

.bds-header-inner {
    pointer-events: auto;
    position: relative;
    max-width: 1200px;
    height: 64px;
    margin: 0 auto;
    padding: 0 10px 0 16px;
    display: flex;
    align-items: center;
    gap: 20px;
    border: 1px solid transparent;
    border-radius: 22px;
    background: color-mix(in srgb, var(--bds-bg) 58%, transparent);
    -webkit-backdrop-filter: blur(16px) saturate(1.35);
    backdrop-filter: blur(16px) saturate(1.35);
    transition: background-color 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease;
}

.bds-header.is-scrolled .bds-header-inner,
.bds-header.is-open .bds-header-inner {
    background: color-mix(in srgb, var(--bds-bg) 82%, transparent);
    border-color: var(--bds-line);
    box-shadow: 0 14px 34px -18px rgba(27, 26, 23, 0.28), 0 2px 8px rgba(27, 26, 23, 0.04);
}

.bds-layout[data-bds-theme='dark'] .bds-header.is-scrolled .bds-header-inner,
.bds-layout[data-bds-theme='dark'] .bds-header.is-open .bds-header-inner {
    box-shadow: 0 16px 36px -16px rgba(0, 0, 0, 0.7), 0 1px 0 rgba(255, 255, 255, 0.04) inset;
}

.bds-brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    flex: none;
    color: var(--bds-ink);
    text-decoration: none;
    border-radius: 14px;
}

.bds-brand img {
    width: 38px;
    height: 38px;
    border-radius: 11px;
    box-shadow: 0 5px 14px -4px rgba(232, 89, 12, 0.35);
    transition: transform 0.25s ease;
}

.bds-brand:hover img {
    transform: rotate(-4deg) scale(1.04);
}

.bds-brand-text {
    display: flex;
    flex-direction: column;
    line-height: 1.1;
}

.bds-brand-text strong {
    font-size: 16px;
    font-weight: 700;
    letter-spacing: 0.01em;
    color: var(--bds-ink);
    white-space: nowrap;
}

.bds-brand-text em {
    margin-top: 3px;
    font-style: normal;
    font-family: var(--bds-font-num);
    font-size: 9.5px;
    font-weight: 600;
    letter-spacing: 0.15em;
    text-transform: uppercase;
    color: var(--bds-ink-3);
    white-space: nowrap;
}

.bds-nav {
    display: flex;
    align-items: center;
    gap: 2px;
    margin: 0 auto;
    padding: 4px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--bds-ink) 5%, transparent);
}

.bds-nav a {
    padding: 7px 15px;
    border-radius: 999px;
    font-size: 14px;
    font-weight: 500;
    color: var(--bds-ink-2);
    text-decoration: none;
    white-space: nowrap;
    transition: color 0.2s ease, background-color 0.2s ease;
}

.bds-nav a:hover,
.bds-nav a:focus-visible {
    color: var(--bds-ink);
    background: color-mix(in srgb, var(--bds-bg-elev) 85%, transparent);
    outline: none;
}

.bds-header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
    flex: none;
}

.bds-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 50%;
    background: transparent;
    color: var(--bds-ink-2);
    cursor: pointer;
    transition: color 0.2s ease, background-color 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
}

.bds-icon-btn:hover {
    color: var(--bds-ink);
    background: var(--bds-chip);
}

.bds-icon-btn:focus-visible {
    outline: 2px solid var(--bds-accent);
    outline-offset: 2px;
}

.bds-icon-btn:active {
    transform: scale(0.94);
}

.bds-menu-btn {
    display: none;
}

.bds-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    height: 42px;
    padding: 0 18px;
    border: 1px solid transparent;
    border-radius: 999px;
    font-size: 14px;
    font-weight: 600;
    line-height: 1;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    transition: transform 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
}

.bds-btn--primary {
    background: var(--bds-accent);
    color: var(--bds-accent-contrast);
    box-shadow: 0 8px 18px -8px rgba(232, 89, 12, 0.55);
}

.bds-btn--primary:hover {
    background: var(--bds-accent-strong);
    transform: translateY(-1px);
    box-shadow: 0 12px 22px -8px rgba(232, 89, 12, 0.55);
}

.bds-btn--primary:active {
    transform: translateY(0);
}

.bds-btn:focus-visible {
    outline: 2px solid var(--bds-accent);
    outline-offset: 2px;
}

.bds-header-cta {
    height: 40px;
    padding: 0 16px;
    font-size: 13.5px;
}

/* 移动端下拉菜单 */
.bds-mobile-menu {
    pointer-events: auto;
    position: absolute;
    top: calc(100% + 6px);
    left: 24px;
    right: 24px;
    max-width: 480px;
    margin-left: auto;
    padding: 10px;
    border: 1px solid var(--bds-line);
    border-radius: 24px;
    background: color-mix(in srgb, var(--bds-bg-elev) 94%, transparent);
    -webkit-backdrop-filter: blur(24px) saturate(1.4);
    backdrop-filter: blur(24px) saturate(1.4);
    box-shadow: var(--bds-shadow);
}

.bds-mobile-nav {
    display: flex;
    flex-direction: column;
}

.bds-mobile-nav a {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 13px 12px;
    border-radius: 14px;
    font-size: 15px;
    font-weight: 600;
    color: var(--bds-ink);
    text-decoration: none;
}

.bds-mobile-nav a:hover {
    background: var(--bds-chip);
}

.bds-mobile-nav a .bds-icon {
    margin-left: auto;
    color: var(--bds-ink-3);
}

.bds-mobile-index {
    font-family: var(--bds-font-num);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--bds-accent);
    width: 18px;
}

.bds-mobile-cta {
    width: 100%;
    height: 46px;
    margin-top: 6px;
}

.bds-menu-enter-active,
.bds-menu-leave-active {
    transition: opacity 0.18s ease, transform 0.18s ease;
}

.bds-menu-enter-from,
.bds-menu-leave-to {
    opacity: 0;
    transform: translateY(-8px) scale(0.985);
}

/* ============ 主体 ============ */
.bds-main {
    flex: 1 0 auto;
    width: 100%;
}

/* ============ 页脚 ============ */
.bds-footer {
    position: relative;
    flex: none;
    margin-top: 0;
    overflow: hidden;
    background: #171614;
    color: #f2f0ea;
}

.bds-layout[data-bds-theme='dark'] .bds-footer {
    background: #0f1012;
    border-top: 1px solid rgba(255, 255, 255, 0.07);
}

.bds-footer-glow {
    position: absolute;
    left: -120px;
    bottom: -220px;
    width: 560px;
    height: 460px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(232, 89, 12, 0.24), transparent 66%);
    pointer-events: none;
}

.bds-footer-glow::after {
    content: '';
    position: absolute;
    right: -620px;
    bottom: 260px;
    width: 520px;
    height: 420px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(246, 196, 83, 0.1), transparent 66%);
}

.bds-footer-inner {
    position: relative;
    max-width: 1240px;
    margin: 0 auto;
    padding: 64px 28px 44px;
    display: grid;
    grid-template-columns: minmax(0, 1.55fr) minmax(0, 0.62fr) minmax(0, 0.68fr);
    gap: 56px;
}

.bds-footer-brand {
    max-width: 400px;
}

.bds-footer-logo {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    color: #f7f4ec;
    text-decoration: none;
}

.bds-footer-logo img {
    width: 48px;
    height: 48px;
    border-radius: 14px;
    box-shadow: 0 8px 22px -6px rgba(232, 89, 12, 0.5);
}

.bds-footer-logo span {
    display: flex;
    flex-direction: column;
    line-height: 1.15;
}

.bds-footer-logo strong {
    font-size: 19px;
    font-weight: 700;
    letter-spacing: 0.01em;
    color: #f7f4ec;
}

.bds-footer-logo em {
    margin-top: 3px;
    font-style: normal;
    font-family: var(--bds-font-num);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: #b5aea0;
}

.bds-footer-brand p {
    margin: 18px 0 20px;
    font-size: 14px;
    line-height: 1.85;
    color: #b5aea0;
}

.bds-footer-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.bds-footer-badges span {
    display: inline-flex;
    align-items: center;
    height: 28px;
    padding: 0 11px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.04);
    font-size: 12px;
    font-weight: 500;
    color: #d8d2c6;
}

.bds-footer-badges span:first-child {
    border-color: rgba(255, 138, 61, 0.28);
    background: rgba(232, 89, 12, 0.14);
    color: #ffb27d;
}

.bds-footer-col {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 11px;
}

.bds-footer-col h3 {
    margin: 4px 0 8px;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #8f897d;
}

.bds-footer-col a {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 14px;
    color: #d8d2c6;
    text-decoration: none;
    transition: color 0.2s ease, transform 0.2s ease;
}

.bds-footer-col a:hover {
    color: #ff9a57;
    transform: translateX(2px);
}

.bds-footer-col a:focus-visible,
.bds-footer-logo:focus-visible,
.bds-footer-links a:focus-visible {
    outline: 2px solid #ff8a3d;
    outline-offset: 4px;
    border-radius: 4px;
}

.bds-footer-bottom {
    position: relative;
    max-width: 1240px;
    margin: 0 auto;
    padding: 22px 28px 28px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    font-size: 12.5px;
    color: #8f897d;
}

.bds-footer-copy {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
}

.bds-footer-dot {
    opacity: 0.6;
}

/* （2026-12-19 20:14）ICP 备案链接：与底栏文字同色，悬停时提亮并加下划线。 */
.bds-footer-icp {
    color: inherit;
    text-decoration: none;
    transition: color 0.2s ease;
}

.bds-footer-icp:hover {
    color: #d8d2c6;
    text-decoration: underline;
}

.bds-footer-icp:focus-visible {
    outline: 2px solid #ff8a3d;
    outline-offset: 3px;
    border-radius: 4px;
}

.bds-footer-links {
    display: flex;
    align-items: center;
    gap: 20px;
}

.bds-footer-links a {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: #d8d2c6;
    text-decoration: none;
    transition: color 0.2s ease;
}

.bds-footer-links a:hover {
    color: #ff9a57;
}

/* ============ 响应式 ============ */
@media (max-width: 960px) {
    .bds-nav {
        display: none;
    }

    .bds-menu-btn {
        display: inline-flex;
    }

    .bds-header-inner {
        gap: 12px;
    }

    .bds-footer-inner {
        grid-template-columns: minmax(0, 1.3fr) minmax(0, 0.7fr) minmax(0, 0.8fr);
        gap: 36px;
    }
}

@media (max-width: 760px) {
    .bds-footer-inner {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 36px 24px;
        padding: 48px 22px 32px;
    }

    .bds-footer-brand {
        grid-column: 1 / -1;
    }

    .bds-footer-bottom {
        flex-direction: column;
        align-items: flex-start;
        padding: 20px 22px 26px;
    }
}

@media (max-width: 640px) {
    .bds-header {
        padding: 10px 12px 0;
    }

    .bds-header-inner {
        height: 58px;
        padding: 0 8px 0 11px;
        gap: 8px;
        border-radius: 19px;
    }

    .bds-brand {
        gap: 8px;
    }

    .bds-brand img {
        width: 34px;
        height: 34px;
        border-radius: 10px;
    }

    .bds-brand-text strong {
        font-size: 15px;
    }

    .bds-brand-text em {
        font-size: 8.5px;
        letter-spacing: 0.12em;
    }

    .bds-header-cta {
        display: none;
    }

    .bds-icon-btn {
        width: 36px;
        height: 36px;
    }

    .bds-mobile-menu {
        left: 12px;
        right: 12px;
        top: calc(100% + 4px);
    }

    .bds-footer-glow {
        left: -220px;
        bottom: -260px;
    }
}
</style>
