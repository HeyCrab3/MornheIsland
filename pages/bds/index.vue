<script setup lang="ts">
// （2026-12-19 18:58）新建「莫宁岛看板 MornheIsland Board」宣传落地页：Hero + 看板界面 mock、功能 Bento、使用场景、源码构建获取方式、FAQ 与结尾 CTA。
// （2026-12-19 18:58）所有可见文案均走 pages.bds.* 词条；本页为公开页，不设 protected，保持独立 bds 布局。
import { computed, h, onBeforeUnmount, onMounted, ref, watch } from 'vue'

definePageMeta({ layout: 'bds', wide: true })

const { t, locale } = useI18n()

// （2026-12-25 19:10）Hero 打字机：节奏对照 AIWB（逐字 150ms、停 2s、逐字删除 60ms、换词前停 600ms），
// 第一行固定、第二行是循环词（渐变大字 + 脉冲光标）；语言切换时重播。
// 系统开了「减少动态效果」就不打字，直接静态显示整句。SSR/首帧都从空串开始，避免水合不一致。
// （2026-12-25 19:50）词库改为多样化功能句：「一块屏幕，」后面轮流打出 7 句（课表天气公告 / 扫码通知 / 离线 / 考试 / 壁纸 / 自定义 / 全校集控）。
const heroWords = computed(() => [
    t('pages.bds.hero.sloganWord1'),
    t('pages.bds.hero.sloganWord2'),
    t('pages.bds.hero.sloganWord3'),
    t('pages.bds.hero.sloganWord4'),
    t('pages.bds.hero.sloganWord5'),
    t('pages.bds.hero.sloganWord6'),
    t('pages.bds.hero.sloganWord7'),
])
const heroReduced = ref(false)
const heroTyped = ref('')
let heroTimer: ReturnType<typeof setTimeout> | null = null
let heroWord = 0
let heroChars = 0
let heroDeleting = false

function stopHeroTypewriter() {
    if (heroTimer !== null) {
        clearTimeout(heroTimer)
        heroTimer = null
    }
}

function heroStep() {
    heroTimer = null
    if (heroReduced.value) return
    const words = heroWords.value.filter(Boolean)
    if (!words.length) return
    const word = words[heroWord % words.length] ?? ''
    if (!heroDeleting) {
        heroChars += 1
        heroTyped.value = word.slice(0, heroChars)
        if (heroChars >= word.length) {
            heroDeleting = true
            heroTimer = setTimeout(heroStep, 2000) // 打完整个词后停 2s（同 AIWB）
            return
        }
        heroTimer = setTimeout(heroStep, 150) // 打字 150ms/字
    } else {
        heroChars -= 1
        heroTyped.value = word.slice(0, Math.max(0, heroChars))
        if (heroChars <= 0) {
            heroDeleting = false
            heroWord = (heroWord + 1) % words.length
            heroTimer = setTimeout(heroStep, 600) // 删空后停 600ms 再打下一个词
            return
        }
        heroTimer = setTimeout(heroStep, 60) // 删除 60ms/字
    }
}

function startHeroTypewriter() {
    stopHeroTypewriter()
    heroTyped.value = ''
    heroWord = 0
    heroChars = 0
    heroDeleting = false
    const reduce = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    heroReduced.value = reduce
    if (reduce || !heroWords.value.filter(Boolean).length) return
    heroTimer = setTimeout(heroStep, 250)
}

// （2026-12-25 19:50）右侧看板预览随鼠标浮动：以 .hero-visual 的中心为原点，按指针相对位置给整块预览一个轻微 3D 倾斜 + 位移，
// rAF 缓动跟随（每帧 0.14）；指针移出预览附近或离开窗口时回正。触屏 / 无 hover 的设备、以及「减少动态效果」时完全不启用。
const heroVisual = ref<HTMLElement | null>(null)
let heroParallaxRaf = 0
let heroParallaxActive = false
let heroParallaxX = 0
let heroParallaxY = 0
let heroParallaxTX = 0
let heroParallaxTY = 0

function heroParallaxStep() {
    heroParallaxRaf = 0
    heroParallaxX += (heroParallaxTX - heroParallaxX) * 0.14
    heroParallaxY += (heroParallaxTY - heroParallaxY) * 0.14
    const el = heroVisual.value
    const settled = Math.abs(heroParallaxTX - heroParallaxX) < 0.0008 && Math.abs(heroParallaxTY - heroParallaxY) < 0.0008
    if (settled) {
        heroParallaxX = heroParallaxTX
        heroParallaxY = heroParallaxTY
    }
    if (el) {
        el.style.setProperty('--hpx', heroParallaxX.toFixed(4))
        el.style.setProperty('--hpy', heroParallaxY.toFixed(4))
    }
    if (!settled) heroParallaxRaf = requestAnimationFrame(heroParallaxStep)
}

function kickHeroParallax() {
    if (!heroParallaxRaf) heroParallaxRaf = requestAnimationFrame(heroParallaxStep)
}

function onHeroParallaxMove(e: PointerEvent) {
    if (!heroParallaxActive || e.pointerType === 'touch') return
    const el = heroVisual.value
    if (!el) return
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) return
    // 归一化到 -1..1：横向按预览宽度的 62% 为半幅、纵向按高度的 90%；超出 1.6 倍视为离得太远，回正
    const nx = (e.clientX - (r.left + r.width / 2)) / (r.width * 0.62)
    const ny = (e.clientY - (r.top + r.height / 2)) / (r.height * 0.9)
    if (Math.abs(nx) > 1.6 || Math.abs(ny) > 1.6) {
        if (heroParallaxTX !== 0 || heroParallaxTY !== 0) {
            heroParallaxTX = 0
            heroParallaxTY = 0
            kickHeroParallax()
        }
        return
    }
    heroParallaxTX = Math.max(-1, Math.min(1, nx))
    heroParallaxTY = Math.max(-1, Math.min(1, ny))
    kickHeroParallax()
}

function onHeroParallaxLeave() {
    heroParallaxTX = 0
    heroParallaxTY = 0
    kickHeroParallax()
}

function setupHeroParallax() {
    if (typeof window === 'undefined' || !window.matchMedia) return
    heroParallaxActive =
        window.matchMedia('(prefers-reduced-motion: no-preference)').matches &&
        window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (!heroParallaxActive) return
    window.addEventListener('pointermove', onHeroParallaxMove, { passive: true })
    document.addEventListener('mouseleave', onHeroParallaxLeave)
    window.addEventListener('blur', onHeroParallaxLeave)
}

function teardownHeroParallax() {
    if (heroParallaxRaf) {
        cancelAnimationFrame(heroParallaxRaf)
        heroParallaxRaf = 0
    }
    heroParallaxActive = false
    window.removeEventListener('pointermove', onHeroParallaxMove)
    document.removeEventListener('mouseleave', onHeroParallaxLeave)
    window.removeEventListener('blur', onHeroParallaxLeave)
}

onMounted(() => {
    startHeroTypewriter()
    setupHeroParallax()
})
watch(locale, () => startHeroTypewriter())

//（2026-12-19 19:27）落地页使用独立标题与描述，避免沿用控制台的页面标题；随站点语言切换。
useHead({
    title: computed(() => t('pages.bds.meta.title')),
    meta: [{ name: 'description', content: computed(() => t('pages.bds.meta.description')) }],
})

// （2026-12-19 18:58）行内 SVG 图标：统一从页面底部 symbol 精灵取用，避免外链图标字体/图片。
const PIcon = (props: { name: string; fill?: boolean }) =>
    h(
        'svg',
        {
            class: 'picon',
            viewBox: '0 0 24 24',
            width: 17,
            height: 17,
            fill: props.fill ? 'currentColor' : 'none',
            stroke: props.fill ? 'none' : 'currentColor',
            'stroke-width': 1.8,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'aria-hidden': 'true',
        },
        [h('use', { href: '#bpi-' + props.name })],
    )

// （2026-12-19 18:58）顶部滚动条幅的短词条（每个词单独成 key，方便三语校验）。
const tickerItems = computed(() => [
    t('pages.bds.ticker.item1'),
    t('pages.bds.ticker.item2'),
    t('pages.bds.ticker.item3'),
    t('pages.bds.ticker.item4'),
    t('pages.bds.ticker.item5'),
    t('pages.bds.ticker.item6'),
    t('pages.bds.ticker.item7'),
    t('pages.bds.ticker.item8'),
    t('pages.bds.ticker.item9'),
    t('pages.bds.ticker.item10'),
])

// （2026-12-19 18:58）Hero 看板 mock 里的今日课表示例；时间与状态是演示数据，科目名走词条。
const timetableRows = computed(() => [
    { time: '07:40', name: t('pages.bds.mock.subject1'), state: 'past' },
    { time: '08:20', name: t('pages.bds.mock.subject2'), state: 'past' },
    { time: '09:15', name: t('pages.bds.mock.subject3'), state: 'past' },
    { time: '10:20', name: t('pages.bds.mock.subject4'), state: 'now' },
    { time: '11:15', name: t('pages.bds.mock.subject5'), state: 'next' },
    { time: '14:00', name: t('pages.bds.mock.subject6'), state: 'future' },
    { time: '14:55', name: t('pages.bds.mock.subject7'), state: 'future' },
])

// （2026-12-19 18:58）扫码通知卡片里的二维码只是示意图形：由固定种子生成，SSR 与客户端结果一致。
type QrCell = { x: number; y: number; fill: string }

function buildQrCells(): QrCell[] {
    const size = 29
    const dark = '#1d1c19'
    const cells: QrCell[] = []
    let seed = 20261219
    const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0
        return seed / 4294967296
    }
    const inFinder = (x: number, y: number) => (x < 8 && y < 8) || (x >= size - 8 && y < 8) || (x < 8 && y >= size - 8)
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            if (inFinder(x, y)) continue
            let on = false
            if (x === 6 && y >= 8 && y < size - 8) on = y % 2 === 0
            else if (y === 6 && x >= 8 && x < size - 8) on = x % 2 === 0
            else on = rand() > 0.52
            if (on) cells.push({ x, y, fill: dark })
        }
    }
    const addFinder = (fx: number, fy: number) => {
        for (let y = 0; y < 7; y++) {
            for (let x = 0; x < 7; x++) {
                const ring = x === 0 || x === 6 || y === 0 || y === 6
                const core = x >= 2 && x <= 4 && y >= 2 && y <= 4
                if (ring || core) cells.push({ x: fx + x, y: fy + y, fill: dark })
            }
        }
    }
    addFinder(0, 0)
    addFinder(size - 7, 0)
    addFinder(0, size - 7)
    return cells
}

const qrCells = buildQrCells()

const localItems = computed(() => [
    t('pages.bds.features.modesLocal1'),
    t('pages.bds.features.modesLocal2'),
    t('pages.bds.features.modesLocal3'),
    t('pages.bds.features.modesLocal4'),
    t('pages.bds.features.modesLocal5'),
    t('pages.bds.features.modesLocal6'),
])

const centralItems = computed(() => [
    t('pages.bds.features.modesCentral1'),
    t('pages.bds.features.modesCentral2'),
    t('pages.bds.features.modesCentral3'),
    t('pages.bds.features.modesCentral4'),
])

const securityItems = computed(() => [
    { icon: 'key', title: t('pages.bds.features.securityItem1Title'), desc: t('pages.bds.features.securityItem1Desc') },
    { icon: 'lock', title: t('pages.bds.features.securityItem2Title'), desc: t('pages.bds.features.securityItem2Desc') },
    { icon: 'shield', title: t('pages.bds.features.securityItem3Title'), desc: t('pages.bds.features.securityItem3Desc') },
    { icon: 'download', title: t('pages.bds.features.securityItem4Title'), desc: t('pages.bds.features.securityItem4Desc') },
])

const classroomPoints = computed(() => [
    t('pages.bds.scenes.classroomPoint1'),
    t('pages.bds.scenes.classroomPoint2'),
    t('pages.bds.scenes.classroomPoint3'),
    t('pages.bds.scenes.classroomPoint4'),
])

const centralPoints = computed(() => [
    t('pages.bds.scenes.centralPoint1'),
    t('pages.bds.scenes.centralPoint2'),
    t('pages.bds.scenes.centralPoint3'),
    t('pages.bds.scenes.centralPoint4'),
])

const centralScreens = computed(() => [
    t('pages.bds.scenes.centralScreen1'),
    t('pages.bds.scenes.centralScreen2'),
    t('pages.bds.scenes.centralScreen3'),
])

const centralHubChips = computed(() => [
    t('pages.bds.scenes.centralHubChip1'),
    t('pages.bds.scenes.centralHubChip2'),
    t('pages.bds.scenes.centralHubChip3'),
    t('pages.bds.scenes.centralHubChip4'),
])

// （2026-12-19 18:58）源码构建步骤：命令本身不翻译，步骤标题走词条；复制按钮复制整段的纯命令。
type BuildStep = { id: string; no: string; title: string; lines: string[] }

const buildSteps = computed<BuildStep[]>(() => [
    {
        id: 'clone',
        no: '01',
        title: t('pages.bds.download.step1'),
        lines: ['git clone https://github.com/HeyCrab3/MornheIsland.git', 'cd MornheIsland/desktop'],
    },
    {
        id: 'dev',
        no: '02',
        title: t('pages.bds.download.step2'),
        lines: ['npm install', 'npm run tauri dev'],
    },
    {
        id: 'build',
        no: '03',
        title: t('pages.bds.download.step3'),
        lines: ['npm run tauri build'],
    },
])

//（2026-12-19 19:17）窄屏下让长 URL 只在 / 处分行（<wbr> 不进入复制文本），避免命令被逐字符截断或溢出面板。
function codeSegments(line: string): string[] {
    return line.split(/(?<=\/)/).filter(Boolean)
}

const copiedId = ref('')
const copyFailedId = ref('')
let copyTimer: ReturnType<typeof setTimeout> | undefined

function resetCopyState() {
    copiedId.value = ''
    copyFailedId.value = ''
}

function legacyCopy(text: string): boolean {
    // （2026-12-19 18:58）navigator.clipboard 不可用时的兜底（仅浏览器内、由点击触发，SSR 不会执行）。
    try {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.setAttribute('readonly', '')
        ta.style.position = 'fixed'
        ta.style.top = '0'
        ta.style.left = '0'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(ta)
        return ok
    } catch {
        return false
    }
}

async function copyStep(step: BuildStep) {
    if (copyTimer) clearTimeout(copyTimer)
    const text = step.lines.join('\n')
    let ok = false
    try {
        await navigator.clipboard.writeText(text)
        ok = true
    } catch {
        ok = legacyCopy(text)
    }
    if (ok) {
        copiedId.value = step.id
        copyFailedId.value = ''
    } else {
        copyFailedId.value = step.id
        copiedId.value = ''
    }
    copyTimer = setTimeout(resetCopyState, 2400)
}

onBeforeUnmount(() => {
    if (copyTimer) clearTimeout(copyTimer)
    stopHeroTypewriter()
    teardownHeroParallax()
})

const faqItems = computed(() => [
    { q: t('pages.bds.faq.q1'), a: t('pages.bds.faq.a1') },
    { q: t('pages.bds.faq.q2'), a: t('pages.bds.faq.a2') },
    { q: t('pages.bds.faq.q3'), a: t('pages.bds.faq.a3') },
    { q: t('pages.bds.faq.q4'), a: t('pages.bds.faq.a4') },
    { q: t('pages.bds.faq.q5'), a: t('pages.bds.faq.a5') },
    { q: t('pages.bds.faq.q6'), a: t('pages.bds.faq.a6') },
    { q: t('pages.bds.faq.q7'), a: t('pages.bds.faq.a7') },
])

const GITHUB_URL = 'https://github.com/HeyCrab3/MornheIsland'
const ISSUES_URL = 'https://github.com/HeyCrab3/MornheIsland/issues'
const README_URL = 'https://github.com/HeyCrab3/MornheIsland/blob/master/desktop/README.md'
// （2026-12-19 21:30）桌面端 0.0.1 测试版已发布到 GitHub Release（资产名 ASCII，便于命令行下载）；下载区主按钮直链安装包。
const BOARD_RELEASE_URL = 'https://github.com/HeyCrab3/MornheIsland/releases/tag/board-v0.0.1'
const BOARD_DOWNLOAD_URL = 'https://github.com/HeyCrab3/MornheIsland/releases/download/board-v0.0.1/MornheIsland-Board_0.0.1_x64-setup.exe'
</script>

<template>
    <!-- （2026-12-19 18:58）莫宁岛看板宣传落地页：全页文案走 pages.bds.*，所有插画/看板预览均由 HTML + CSS + 内联 SVG 自制。 -->
    <div class="bds-page">
        <!-- ============ Hero ============ -->
        <section id="top" class="hero">
            <div class="hero-decor" aria-hidden="true">
                <div class="hero-glow hero-glow--orange"></div>
                <div class="hero-glow hero-glow--amber"></div>
                <div class="hero-grid"></div>
            </div>

            <div class="container hero-inner">
                <div class="hero-copy">
                    <div class="hero-kicker hero-anim" style="--d: 0ms">
                        <img src="/boards-logo.png" alt="" width="24" height="24" />
                        <span>{{ t('pages.bds.hero.kicker') }}</span>
                        <i class="hero-kicker-tag">{{ t('pages.bds.hero.kickerTag') }}</i>
                    </div>

                    <h1 class="hero-title hero-anim" :class="{ 'is-en': locale === 'en' }" style="--d: 60ms">
                        <span class="hero-title-cn">{{ t('pages.bds.hero.title') }}</span>
                        <span class="hero-title-en">{{ t('pages.bds.hero.titleEn') }}</span>
                    </h1>

                    <!-- （2026-12-25 19:10）参照 AIWB 的打字机：第一行固定，第二行整行大字渐变循环打字 + 脉冲光标；读屏与 reduced-motion 用整句。 -->
                    <p class="hero-slogan hero-anim" :class="{ 'is-en': locale === 'en' }" style="--d: 120ms">
                        <span class="hero-slogan-prefix" aria-hidden="true">{{ t('pages.bds.hero.sloganPrefix') }}</span>
                        <template v-if="heroReduced">
                            <span class="hero-slogan-typed hero-slogan-static">
                                <span class="hero-slogan-mark">{{ heroWords.filter(Boolean)[0] }}</span>
                            </span>
                        </template>
                        <template v-else>
                            <span class="hero-slogan-typed" aria-hidden="true">
                                <span class="hero-slogan-mark">{{ heroTyped }}</span><i class="hero-caret" aria-hidden="true"></i>
                            </span>
                        </template>
                        <span class="hero-sr">{{ t('pages.bds.hero.sloganStatic') }}</span>
                    </p>

                    <p class="hero-desc hero-anim" style="--d: 180ms">{{ t('pages.bds.hero.desc') }}</p>

                    <div class="hero-actions hero-anim" style="--d: 240ms">
                        <NuxtLink to="/" class="pbtn pbtn--primary pbtn--lg">
                            {{ t('pages.bds.hero.ctaPrimary') }}
                            <PIcon name="arrow-right" />
                        </NuxtLink>
                        <a href="#features" class="pbtn pbtn--ghost pbtn--lg">
                            {{ t('pages.bds.hero.ctaSecondary') }}
                            <PIcon name="arrow-down" />
                        </a>
                        <a href="#download" class="hero-link">
                            {{ t('pages.bds.hero.ctaDownload') }}
                            <PIcon name="arrow-right" />
                        </a>
                    </div>

                    <ul class="hero-proof hero-anim" style="--d: 300ms">
                        <li><PIcon name="check" />{{ t('pages.bds.hero.proofSystem') }}</li>
                        <li><PIcon name="check" />{{ t('pages.bds.hero.proofOffline') }}</li>
                        <li><PIcon name="check" />{{ t('pages.bds.hero.proofFree') }}</li>
                    </ul>

                    <a href="#download" class="hero-status hero-anim" style="--d: 340ms">
                        <span class="pulse-dot" aria-hidden="true"></span>
                        <span>{{ t('pages.bds.hero.status') }}</span>
                        <span class="hero-status-link">{{ t('pages.bds.hero.statusLink') }}<PIcon name="arrow-right" /></span>
                    </a>
                </div>

                <!-- （2026-12-19 18:58）用 HTML/CSS 复原的新版看板界面：顶栏、天气、大时钟与课时、浮动岛课表、公告、一言与壁纸署名。 -->
                <div ref="heroVisual" class="hero-visual hero-anim" style="--d: 200ms">
                    <!-- （2026-12-25 19:50）hero-float：随鼠标 3D 浮动的内层（外层 .hero-anim 负责入场动画，避免两处 transform 打架） -->
                    <div class="hero-float">
                    <div class="hero-visual-halo" aria-hidden="true"></div>

                    <div class="float-chip float-chip--sync" aria-hidden="true">
                        <span class="float-chip-icon float-chip-icon--green"><PIcon name="wifi" /></span>
                        <span class="float-chip-text">
                            <strong>{{ t('pages.bds.hero.chipSync') }}</strong>
                            <em>{{ t('pages.bds.hero.chipSyncSub') }}</em>
                        </span>
                    </div>

                    <div class="board-window">
                        <div class="board-window-bar" aria-hidden="true">
                            <span class="window-dots"><i></i><i></i><i></i></span>
                            <span class="window-title">
                                <strong>{{ t('pages.bds.mock.windowTitle') }}</strong>
                                <em>· {{ t('pages.bds.mock.windowSub') }}</em>
                            </span>
                            <span class="window-caption">{{ t('pages.bds.hero.captionRight') }}</span>
                        </div>

                        <div class="mock-screen" role="img" :aria-label="t('pages.bds.mock.ariaBoard')">
                            <!-- 顶栏：版本 / 班级状态 / 三个功能入口 -->
                            <div class="mk-top">
                                <div class="mk-version">
                                    <span class="mk-version-line">
                                        <strong>{{ t('pages.bds.mock.version') }}</strong>
                                        <em>{{ t('pages.bds.mock.build') }}</em>
                                    </span>
                                    <span class="mk-version-device">{{ t('pages.bds.mock.device') }}</span>
                                </div>
                                <div class="mk-class">
                                    <strong>{{ t('pages.bds.mock.className') }}</strong>
                                    <span><i class="mk-dot"></i>{{ t('pages.bds.mock.classState') }}</span>
                                </div>
                                <div class="mk-actions">
                                    <span class="mk-action"><PIcon name="sliders" /><span>{{ t('pages.bds.mock.actionCustom') }}</span></span>
                                    <span class="mk-action mk-action--hot"><PIcon name="scan" /><span>{{ t('pages.bds.mock.actionNotify') }}</span></span>
                                    <span class="mk-action"><PIcon name="gear" /><span>{{ t('pages.bds.mock.actionSettings') }}</span></span>
                                </div>
                            </div>

                            <!-- 天气 -->
                            <div class="mk-weather">
                                <div class="mk-wx-main">
                                    <span class="mk-wx-emoji">☀️</span>
                                    <span class="mk-wx-temp">{{ t('pages.bds.mock.weatherTemp') }}</span>
                                </div>
                                <div class="mk-wx-place">{{ t('pages.bds.mock.weather') }} · {{ t('pages.bds.mock.weatherCity') }}</div>
                                <div class="mk-wx-line">{{ t('pages.bds.mock.weatherRange') }}</div>
                                <div class="mk-wx-line">{{ t('pages.bds.mock.weatherFeels') }}</div>
                                <div class="mk-wx-line">{{ t('pages.bds.mock.weatherWind') }}</div>
                            </div>

                            <!-- 中央：大时钟 / 日期 / 当前课时 / 进度 / 下一节 -->
                            <div class="mk-center">
                                <div class="mk-clock">
                                    <span class="mk-clock-main">{{ t('pages.bds.mock.clockMain') }}</span>
                                    <span class="mk-clock-sec">:{{ t('pages.bds.mock.clockSec') }}</span>
                                </div>
                                <div class="mk-date">{{ t('pages.bds.mock.date') }}</div>
                                <div class="mk-lesson">
                                    <span class="mk-lesson-pill"><i></i>{{ t('pages.bds.mock.lessonLabel') }}</span>
                                    <strong class="mk-lesson-name">{{ t('pages.bds.mock.lessonName') }}</strong>
                                    <div class="mk-lesson-meta">
                                        <span>{{ t('pages.bds.mock.lessonTime') }}</span>
                                        <i>·</i>
                                        <span>{{ t('pages.bds.mock.lessonRemain') }}</span>
                                    </div>
                                    <div class="mk-progress"><i></i></div>
                                </div>
                                <div class="mk-next">
                                    <span>{{ t('pages.bds.mock.nextLabel') }}</span>
                                    <strong>{{ t('pages.bds.mock.nextName') }}</strong>
                                    <em>{{ t('pages.bds.mock.nextTime') }}</em>
                                </div>
                            </div>

                            <!-- 右侧今日课表浮动岛 -->
                            <div class="mk-island">
                                <div class="mk-island-head">
                                    <span class="mk-island-title"><PIcon name="calendar" />{{ t('pages.bds.mock.timetableTitle') }}</span>
                                    <span class="mk-island-day">{{ t('pages.bds.mock.timetableDay') }}</span>
                                </div>
                                <ul class="mk-rows">
                                    <li v-for="row in timetableRows" :key="row.time" class="mk-row" :class="'is-' + row.state">
                                        <span class="mk-row-time">{{ row.time }}</span>
                                        <span class="mk-row-name">{{ row.name }}</span>
                                        <span v-if="row.state === 'now'" class="mk-row-tag mk-row-tag--now">{{ t('pages.bds.mock.timetableNow') }}</span>
                                        <span v-else-if="row.state === 'next'" class="mk-row-tag">{{ t('pages.bds.mock.timetableNext') }}</span>
                                    </li>
                                </ul>
                            </div>

                            <!-- 左下公告卡 -->
                            <div class="mk-notice">
                                <span class="mk-notice-tag">{{ t('pages.bds.mock.noticeLabel') }}</span>
                                <p>{{ t('pages.bds.mock.noticeText') }}</p>
                            </div>

                            <!-- 底部：一言、壁纸署名、上拉提示 -->
                            <div class="mk-foot">
                                <div class="mk-quote">
                                    <span>{{ t('pages.bds.mock.quote') }}</span>
                                    <em>{{ t('pages.bds.mock.quoteSource') }}</em>
                                </div>
                                <div class="mk-pull"><i></i>{{ t('pages.bds.mock.pullHint') }}</div>
                                <div class="mk-credit">{{ t('pages.bds.mock.credit') }}</div>
                            </div>
                        </div>
                    </div>

                    <div class="float-chip float-chip--notify" aria-hidden="true">
                        <span class="float-chip-icon float-chip-icon--orange"><PIcon name="scan" /></span>
                        <span class="float-chip-text">
                            <strong>{{ t('pages.bds.hero.chipNotify') }}</strong>
                            <em>{{ t('pages.bds.hero.chipNotifySub') }}</em>
                        </span>
                    </div>

                    <p class="hero-caption">
                        <span class="hero-caption-dot" aria-hidden="true"></span>
                        {{ t('pages.bds.hero.caption') }}
                    </p>
                    </div>
                </div>
            </div>
        </section>

        <!-- ============ 滚动关键词条幅（装饰） ============ -->
        <div class="ticker" aria-hidden="true">
            <div class="ticker-track">
                <div v-for="group in 2" :key="group" class="ticker-group">
                    <span v-for="(item, i) in tickerItems" :key="i" class="ticker-item"><i></i>{{ item }}</span>
                </div>
            </div>
        </div>

        <!-- ============ 功能特性 ============ -->
        <section id="features" class="section section--features">
            <div class="container">
                <header class="section-head">
                    <span class="eyebrow"><i></i>{{ t('pages.bds.features.eyebrow') }}</span>
                    <h2 class="section-title">{{ t('pages.bds.features.title') }}</h2>
                    <p class="section-desc">{{ t('pages.bds.features.desc') }}</p>
                </header>

                <div class="bento">
                    <!-- 卡片 A：独立模式 vs 集控模式 -->
                    <article class="fcard fcard--modes">
                        <div class="fcard-head">
                            <span class="fcard-icon"><PIcon name="layers" /></span>
                            <span class="fcard-tag">{{ t('pages.bds.features.coreTag') }}</span>
                        </div>
                        <h3 class="fcard-title">{{ t('pages.bds.features.modesTitle') }}</h3>
                        <p class="fcard-desc">{{ t('pages.bds.features.modesDesc') }}</p>

                        <div class="modes">
                            <div class="mode-panel mode-panel--local">
                                <div class="mode-head">
                                    <span class="mode-name"><i class="mode-dot"></i>{{ t('pages.bds.features.modesLocalTitle') }}</span>
                                    <span class="mode-badge">{{ t('pages.bds.features.modesLocalBadge') }}</span>
                                </div>
                                <div class="mode-chips">
                                    <span v-for="(item, i) in localItems" :key="i" class="mode-chip">{{ item }}</span>
                                </div>
                                <div class="mode-foot"><PIcon name="check" />{{ t('pages.bds.features.modesFootLocal') }}</div>
                            </div>

                            <div class="mode-or" aria-hidden="true">
                                <span class="mode-or-badge">{{ t('pages.bds.features.modesSwitch') }}</span>
                            </div>

                            <div class="mode-panel mode-panel--central">
                                <div class="mode-head">
                                    <span class="mode-name"><i class="mode-dot mode-dot--accent"></i>{{ t('pages.bds.features.modesCentralTitle') }}</span>
                                    <span class="mode-badge mode-badge--accent">{{ t('pages.bds.features.modesCentralBadge') }}</span>
                                </div>
                                <div class="mode-chips">
                                    <span v-for="(item, i) in centralItems" :key="i" class="mode-chip">{{ item }}</span>
                                </div>
                                <div class="mode-foot mode-foot--accent"><PIcon name="refresh" />{{ t('pages.bds.features.modesFootCentral') }}</div>
                            </div>
                        </div>
                    </article>

                    <!-- 卡片 B：扫码通知 -->
                    <article class="fcard fcard--notify">
                        <div class="fcard-head">
                            <span class="fcard-icon fcard-icon--accent"><PIcon name="bell" /></span>
                            <span class="fcard-tag fcard-tag--accent">{{ t('pages.bds.features.notifyTag') }}</span>
                        </div>
                        <h3 class="fcard-title">{{ t('pages.bds.features.notifyTitle') }}</h3>
                        <p class="fcard-desc">{{ t('pages.bds.features.notifyDesc') }}</p>

                        <div class="notify-stage" aria-hidden="true">
                            <div class="phone">
                                <span class="phone-notch"></span>
                                <div class="phone-screen">
                                    <span class="phone-kicker">{{ t('pages.bds.features.notifyPhoneLabel') }}</span>
                                    <div class="qr">
                                        <svg viewBox="0 0 29 29" shape-rendering="crispEdges">
                                            <rect width="29" height="29" fill="#ffffff" />
                                            <rect v-for="(cell, i) in qrCells" :key="i" :x="cell.x" :y="cell.y" width="1" height="1" :fill="cell.fill" />
                                        </svg>
                                    </div>
                                    <span class="phone-warn"><PIcon name="lock" />{{ t('pages.bds.features.notifyPhoneHint') }}</span>
                                </div>
                            </div>

                            <div class="toast">
                                <div class="toast-head">
                                    <span class="toast-badge toast-badge--urgent"><PIcon name="bell" />{{ t('pages.bds.features.notifyDemoUrgent') }}</span>
                                    <span class="toast-badge toast-badge--pin"><PIcon name="pin" />{{ t('pages.bds.features.notifyDemoPinned') }}</span>
                                    <span class="toast-from">{{ t('pages.bds.features.notifyDemoFrom') }}</span>
                                </div>
                                <p class="toast-msg">{{ t('pages.bds.features.notifyDemoMessage') }}</p>
                                <div class="toast-foot">
                                    <span class="toast-count">{{ t('pages.bds.features.notifyDemoCountdown') }}</span>
                                    <span class="toast-close">{{ t('pages.bds.features.notifyDemoClose') }}</span>
                                </div>
                                <div class="toast-progress"><i></i></div>
                            </div>
                        </div>

                        <ul class="fcard-list">
                            <li><PIcon name="check" /><span>{{ t('pages.bds.features.notifyBullet1') }}</span></li>
                            <li><PIcon name="check" /><span>{{ t('pages.bds.features.notifyBullet2') }}</span></li>
                            <li><PIcon name="check" /><span>{{ t('pages.bds.features.notifyBullet3') }}</span></li>
                        </ul>
                    </article>

                    <!-- 卡片 C：天气 -->
                    <article class="fcard fcard--weather">
                        <div class="fcard-head">
                            <span class="fcard-icon"><PIcon name="cloud" /></span>
                            <span class="fcard-tag">{{ t('pages.bds.features.weatherTag') }}</span>
                        </div>
                        <h3 class="fcard-title">{{ t('pages.bds.features.weatherTitle') }}</h3>
                        <p class="fcard-desc">{{ t('pages.bds.features.weatherDesc') }}</p>

                        <div class="wx" aria-hidden="true">
                            <div class="wx-main">
                                <span class="wx-emoji">🌤️</span>
                                <div class="wx-temp-wrap">
                                    <strong class="wx-temp">{{ t('pages.bds.mock.weatherTemp') }}</strong>
                                    <span class="wx-state">{{ t('pages.bds.mock.weather') }} · {{ t('pages.bds.mock.weatherCity') }}</span>
                                </div>
                            </div>
                            <div class="wx-meta">
                                <span>{{ t('pages.bds.features.weatherFeels') }}</span>
                                <span>{{ t('pages.bds.features.weatherHumidity') }}</span>
                                <span>{{ t('pages.bds.features.weatherWind') }}</span>
                            </div>
                            <div class="wx-alert">
                                <span class="wx-alert-icon"><PIcon name="alert" /></span>
                                <span class="wx-alert-label">{{ t('pages.bds.features.weatherAlert') }}</span>
                                <span class="wx-alert-value">{{ t('pages.bds.features.weatherAlertValue') }}</span>
                            </div>
                        </div>
                    </article>

                    <!-- 卡片 D：离线缓存 -->
                    <article class="fcard fcard--offline">
                        <div class="fcard-head">
                            <span class="fcard-icon"><PIcon name="database" /></span>
                            <span class="fcard-tag">{{ t('pages.bds.features.offlineTag') }}</span>
                        </div>
                        <h3 class="fcard-title">{{ t('pages.bds.features.offlineTitle') }}</h3>
                        <p class="fcard-desc">{{ t('pages.bds.features.offlineDesc') }}</p>

                        <div class="cache" aria-hidden="true">
                            <div class="cache-head">
                                <span class="cache-state"><i></i>{{ t('pages.bds.features.offlineState') }}</span>
                                <span class="cache-wifi"><PIcon name="wifi-off" /></span>
                            </div>
                            <div class="cache-rows">
                                <div class="cache-row"><PIcon name="calendar" /><span>{{ t('pages.bds.features.offlineToday') }}</span><i class="cache-check"><PIcon name="check" /></i></div>
                                <div class="cache-row"><PIcon name="clipboard" /><span>{{ t('pages.bds.features.offlineExams') }}</span><i class="cache-check"><PIcon name="check" /></i></div>
                                <div class="cache-row"><PIcon name="cloud" /><span>{{ t('pages.bds.features.offlineWeather') }}</span><i class="cache-check"><PIcon name="check" /></i></div>
                                <div class="cache-row"><PIcon name="sliders" /><span>{{ t('pages.bds.features.offlineConfig') }}</span><i class="cache-check"><PIcon name="check" /></i></div>
                            </div>
                            <div class="cache-foot">
                                <span><PIcon name="refresh" />{{ t('pages.bds.features.offlineFallback') }}</span>
                                <em>{{ t('pages.bds.features.offlineNote') }}</em>
                            </div>
                        </div>
                    </article>

                    <!-- 卡片 E：系统集成与快捷操作 -->
                    <article class="fcard fcard--system">
                        <div class="fcard-head">
                            <span class="fcard-icon"><PIcon name="monitor" /></span>
                            <span class="fcard-tag">{{ t('pages.bds.features.systemTag') }}</span>
                        </div>
                        <h3 class="fcard-title">{{ t('pages.bds.features.systemTitle') }}</h3>
                        <p class="fcard-desc">{{ t('pages.bds.features.systemDesc') }}</p>

                        <div class="sys" aria-hidden="true">
                            <div class="sys-grid">
                                <div class="sys-item">
                                    <span class="sys-icon"><PIcon name="maximize" /></span>
                                    <div><strong>{{ t('pages.bds.features.systemFullscreen') }}</strong><em>{{ t('pages.bds.features.systemFullscreenSub') }}</em></div>
                                </div>
                                <div class="sys-item">
                                    <span class="sys-icon"><PIcon name="monitor" /></span>
                                    <div><strong>{{ t('pages.bds.features.systemMonitor') }}</strong><em>{{ t('pages.bds.features.systemMonitorSub') }}</em></div>
                                </div>
                                <div class="sys-item">
                                    <span class="sys-icon"><PIcon name="power" /></span>
                                    <div><strong>{{ t('pages.bds.features.systemAutostart') }}</strong><em>{{ t('pages.bds.features.systemAutostartSub') }}</em></div>
                                </div>
                                <div class="sys-item">
                                    <span class="sys-icon"><PIcon name="tray" /></span>
                                    <div><strong>{{ t('pages.bds.features.systemTray') }}</strong><em>{{ t('pages.bds.features.systemTraySub') }}</em></div>
                                </div>
                            </div>
                            <div class="sys-keys">
                                <span class="sys-keys-label">{{ t('pages.bds.features.systemShortcuts') }}</span>
                                <span class="sys-key"><kbd>Esc</kbd>{{ t('pages.bds.features.systemShortcutEsc') }}</span>
                                <span class="sys-key"><kbd>↑</kbd>{{ t('pages.bds.features.systemShortcutPull') }}</span>
                            </div>
                        </div>
                    </article>

                    <!-- 卡片 F：数据与安全（宽卡） -->
                    <article class="fcard fcard--security">
                        <div class="sec-intro">
                            <div class="fcard-head">
                                <span class="fcard-icon fcard-icon--accent"><PIcon name="shield" /></span>
                                <span class="fcard-tag fcard-tag--accent">{{ t('pages.bds.features.securityTag') }}</span>
                            </div>
                            <h3 class="fcard-title">{{ t('pages.bds.features.securityTitle') }}</h3>
                            <p class="fcard-desc">{{ t('pages.bds.features.securityDesc') }}</p>
                        </div>
                        <div class="sec-grid">
                            <div v-for="item in securityItems" :key="item.title" class="sec-item">
                                <span class="sec-icon"><PIcon :name="item.icon" /></span>
                                <strong>{{ item.title }}</strong>
                                <p>{{ item.desc }}</p>
                            </div>
                        </div>
                    </article>
                </div>
            </div>
        </section>

        <!-- ============ 使用场景 ============ -->
        <section id="scenes" class="section section--scenes">
            <div class="container">
                <header class="section-head section-head--center">
                    <span class="eyebrow"><i></i>{{ t('pages.bds.scenes.eyebrow') }}</span>
                    <h2 class="section-title">{{ t('pages.bds.scenes.title') }}</h2>
                    <p class="section-desc">{{ t('pages.bds.scenes.desc') }}</p>
                </header>

                <div class="scene-grid">
                    <!-- 场景一：教室黑板 / 一体机 -->
                    <article class="scene-card">
                        <div class="scene-art scene-art--classroom" aria-hidden="true">
                            <div class="chalk-wall">
                                <span class="chalk-formula">a² + b² = c²</span>
                                <span class="chalk-dust chalk-dust--1"></span>
                                <span class="chalk-dust chalk-dust--2"></span>
                            </div>
                            <div class="class-board">
                                <div class="cb-main">
                                    <div class="cb-state"><i></i>{{ t('pages.bds.scenes.classroomState') }}</div>
                                    <div class="cb-clock">{{ t('pages.bds.scenes.classroomClock') }}</div>
                                    <div class="cb-subject">{{ t('pages.bds.scenes.classroomSubject') }}</div>
                                    <div class="cb-next">{{ t('pages.bds.scenes.classroomNext') }}</div>
                                </div>
                                <div class="cb-list">
                                    <div class="cb-list-head">{{ t('pages.bds.scenes.classroomBoardTitle') }}</div>
                                    <div class="cb-item is-now"><span>10:20</span><strong>{{ t('pages.bds.scenes.classroomBoardItem1') }}</strong><i></i></div>
                                    <div class="cb-item"><span>11:15</span><strong>{{ t('pages.bds.scenes.classroomBoardItem2') }}</strong></div>
                                    <div class="cb-item"><span>14:00</span><strong>{{ t('pages.bds.scenes.classroomBoardItem3') }}</strong></div>
                                </div>
                            </div>
                            <div class="scene-art-chalk"></div>
                        </div>

                        <div class="scene-body">
                            <span class="scene-tag">{{ t('pages.bds.scenes.classroomTag') }}</span>
                            <h3 class="scene-title">{{ t('pages.bds.scenes.classroomTitle') }}</h3>
                            <p class="scene-desc">{{ t('pages.bds.scenes.classroomDesc') }}</p>
                            <ul class="scene-points">
                                <li v-for="point in classroomPoints" :key="point"><PIcon name="check" /><span>{{ point }}</span></li>
                            </ul>
                        </div>
                    </article>

                    <!-- 场景二：年级 / 学校统一集控 -->
                    <article class="scene-card">
                        <div class="scene-art scene-art--central" aria-hidden="true">
                            <div class="hub-wrap">
                                <div class="hub">
                                    <img src="/boards-logo.png" alt="" width="30" height="30" loading="lazy" />
                                    <div class="hub-text">
                                        <strong>{{ t('pages.bds.scenes.centralHubTitle') }}</strong>
                                        <em>{{ t('pages.bds.scenes.centralHubSub') }}</em>
                                    </div>
                                    <span class="hub-live"><i></i></span>
                                </div>
                                <div class="hub-chips">
                                    <span v-for="chip in centralHubChips" :key="chip">{{ chip }}</span>
                                </div>
                            </div>
                            <div class="hub-bus"><i></i></div>
                            <div class="hub-branch">
                                <div v-for="name in centralScreens" :key="name" class="mini-screen">
                                    <div class="mini-head"><span>{{ name }}</span><i></i></div>
                                    <div class="mini-body">
                                        <span class="mini-clock">{{ t('pages.bds.scenes.classroomClock') }}</span>
                                        <strong>{{ t('pages.bds.scenes.classroomSubject') }}</strong>
                                    </div>
                                    <div class="mini-foot"><PIcon name="check" />{{ t('pages.bds.scenes.centralScreenState') }}</div>
                                </div>
                            </div>
                        </div>

                        <div class="scene-body">
                            <span class="scene-tag">{{ t('pages.bds.scenes.centralTag') }}</span>
                            <h3 class="scene-title">{{ t('pages.bds.scenes.centralTitle') }}</h3>
                            <p class="scene-desc">{{ t('pages.bds.scenes.centralDesc') }}</p>
                            <ul class="scene-points">
                                <li v-for="point in centralPoints" :key="point"><PIcon name="check" /><span>{{ point }}</span></li>
                            </ul>
                        </div>
                    </article>
                </div>

                <p class="scenes-note">
                    <PIcon name="sparkles" />
                    <span>{{ t('pages.bds.scenes.note') }}</span>
                    <a href="#features">{{ t('pages.bds.scenes.noteLink') }}<PIcon name="arrow-right" /></a>
                </p>
            </div>
        </section>

        <!-- ============ 获取桌面端 ============ -->
        <section id="download" class="section section--download">
            <div class="container">
                <div class="dl-panel">
                    <div class="dl-decor" aria-hidden="true"></div>

                    <div class="dl-grid">
                        <div class="dl-copy">
                            <div class="dl-topline">
                                <span class="eyebrow eyebrow--light"><i></i>{{ t('pages.bds.download.eyebrow') }}</span>
                                <span class="dl-badge"><i class="pulse-dot pulse-dot--warm" aria-hidden="true"></i>{{ t('pages.bds.download.badge') }}</span>
                            </div>
                            <h2 class="section-title dl-title">{{ t('pages.bds.download.title') }}</h2>
                            <p class="dl-desc">{{ t('pages.bds.download.desc') }}</p>

                            <div class="dl-actions">
                                <a :href="BOARD_DOWNLOAD_URL" target="_blank" rel="noopener noreferrer" class="pbtn pbtn--primary pbtn--lg">
                                    <PIcon name="download" />
                                    {{ t('pages.bds.download.ctaDownload') }}
                                </a>
                                <a :href="GITHUB_URL" target="_blank" rel="noopener noreferrer" class="pbtn pbtn--outline-light pbtn--lg">
                                    <PIcon name="github" fill />
                                    {{ t('pages.bds.download.ctaGithub') }}
                                    <PIcon name="arrow-up-right" />
                                </a>
                                <NuxtLink to="/" class="pbtn pbtn--outline-light pbtn--lg">
                                    {{ t('pages.bds.download.ctaConsole') }}
                                    <PIcon name="arrow-right" />
                                </NuxtLink>
                            </div>

                            <div class="dl-avail">
                                <div class="dl-avail-row">
                                    <span class="dl-avail-label">{{ t('pages.bds.download.statusInstaller') }}</span>
                                    <a :href="BOARD_RELEASE_URL" target="_blank" rel="noopener noreferrer" class="dl-avail-value dl-avail-value--ready"><PIcon name="check" />{{ t('pages.bds.download.statusInstallerValue') }}</a>
                                </div>
                                <div class="dl-avail-row">
                                    <span class="dl-avail-label">{{ t('pages.bds.download.statusPreview') }}</span>
                                    <span class="dl-avail-value"><PIcon name="check" />{{ t('pages.bds.download.statusPreviewValue') }}</span>
                                </div>
                            </div>
                            <p class="dl-fine">{{ t('pages.bds.download.statusNote') }}</p>
                        </div>

                        <div class="dl-steps">
                            <div class="dl-steps-head">
                                <h3>{{ t('pages.bds.download.stepTitle') }}</h3>
                                <span>{{ t('pages.bds.download.stepHint') }}</span>
                            </div>

                            <ol class="dl-steplist">
                                <li v-for="step in buildSteps" :key="step.id" class="dl-step">
                                    <div class="dl-step-head">
                                        <span class="dl-step-no">{{ step.no }}</span>
                                        <span class="dl-step-title">{{ step.title }}</span>
                                        <button
                                            type="button"
                                            class="dl-copybtn"
                                            :class="{ 'is-done': copiedId === step.id, 'is-failed': copyFailedId === step.id }"
                                            :aria-label="t('pages.bds.download.copyAria') + ' ' + step.title"
                                            @click="copyStep(step)"
                                        >
                                            <PIcon :name="copiedId === step.id ? 'check' : 'copy'" />
                                            <span>{{ copiedId === step.id ? t('pages.bds.download.copied') : copyFailedId === step.id ? t('pages.bds.download.copyFailed') : t('pages.bds.download.copy') }}</span>
                                        </button>
                                    </div>
                                    <pre class="dl-code"><code><span v-for="(line, j) in step.lines" :key="j" class="dl-code-line"><i aria-hidden="true">$</i><template v-for="(seg, k) in codeSegments(line)" :key="k"><wbr v-if="k > 0" />{{ seg }}</template></span></code></pre>
                                </li>
                            </ol>

                            <p class="dl-note"><strong>{{ t('pages.bds.download.notePre') }}</strong>{{ t('pages.bds.download.note') }}</p>
                            <p class="dl-more">
                                {{ t('pages.bds.download.more') }}
                                <a :href="README_URL" target="_blank" rel="noopener noreferrer">{{ t('pages.bds.download.readme') }}<PIcon name="arrow-up-right" /></a>
                            </p>
                        </div>
                    </div>

                    <div class="dl-req">
                        <h3>{{ t('pages.bds.download.reqTitle') }}</h3>
                        <dl class="dl-reqgrid">
                            <div><dt>{{ t('pages.bds.download.reqSystem') }}</dt><dd>{{ t('pages.bds.download.reqSystemValue') }}</dd></div>
                            <div><dt>{{ t('pages.bds.download.reqRuntime') }}</dt><dd>{{ t('pages.bds.download.reqRuntimeValue') }}</dd></div>
                            <div><dt>{{ t('pages.bds.download.reqSize') }}</dt><dd>{{ t('pages.bds.download.reqSizeValue') }}</dd></div>
                            <div><dt>{{ t('pages.bds.download.reqLicense') }}</dt><dd>{{ t('pages.bds.download.reqLicenseValue') }}</dd></div>
                            <div><dt>{{ t('pages.bds.download.reqBuild') }}</dt><dd>{{ t('pages.bds.download.reqBuildValue') }}</dd></div>
                        </dl>
                    </div>
                </div>
            </div>
        </section>

        <!-- ============ FAQ ============ -->
        <section id="faq" class="section section--faq">
            <div class="container faq-layout">
                <div class="faq-intro">
                    <span class="eyebrow"><i></i>{{ t('pages.bds.faq.eyebrow') }}</span>
                    <h2 class="section-title">{{ t('pages.bds.faq.title') }}</h2>
                    <p class="section-desc">{{ t('pages.bds.faq.desc') }}</p>

                    <div class="faq-card">
                        <span class="faq-card-icon"><PIcon name="github" fill /></span>
                        <strong>{{ t('pages.bds.faq.moreTitle') }}</strong>
                        <p>{{ t('pages.bds.faq.moreDesc') }}</p>
                        <div class="faq-card-links">
                            <a :href="ISSUES_URL" target="_blank" rel="noopener noreferrer" class="faq-card-link">
                                {{ t('pages.bds.faq.moreGithub') }}<PIcon name="arrow-up-right" />
                            </a>
                            <NuxtLink to="/" class="faq-card-link">
                                {{ t('pages.bds.faq.moreConsole') }}<PIcon name="arrow-right" />
                            </NuxtLink>
                        </div>
                    </div>
                </div>

                <div class="faq-list">
                    <details v-for="(item, i) in faqItems" :key="i" class="faq-item" :open="i === 0" name="bds-faq">
                        <summary class="faq-q">
                            <span class="faq-no">{{ String(i + 1).padStart(2, '0') }}</span>
                            <span class="faq-q-text">{{ item.q }}</span>
                            <span class="faq-chevron"><PIcon name="chevron-down" /></span>
                        </summary>
                        <div class="faq-a"><p>{{ item.a }}</p></div>
                    </details>
                </div>
            </div>
        </section>

        <!-- ============ 结尾 CTA ============ -->
        <section class="final">
            <div class="container">
                <div class="final-panel">
                    <div class="final-glow" aria-hidden="true"></div>
                    <div class="final-rings" aria-hidden="true"><i></i><i></i><i></i></div>
                    <div class="final-kicker">
                        <img src="/boards-logo.png" alt="" width="40" height="40" loading="lazy" />
                        <span>{{ t('pages.bds.final.kicker') }}</span>
                    </div>
                    <h2 class="final-title">{{ t('pages.bds.final.title') }}</h2>
                    <p class="final-desc">{{ t('pages.bds.final.desc') }}</p>
                    <div class="final-actions">
                        <NuxtLink to="/" class="pbtn pbtn--primary pbtn--lg">
                            {{ t('pages.bds.final.primary') }}
                            <PIcon name="arrow-right" />
                        </NuxtLink>
                        <a href="#download" class="pbtn pbtn--ghost pbtn--lg">
                            {{ t('pages.bds.final.secondary') }}
                            <PIcon name="arrow-down" />
                        </a>
                    </div>
                </div>
            </div>
        </section>

        <!-- （2026-12-19 18:58）页面图标 sprite：与布局里的 bds-i-* 分开，避免 id 冲突。 -->
        <svg class="page-sprite" aria-hidden="true" focusable="false" width="0" height="0">
            <symbol id="bpi-arrow-right" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></symbol>
            <symbol id="bpi-arrow-down" viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6" /></symbol>
            <symbol id="bpi-arrow-up-right" viewBox="0 0 24 24"><path d="M7 17 17 7M8 7h9v9" /></symbol>
            <symbol id="bpi-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5" /></symbol>
            <symbol id="bpi-chevron-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></symbol>
            <symbol id="bpi-sparkles" viewBox="0 0 24 24"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.29 1.29L3 12l5.8 1.9a2 2 0 0 1 1.29 1.29L12 21l1.9-5.8a2 2 0 0 1 1.29-1.29L21 12l-5.8-1.9a2 2 0 0 1-1.29-1.29Z" /></symbol>
            <symbol id="bpi-layers" viewBox="0 0 24 24"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" /><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" /><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" /></symbol>
            <symbol id="bpi-bell" viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></symbol>
            <symbol id="bpi-scan" viewBox="0 0 24 24"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" /><path d="M7 12h10" /></symbol>
            <symbol id="bpi-cloud" viewBox="0 0 24 24"><path d="M12 2v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="M20 12h2" /><path d="m19.07 4.93-1.41 1.41" /><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" /><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" /></symbol>
            <symbol id="bpi-database" viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="9" ry="3" /><path d="M3 5v14a9 3 0 0 0 18 0V5" /><path d="M3 12a9 3 0 0 0 18 0" /></symbol>
            <symbol id="bpi-monitor" viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /></symbol>
            <symbol id="bpi-shield" viewBox="0 0 24 24"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></symbol>
            <symbol id="bpi-shield-check" viewBox="0 0 24 24"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></symbol>
            <symbol id="bpi-wifi" viewBox="0 0 24 24"><path d="M12 20h.01M2 8.82a15 15 0 0 1 20 0M5 12.86a10 10 0 0 1 14 0M8.5 16.43a5 5 0 0 1 7 0" /></symbol>
            <symbol id="bpi-wifi-off" viewBox="0 0 24 24"><path d="M12 20h.01M2 8.82a15 15 0 0 1 4.17-2.65M10.66 5c4.01-.36 8.14.9 11.34 3.76M16 11.25a10 10 0 0 1 2.5 2.1M5 13a10 10 0 0 1 5.5-2.76M8.5 16.5a5 5 0 0 1 7 0M2 2l20 20" /></symbol>
            <symbol id="bpi-calendar" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M8 2v4M16 2v4M3 10h18" /></symbol>
            <symbol id="bpi-clipboard" viewBox="0 0 24 24"><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="M9 12h6M9 16h4" /></symbol>
            <symbol id="bpi-sliders" viewBox="0 0 24 24"><path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4" /></symbol>
            <symbol id="bpi-gear" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></symbol>
            <symbol id="bpi-pin" viewBox="0 0 24 24"><path d="M12 17v5" /><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" /></symbol>
            <symbol id="bpi-alert" viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><path d="M12 9v4M12 17h.01" /></symbol>
            <symbol id="bpi-refresh" viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></symbol>
            <symbol id="bpi-maximize" viewBox="0 0 24 24"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" /></symbol>
            <symbol id="bpi-power" viewBox="0 0 24 24"><path d="M18.36 6.64a9 9 0 1 1-12.73 0" /><path d="M12 2v10" /></symbol>
            <symbol id="bpi-tray" viewBox="0 0 24 24"><path d="M3 8h18v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /><path d="M3 8l2-4h14l2 4" /><path d="M9 13h6" /></symbol>
            <symbol id="bpi-key" viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="5.5" /><path d="m21 2-9.6 9.6" /><path d="m15.5 7.5 3 3L22 7l-3-3" /></symbol>
            <symbol id="bpi-lock" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></symbol>
            <symbol id="bpi-download" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /><path d="M12 15V3" /></symbol>
            <symbol id="bpi-copy" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></symbol>
            <symbol id="bpi-github" viewBox="0 0 24 24"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.43-2.69 5.41-5.25 5.69.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.67.8.56A10.52 10.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" /></symbol>
        </svg>
    </div>
</template>

<style scoped>
/* （2026-12-19 18:58）落地页样式：沿用布局里的暖纸 / 深墨 / 橙色变量；插画全部由 CSS + 内联 SVG 自制，不依赖外部图片。 */
.bds-page {
    position: relative;
    color: var(--bds-ink);
    font-family: var(--bds-font-ui);
    overflow-x: clip;
}

.bds-page :where(h1, h2, h3, h4, p, ul, ol, dl, dd, figure) {
    margin: 0;
}

.bds-page :where(ul, ol) {
    padding: 0;
    list-style: none;
}

.page-sprite {
    position: absolute;
    width: 0;
    height: 0;
    overflow: hidden;
}

.picon {
    width: 17px;
    height: 17px;
    flex: none;
    display: block;
}

.container {
    width: 100%;
    max-width: 1240px;
    margin: 0 auto;
    padding: 0 28px;
}

.eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-family: var(--bds-font-num);
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--bds-accent);
}

.eyebrow i {
    width: 22px;
    height: 2px;
    border-radius: 2px;
    background: currentColor;
    opacity: 0.85;
}

.section {
    position: relative;
    padding: 92px 0;
}

.section--features {
    padding-top: 84px;
}

.section-head {
    max-width: 700px;
    margin-bottom: 42px;
}

.section-head--center {
    margin-left: auto;
    margin-right: auto;
    text-align: center;
}

.section-head--center .eyebrow {
    justify-content: center;
}

.section-head--center .section-desc {
    margin-left: auto;
    margin-right: auto;
}

.section-title {
    margin-top: 14px;
    font-family: var(--bds-font-ui);
    font-size: clamp(29px, 3.4vw, 43px);
    font-weight: 700;
    line-height: 1.26;
    letter-spacing: -0.02em;
    color: var(--bds-ink);
    white-space: pre-line;
    text-wrap: balance;
}

.section-desc {
    max-width: 600px;
    margin-top: 14px;
    font-size: 15px;
    line-height: 1.85;
    color: var(--bds-ink-2);
}

/* ============ 按钮与通用小件 ============ */
.pbtn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    height: 44px;
    padding: 0 20px;
    border: 1px solid transparent;
    border-radius: 999px;
    font-family: var(--bds-font-ui);
    font-size: 14px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.01em;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    transition: transform 0.22s ease, background-color 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease,
        color 0.22s ease;
}

.pbtn--lg {
    height: 52px;
    padding: 0 26px;
    font-size: 14.5px;
}

.pbtn--primary {
    background: var(--bds-accent);
    color: var(--bds-accent-contrast);
    box-shadow: 0 14px 28px -14px rgba(232, 89, 12, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.2);
}

.pbtn--primary:hover {
    background: var(--bds-accent-strong);
    transform: translateY(-2px);
    box-shadow: 0 20px 34px -16px rgba(232, 89, 12, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.2);
}

.pbtn--primary:active {
    transform: translateY(0);
}

.pbtn--ghost {
    background: color-mix(in srgb, var(--bds-bg-elev) 74%, transparent);
    border-color: var(--bds-line-strong);
    color: var(--bds-ink);
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
}

.pbtn--ghost:hover {
    background: var(--bds-bg-elev);
    border-color: color-mix(in srgb, var(--bds-accent) 42%, var(--bds-line-strong));
    transform: translateY(-2px);
}

.pbtn--outline-light {
    background: rgba(255, 255, 255, 0.04);
    border-color: rgba(255, 255, 255, 0.18);
    color: #f7f4ec;
}

.pbtn--outline-light:hover {
    background: rgba(255, 255, 255, 0.09);
    border-color: rgba(255, 255, 255, 0.34);
    transform: translateY(-2px);
}

.pbtn .picon {
    width: 16px;
    height: 16px;
}

.pbtn--lg .picon {
    width: 17px;
    height: 17px;
}

.pbtn:focus-visible {
    outline: 2px solid var(--bds-accent);
    outline-offset: 3px;
}

.pulse-dot {
    position: relative;
    display: inline-block;
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--bds-accent);
    color: var(--bds-accent);
}

.pulse-dot::after {
    content: '';
    position: absolute;
    inset: -4px;
    border-radius: 50%;
    border: 1px solid currentColor;
    opacity: 0;
    animation: bds-ping 2.4s cubic-bezier(0, 0, 0.2, 1) infinite;
}

.pulse-dot--warm {
    background: #ffb27d;
    color: #ffb27d;
}

@keyframes bds-ping {
    0% {
        transform: scale(0.6);
        opacity: 0.7;
    }
    70%,
    100% {
        transform: scale(1.7);
        opacity: 0;
    }
}

/* ============ Hero ============ */
.hero {
    position: relative;
    padding: 64px 0 50px;
    overflow: hidden;
}

.hero-decor {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
}

.hero-glow {
    position: absolute;
    border-radius: 50%;
    filter: blur(8px);
}

.hero-glow--orange {
    right: -180px;
    top: -250px;
    width: 820px;
    height: 820px;
    background: radial-gradient(circle, color-mix(in srgb, var(--bds-accent) 20%, transparent) 0%, transparent 64%);
}

.hero-glow--amber {
    left: -260px;
    top: 90px;
    width: 600px;
    height: 600px;
    background: radial-gradient(circle, rgba(246, 196, 83, 0.3) 0%, transparent 66%);
}

.hero-grid {
    position: absolute;
    inset: 0;
    background-image: linear-gradient(color-mix(in srgb, var(--bds-ink) 6%, transparent) 1px, transparent 1px),
        linear-gradient(90deg, color-mix(in srgb, var(--bds-ink) 6%, transparent) 1px, transparent 1px);
    background-size: 58px 58px;
    -webkit-mask-image: radial-gradient(ellipse 82% 66% at 46% 22%, #000 8%, transparent 72%);
    mask-image: radial-gradient(ellipse 82% 66% at 46% 22%, #000 8%, transparent 72%);
}

.hero-inner {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: minmax(0, 0.86fr) minmax(0, 1.14fr);
    align-items: center;
    gap: 44px;
}

.hero-copy {
    min-width: 0;
}

.hero-kicker {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    padding: 6px 8px 6px 7px;
    border: 1px solid var(--bds-line);
    border-radius: 999px;
    background: color-mix(in srgb, var(--bds-bg-elev) 66%, transparent);
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
    box-shadow: 0 2px 8px rgba(27, 26, 23, 0.04);
    font-size: 12px;
    font-weight: 500;
    line-height: 1.2;
    letter-spacing: 0.01em;
    color: var(--bds-ink-2);
}

.hero-kicker img {
    width: 24px;
    height: 24px;
    border-radius: 7px;
    flex: none;
}

.hero-kicker-tag {
    flex: none;
    margin-left: 2px;
    padding: 4px 8px;
    border-radius: 999px;
    background: var(--bds-accent-soft);
    color: var(--bds-accent);
    font-style: normal;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    white-space: nowrap;
}

.hero-title {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 20px;
}

.hero-title-cn {
    font-family: var(--bds-font-ui);
    font-size: clamp(44px, 5.1vw, 66px);
    font-weight: 700;
    line-height: 1.08;
    letter-spacing: -0.035em;
    color: var(--bds-ink);
}

.hero-title-en {
    font-family: var(--bds-font-num);
    font-size: clamp(11px, 1.05vw, 13.5px);
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: 0.34em;
    text-transform: uppercase;
    color: var(--bds-accent);
}

/* 英文标题的字符更多，单独收一点字号，避免 17 个字母挤成三行。 */
.hero-title.is-en .hero-title-cn {
    font-size: clamp(38px, 4.1vw, 54px);
    line-height: 1.06;
    letter-spacing: -0.03em;
    text-wrap: balance;
}

/* （2026-12-25 19:10）AIWB 式打字机标题：两行大字 —— 第一行固定，第二行整行渐变循环打字 + 脉冲光标。 */
.hero-slogan {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    margin-top: 20px;
    font-size: clamp(30px, 3.5vw, 46px);
    font-weight: 800;
    line-height: 1.2;
    letter-spacing: -0.02em;
    color: var(--bds-ink);
}

/* 英文短句比中文长，收一点字号，保证 7 句都能单行放下不溢出。 */
.hero-slogan.is-en {
    font-size: clamp(24px, 2.35vw, 32px);
    letter-spacing: -0.015em;
}

.hero-slogan-prefix {
    white-space: nowrap;
}

/* 渐变大字（同 AIWB 的 bg-clip-text gradient），色阶换成本站的暖橙 → 明黄 */
.hero-slogan-mark {
    padding: 0;
    background: linear-gradient(92deg, var(--bds-accent) 0%, var(--bds-yellow) 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    -webkit-text-fill-color: transparent;
}

.hero-slogan-typed {
    display: inline-flex;
    align-items: center;
    min-height: 1.2em;
    white-space: nowrap;
}

.hero-slogan-static {
    white-space: normal;
}

/* 光标：粗竖条 + 呼吸式淡入淡出（同 AIWB 的 animate-pulse） */
.hero-caret {
    display: inline-block;
    flex: none;
    width: 6px;
    height: 1.02em;
    margin-left: 10px;
    margin-top: 0.06em;
    border-radius: 2px;
    background: var(--bds-accent, #ff7a2f);
    animation: hero-caret-blink 1.8s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}

@keyframes hero-caret-blink {
    0%,
    100% {
        opacity: 1;
    }
    50% {
        opacity: 0.35;
    }
}

.hero-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
}

.hero-desc {
    max-width: 468px;
    margin-top: 18px;
    font-size: 15.5px;
    line-height: 1.9;
    color: var(--bds-ink-2);
}

.hero-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px 12px;
    margin-top: 28px;
}

.hero-link {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    margin-left: 4px;
    padding: 8px 4px;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.2;
    color: var(--bds-ink-2);
    text-decoration: none;
    border-radius: 6px;
    transition: color 0.2s ease;
}

.hero-link .picon {
    width: 13px;
    height: 13px;
    transition: transform 0.2s ease;
}

.hero-link:hover {
    color: var(--bds-accent);
}

.hero-link:hover .picon {
    transform: translateX(2px);
}

.hero-link:focus-visible {
    outline: 2px solid var(--bds-accent);
    outline-offset: 2px;
}

.hero-proof {
    display: flex;
    flex-wrap: wrap;
    gap: 7px 18px;
    margin-top: 24px;
    font-size: 12.5px;
    line-height: 1.4;
    color: var(--bds-ink-2);
}

.hero-proof li {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
}

.hero-proof .picon {
    width: 14px;
    height: 14px;
    color: var(--bds-green);
    stroke-width: 2.5;
}

.hero-status {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    margin-top: 20px;
    padding: 7px 12px;
    border: 1px solid color-mix(in srgb, var(--bds-accent) 22%, transparent);
    border-radius: 999px;
    background: var(--bds-accent-soft);
    font-size: 12px;
    font-weight: 500;
    line-height: 1.4;
    color: color-mix(in srgb, var(--bds-accent) 72%, var(--bds-ink));
    text-decoration: none;
    transition: border-color 0.2s ease, background-color 0.2s ease;
}

.hero-status:hover {
    border-color: color-mix(in srgb, var(--bds-accent) 45%, transparent);
    background: color-mix(in srgb, var(--bds-accent) 16%, transparent);
}

.hero-status:focus-visible {
    outline: 2px solid var(--bds-accent);
    outline-offset: 2px;
}

.hero-status-link {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-weight: 700;
    color: var(--bds-accent);
    white-space: nowrap;
}

.hero-status-link .picon {
    width: 12px;
    height: 12px;
}

.hero-anim {
    animation: bds-rise 0.75s cubic-bezier(0.22, 0.8, 0.28, 1) both;
    animation-delay: var(--d, 0ms);
}

@keyframes bds-rise {
    from {
        opacity: 0;
        transform: translateY(18px);
    }
    to {
        opacity: 1;
        transform: none;
    }
}

/* ---- Hero 右侧：看板窗口 ---- */
.hero-visual {
    position: relative;
    min-width: 0;
    /* （2026-12-25 19:50）给内层 .hero-float 的 3D 倾斜提供透视（本元素自己还带 hero-anim 入场动画，所以不在它身上做浮动 transform） */
    perspective: 1400px;
}

/* （2026-12-25 19:50）随鼠标浮动：--hpx / --hpy 是 [-1,1] 的归一化指针位置（JS 缓动写入），
   横向平移 16px + 绕 Y 轴 7°，纵向平移 12px + 绕 X 轴 -5.5°。 */
.hero-float {
    position: relative;
    transform-style: preserve-3d;
    transform: translate3d(calc(var(--hpx, 0) * 16px), calc(var(--hpy, 0) * 12px), 0) rotateY(calc(var(--hpx, 0) * 7deg))
        rotateX(calc(var(--hpy, 0) * -5.5deg));
    will-change: transform;
}

.hero-visual-halo {
    position: absolute;
    inset: 6% -5% -8% 4%;
    z-index: 0;
    border-radius: 50%;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--bds-accent) 28%, transparent), transparent 76%);
    filter: blur(26px);
    pointer-events: none;
}

.float-chip {
    position: absolute;
    z-index: 3;
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 9px 13px 9px 10px;
    border: 1px solid var(--bds-line);
    border-radius: 17px;
    background: color-mix(in srgb, var(--bds-bg-elev) 90%, transparent);
    -webkit-backdrop-filter: blur(16px) saturate(1.3);
    backdrop-filter: blur(16px) saturate(1.3);
    box-shadow: 0 16px 34px -16px rgba(27, 26, 23, 0.34), 0 2px 8px rgba(27, 26, 23, 0.05);
    animation: bds-float 6s ease-in-out infinite;
}

.float-chip--sync {
    top: -18px;
    right: -12px;
}

.float-chip--notify {
    left: -24px;
    bottom: 34px;
    animation-delay: -3s;
}

@keyframes bds-float {
    0%,
    100% {
        transform: translateY(0);
    }
    50% {
        transform: translateY(-5px);
    }
}

.float-chip-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 30px;
    height: 30px;
    border-radius: 10px;
}

.float-chip-icon .picon {
    width: 15px;
    height: 15px;
}

.float-chip-icon--green {
    background: var(--bds-green-soft);
    color: var(--bds-green);
}

.float-chip-icon--orange {
    background: var(--bds-accent-soft);
    color: var(--bds-accent);
}

.float-chip-text {
    display: flex;
    flex-direction: column;
    line-height: 1.2;
}

.float-chip-text strong {
    font-size: 12px;
    font-weight: 700;
    color: var(--bds-ink);
    white-space: nowrap;
}

.float-chip-text em {
    margin-top: 2px;
    font-style: normal;
    font-size: 10.5px;
    color: var(--bds-ink-3);
    white-space: nowrap;
}

.hero-caption {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    margin-top: 16px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--bds-ink-3);
    text-align: center;
}

.hero-caption-dot {
    flex: none;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--bds-accent);
    opacity: 0.8;
}

/* ---- 看板窗口外壳与 mock 变量 ---- */
.board-window {
    --mk-bg: #f8f4ec;
    --mk-surface: #fffdf9;
    --mk-ink: #1b1a17;
    --mk-ink-2: #6f6a5f;
    --mk-ink-3: #a49c8c;
    --mk-line: rgba(27, 26, 23, 0.085);
    --mk-line-strong: rgba(27, 26, 23, 0.16);
    --mk-card: rgba(255, 255, 255, 0.72);
    --mk-inset: rgba(255, 255, 255, 0.6);
    --mk-accent: #e8590c;
    --mk-accent-soft: rgba(232, 89, 12, 0.11);
    --mk-green: #2a9662;
    --mk-shadow: 0 16px 34px -18px rgba(27, 26, 23, 0.3);
    position: relative;
    z-index: 1;
    overflow: hidden;
    border: 1px solid rgba(27, 26, 23, 0.1);
    border-radius: 24px;
    background: var(--mk-bg);
    box-shadow: var(--bds-shadow), 0 0 0 1px rgba(255, 255, 255, 0.32) inset;
    container-type: inline-size;
    container-name: boardwin;
}

:global(.bds-layout[data-bds-theme='dark']) .board-window {
    --mk-bg: #1b1d21;
    --mk-surface: #23262b;
    --mk-ink: #f2f0ea;
    --mk-ink-2: #aaa49c;
    --mk-ink-3: #7f7a72;
    --mk-line: rgba(255, 255, 255, 0.09);
    --mk-line-strong: rgba(255, 255, 255, 0.17);
    --mk-card: rgba(38, 41, 46, 0.78);
    --mk-inset: rgba(255, 255, 255, 0.06);
    --mk-accent: #ff8a3d;
    --mk-accent-soft: rgba(255, 138, 61, 0.14);
    --mk-green: #4cc38a;
    --mk-shadow: 0 16px 34px -18px rgba(0, 0, 0, 0.65);
    border-color: rgba(255, 255, 255, 0.1);
    box-shadow: var(--bds-shadow), 0 0 0 1px rgba(255, 255, 255, 0.05) inset;
}

.board-window-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 38px;
    padding: 0 14px;
    border-bottom: 1px solid var(--mk-line);
    background: linear-gradient(180deg, var(--mk-surface), color-mix(in srgb, var(--mk-surface) 78%, var(--mk-bg)));
    font-family: var(--bds-font-ui);
    font-size: 11px;
    line-height: 1;
    color: var(--mk-ink-2);
}

.window-dots {
    display: flex;
    gap: 5px;
    flex: none;
}

.window-dots i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--mk-line-strong);
}

.window-dots i:nth-child(1) {
    background: #eaa45a;
}

.window-dots i:nth-child(2) {
    background: #e6c36c;
}

.window-dots i:nth-child(3) {
    background: #83b892;
}

.window-title {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    min-width: 0;
    white-space: nowrap;
}

.window-title strong {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.01em;
    color: var(--mk-ink);
}

.window-title em {
    font-style: normal;
    font-size: 10px;
    color: var(--mk-ink-3);
}

.window-caption {
    margin-left: 4px;
    padding-left: 10px;
    border-left: 1px solid var(--mk-line);
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 10px;
    letter-spacing: 0.03em;
    color: var(--mk-ink-3);
    white-space: nowrap;
}

/* ---- 看板 mock 主体 ---- */
.mock-screen {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.74fr) minmax(0, 1.06fr);
    grid-template-rows: auto auto 1fr auto;
    grid-template-areas:
        'top top top'
        'wx center island'
        'notice center island'
        'foot foot foot';
    column-gap: 1.1em;
    padding: 1.25em 1.35em 0.9em;
    overflow: hidden;
    background: radial-gradient(90% 75% at 84% 0%, color-mix(in srgb, var(--mk-accent) 9%, transparent), transparent 62%),
        radial-gradient(70% 60% at 8% 100%, rgba(246, 196, 83, 0.1), transparent 70%), var(--mk-bg);
    color: var(--mk-ink);
    font-family: var(--bds-font-ui);
    font-size: 11px;
    font-size: clamp(8.5px, 1.62cqw, 12px);
    line-height: 1.4;
    user-select: none;
    -webkit-user-select: none;
}

.mock-screen .picon {
    width: 1.1em;
    height: 1.1em;
}

.mk-top {
    grid-area: top;
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 1em;
    min-height: 2.7em;
}

.mk-version {
    display: flex;
    flex-direction: column;
    gap: 0.22em;
    flex: none;
    font-size: 0.8em;
    line-height: 1.2;
    color: var(--mk-ink-2);
}

.mk-version-line {
    display: inline-flex;
    align-items: baseline;
    gap: 0.35em;
    white-space: nowrap;
}

.mk-version-line strong {
    font-family: var(--bds-font-num);
    font-size: 1.05em;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: var(--mk-ink);
}

.mk-version-line em {
    font-style: normal;
    color: var(--mk-ink-3);
}

.mk-version-device {
    font-family: var(--bds-font-num);
    font-size: 0.94em;
    letter-spacing: 0.04em;
    color: var(--mk-ink-3);
    white-space: nowrap;
}

.mk-class {
    position: absolute;
    left: 50%;
    top: 0;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3em;
    text-align: center;
    white-space: nowrap;
}

.mk-class strong {
    font-size: 1.02em;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: var(--mk-ink);
}

.mk-class > span {
    display: inline-flex;
    align-items: center;
    gap: 0.4em;
    font-size: 0.76em;
    color: var(--mk-ink-2);
}

.mk-dot {
    display: inline-block;
    flex: none;
    width: 0.48em;
    height: 0.48em;
    border-radius: 50%;
    background: var(--mk-green);
    box-shadow: 0 0 0 0.18em color-mix(in srgb, var(--mk-green) 18%, transparent);
}

.mk-actions {
    display: flex;
    align-items: center;
    gap: 0.3em;
    margin-left: auto;
    flex: none;
}

.mk-action {
    display: inline-flex;
    align-items: center;
    gap: 0.35em;
    padding: 0.45em 0.6em;
    border-radius: 0.7em;
    font-size: 0.82em;
    font-weight: 500;
    line-height: 1.2;
    color: var(--mk-ink-2);
    white-space: nowrap;
}

.mk-action .picon {
    width: 1.15em;
    height: 1.15em;
}

.mk-action--hot {
    color: var(--mk-accent);
    background: color-mix(in srgb, var(--mk-accent) 9%, transparent);
}

.mk-weather {
    grid-area: wx;
    align-self: start;
    display: flex;
    flex-direction: column;
    gap: 0.35em;
    padding-top: 0.95em;
    min-width: 0;
}

.mk-wx-main {
    display: flex;
    align-items: center;
    gap: 0.28em;
}

.mk-wx-emoji {
    font-size: 2.1em;
    line-height: 1;
}

.mk-wx-temp {
    font-family: var(--bds-font-num);
    font-size: 3.2em;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.02em;
    color: var(--mk-ink);
}

.mk-wx-place {
    margin-top: 0.2em;
    font-size: 0.95em;
    font-weight: 600;
    color: var(--mk-ink);
    white-space: nowrap;
}

.mk-wx-line {
    font-size: 0.78em;
    line-height: 1.5;
    color: var(--mk-ink-2);
    white-space: nowrap;
}

.mk-center {
    grid-area: center;
    align-self: start;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-top: 0.15em;
    text-align: center;
    min-width: 0;
}

.mk-clock {
    display: flex;
    align-items: baseline;
    justify-content: center;
    font-family: var(--bds-font-num);
    font-weight: 600;
    line-height: 0.9;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    color: var(--mk-ink);
}

.mk-clock-main {
    font-size: 6.3em;
}

.mk-clock-sec {
    margin-left: 0.12em;
    font-size: 2.5em;
    font-weight: 500;
    letter-spacing: 0;
    color: var(--mk-ink-2);
}

.mk-date {
    margin-top: 0.65em;
    font-size: 1.02em;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--mk-ink-2);
}

.mk-lesson {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25em;
    margin-top: 0.9em;
}

.mk-lesson-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35em;
    padding: 0.28em 0.65em;
    border-radius: 999px;
    background: color-mix(in srgb, var(--mk-accent) 12%, transparent);
    font-size: 0.76em;
    font-weight: 600;
    line-height: 1.3;
    color: var(--mk-accent);
    white-space: nowrap;
}

.mk-lesson-pill i {
    width: 0.42em;
    height: 0.42em;
    border-radius: 50%;
    background: currentColor;
}

.mk-lesson-name {
    font-size: 3em;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: 0.04em;
    color: var(--mk-ink);
}

.mk-lesson-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.45em;
    font-family: var(--bds-font-num);
    font-size: 0.84em;
    color: var(--mk-ink-2);
}

.mk-lesson-meta i {
    font-style: normal;
    opacity: 0.5;
}

.mk-progress {
    width: 68%;
    max-width: 15em;
    height: 0.34em;
    margin-top: 0.35em;
    border-radius: 999px;
    background: var(--mk-line);
    overflow: hidden;
}

.mk-progress i {
    display: block;
    width: 60%;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, var(--mk-accent), #f6a04d);
}

.mk-next {
    display: inline-flex;
    align-items: baseline;
    gap: 0.45em;
    margin-top: 0.65em;
    font-size: 0.84em;
    color: var(--mk-ink-2);
    white-space: nowrap;
}

.mk-next strong {
    font-weight: 600;
    color: var(--mk-ink);
}

.mk-next em {
    font-style: normal;
    font-family: var(--bds-font-num);
    color: var(--mk-accent);
}

.mk-island {
    grid-area: island;
    align-self: start;
    min-width: 0;
    padding: 0.8em 0.7em 0.68em;
    border: 1px solid var(--mk-line);
    border-radius: 1.35em;
    background: var(--mk-card);
    -webkit-backdrop-filter: blur(12px);
    backdrop-filter: blur(12px);
    box-shadow: 0 1.1em 2em -1.1em rgba(27, 26, 23, 0.3), inset 0 1px 0 var(--mk-inset);
}

.mk-island-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4em;
    padding: 0 0.25em 0.45em;
}

.mk-island-title {
    display: inline-flex;
    align-items: center;
    gap: 0.35em;
    font-size: 0.95em;
    font-weight: 700;
    line-height: 1.3;
    color: var(--mk-ink);
    white-space: nowrap;
}

.mk-island-title .picon {
    width: 1.05em;
    height: 1.05em;
    color: var(--mk-accent);
}

.mk-island-day {
    font-size: 0.72em;
    line-height: 1.3;
    color: var(--mk-ink-3);
    white-space: nowrap;
}

.mk-rows {
    display: flex;
    flex-direction: column;
    gap: 0.12em;
}

.mk-row {
    display: flex;
    align-items: center;
    gap: 0.5em;
    padding: 0.32em 0.45em;
    border-radius: 0.55em;
    font-size: 0.86em;
    line-height: 1.3;
}

.mk-row-time {
    min-width: 2.85em;
    font-family: var(--bds-font-num);
    font-size: 0.92em;
    letter-spacing: 0.02em;
    color: var(--mk-ink-3);
    font-variant-numeric: tabular-nums;
}

.mk-row-name {
    font-weight: 600;
    color: var(--mk-ink);
    white-space: nowrap;
}

.mk-row-tag {
    margin-left: auto;
    padding: 0.16em 0.45em;
    border: 1px solid var(--mk-line);
    border-radius: 999px;
    font-size: 0.68em;
    font-weight: 600;
    line-height: 1.25;
    color: var(--mk-ink-2);
    white-space: nowrap;
}

.mk-row-tag--now {
    border-color: transparent;
    background: var(--mk-accent);
    color: #fffaf5;
}

.mk-row.is-past {
    opacity: 0.4;
}

.mk-row.is-now {
    background: color-mix(in srgb, var(--mk-accent) 10%, transparent);
}

.mk-row.is-now .mk-row-time {
    font-weight: 600;
    color: var(--mk-accent);
}

.mk-notice {
    grid-area: notice;
    align-self: end;
    display: flex;
    align-items: flex-start;
    gap: 0.55em;
    max-width: 100%;
    padding: 0.65em 0.74em;
    border: 1px solid var(--mk-line);
    border-radius: 0.95em;
    background: var(--mk-card);
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
    box-shadow: 0 0.7em 1.4em -1em rgba(27, 26, 23, 0.25), inset 0 1px 0 var(--mk-inset);
}

.mk-notice-tag {
    flex: none;
    padding: 0.2em 0.5em;
    border-radius: 0.4em;
    background: color-mix(in srgb, var(--mk-accent) 12%, transparent);
    font-size: 0.7em;
    font-weight: 700;
    line-height: 1.4;
    letter-spacing: 0.06em;
    color: var(--mk-accent);
    white-space: nowrap;
}

.mk-notice p {
    margin: 0;
    font-size: 0.8em;
    line-height: 1.5;
    color: var(--mk-ink-2);
}

.mk-foot {
    grid-area: foot;
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.32em;
    padding-top: 1.05em;
}

.mk-quote {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: center;
    gap: 0.25em 0.5em;
    font-family: Georgia, 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', serif;
    font-size: 0.86em;
    line-height: 1.5;
    color: var(--mk-ink-2);
    text-align: center;
}

.mk-quote em {
    font-family: var(--bds-font-ui);
    font-style: normal;
    font-size: 0.86em;
    color: var(--mk-ink-3);
}

.mk-pull {
    display: inline-flex;
    align-items: center;
    gap: 0.35em;
    font-size: 0.68em;
    line-height: 1.3;
    letter-spacing: 0.04em;
    color: var(--mk-ink-3);
    white-space: nowrap;
}

.mk-pull i {
    width: 1.7em;
    height: 0.22em;
    border-radius: 999px;
    background: var(--mk-line-strong);
}

.mk-credit {
    position: absolute;
    right: 0.2em;
    bottom: 0.15em;
    font-size: 0.66em;
    line-height: 1.3;
    letter-spacing: 0.02em;
    color: var(--mk-ink-3);
    white-space: nowrap;
}

/* 窄容器：mock 改为单列居中 + 天气/课表并排，避免在 390 宽手机上被压扁。 */
@container boardwin (max-width: 580px) {
    .mock-screen {
        grid-template-columns: minmax(0, 0.82fr) minmax(0, 1.18fr);
        grid-template-areas:
            'top top'
            'center center'
            'wx island'
            'notice notice'
            'foot foot';
        column-gap: 0.9em;
        padding: 1em 1.05em 0.8em;
        font-size: 11.5px;
    }

    .mk-version {
        display: none;
    }

    .mk-class {
        position: static;
        transform: none;
        flex-direction: row;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 0.3em 0.55em;
        text-align: left;
    }

    .mk-top {
        min-height: 2.1em;
        align-items: center;
        gap: 0.6em;
    }

    .mk-actions {
        gap: 0;
    }

    .mk-action {
        padding: 0.42em;
    }

    .mk-action span {
        display: none;
    }

    .mk-center {
        padding-top: 0.85em;
        padding-bottom: 0.5em;
    }

    .mk-clock-main {
        font-size: 5.6em;
    }

    .mk-weather {
        padding-top: 0.1em;
    }

    .mk-island {
        margin-top: 0.15em;
    }

    .mk-notice {
        margin-top: 0.85em;
    }

    .mk-foot {
        padding-top: 0.85em;
    }

    .mk-credit {
        position: static;
    }

    .window-caption {
        display: none;
    }
}

/* ============ 滚动关键词条幅 ============ */
.ticker {
    position: relative;
    overflow: hidden;
    padding: 13px 0;
    border-top: 1px solid var(--bds-line);
    border-bottom: 1px solid var(--bds-line);
    background: color-mix(in srgb, var(--bds-bg-elev) 34%, transparent);
    -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 8%, #000 92%, transparent 100%);
    mask-image: linear-gradient(90deg, transparent 0, #000 8%, #000 92%, transparent 100%);
}

.ticker-track {
    display: flex;
    width: max-content;
    animation: ticker-scroll 46s linear infinite;
    will-change: transform;
}

.ticker:hover .ticker-track {
    animation-play-state: paused;
}

.ticker-group {
    display: flex;
    align-items: center;
    flex: none;
    gap: 36px;
    padding-right: 36px;
}

.ticker-item {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.4;
    letter-spacing: 0.02em;
    color: var(--bds-ink-2);
    white-space: nowrap;
}

.ticker-item i {
    flex: none;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--bds-accent);
    opacity: 0.85;
}

@keyframes ticker-scroll {
    from {
        transform: translateX(0);
    }
    to {
        transform: translateX(-50%);
    }
}

/* ============ 功能 Bento ============ */
.bento {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 20px;
}

.fcard {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
    padding: 28px;
    border: 1px solid var(--bds-line);
    border-radius: 28px;
    background: var(--bds-card);
    -webkit-backdrop-filter: blur(18px);
    backdrop-filter: blur(18px);
    box-shadow: var(--bds-shadow-sm);
    transition: transform 0.35s cubic-bezier(0.22, 0.8, 0.28, 1), border-color 0.3s ease, box-shadow 0.3s ease;
}

.fcard:hover {
    transform: translateY(-3px);
    border-color: color-mix(in srgb, var(--bds-accent) 24%, var(--bds-line));
    box-shadow: 0 28px 54px -26px rgba(27, 26, 23, 0.3);
}

:global(.bds-layout[data-bds-theme='dark']) .fcard:hover {
    box-shadow: 0 28px 54px -24px rgba(0, 0, 0, 0.75);
}

.fcard--modes {
    grid-column: span 7;
}

.fcard--notify {
    grid-column: span 5;
    border-color: color-mix(in srgb, var(--bds-accent) 24%, var(--bds-line));
    background: linear-gradient(155deg, color-mix(in srgb, var(--bds-accent) 14%, var(--bds-card-strong)) 0%, var(--bds-card-strong) 62%);
}

.fcard--weather,
.fcard--offline,
.fcard--system {
    grid-column: span 4;
}

.fcard--security {
    grid-column: span 12;
    display: grid;
    grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.85fr);
    align-items: center;
    gap: 44px;
    background: linear-gradient(120deg, var(--bds-card-strong) 0%, color-mix(in srgb, var(--bds-ink) 4%, var(--bds-card-strong)) 100%);
}

.fcard--security::after {
    content: '';
    position: absolute;
    right: -90px;
    top: -120px;
    width: 330px;
    height: 330px;
    border-radius: 50%;
    background: radial-gradient(circle, var(--bds-accent-soft), transparent 68%);
    pointer-events: none;
}

.fcard-head {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 18px;
}

.fcard-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 40px;
    height: 40px;
    border: 1px solid color-mix(in srgb, var(--bds-accent) 16%, transparent);
    border-radius: 13px;
    background: var(--bds-accent-soft);
    color: var(--bds-accent);
}

.fcard-icon .picon {
    width: 20px;
    height: 20px;
}

.fcard-icon--accent {
    border-color: transparent;
    background: var(--bds-accent);
    color: var(--bds-accent-contrast);
    box-shadow: 0 8px 18px -8px rgba(232, 89, 12, 0.55);
}

.fcard-tag {
    font-size: 11px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--bds-ink-3);
}

.fcard-tag--accent {
    color: var(--bds-accent);
}

.fcard-title {
    font-size: 22px;
    font-weight: 700;
    line-height: 1.35;
    letter-spacing: -0.01em;
    color: var(--bds-ink);
    text-wrap: balance;
}

.fcard--weather .fcard-title,
.fcard--offline .fcard-title,
.fcard--system .fcard-title {
    font-size: 20px;
}

.fcard-desc {
    margin-top: 10px;
    font-size: 13.8px;
    line-height: 1.82;
    color: var(--bds-ink-2);
}

.fcard-list {
    display: flex;
    flex-direction: column;
    gap: 9px;
    margin-top: 14px;
}

.fcard-list li {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    font-size: 12.6px;
    line-height: 1.6;
    color: var(--bds-ink-2);
}

.fcard-list .picon {
    flex: none;
    width: 14px;
    height: 14px;
    margin-top: 3px;
    color: var(--bds-accent);
    stroke-width: 2.3;
}

/* ---- 卡片 A：模式切换 ---- */
.modes {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 26px minmax(0, 1fr);
    align-items: stretch;
    margin-top: auto;
    padding-top: 22px;
}

.mode-panel {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 16px 16px 14px;
    border: 1px solid var(--bds-line);
    border-radius: 20px;
    background: color-mix(in srgb, var(--bds-bg) 55%, var(--bds-card-strong));
}

.mode-panel--central {
    border-color: color-mix(in srgb, var(--bds-accent) 22%, var(--bds-line));
    background: linear-gradient(160deg, var(--bds-accent-tint), color-mix(in srgb, var(--bds-accent) 4%, var(--bds-card-strong)));
}

.mode-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
}

.mode-name {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 14px;
    font-weight: 700;
    line-height: 1.3;
    color: var(--bds-ink);
    white-space: nowrap;
}

.mode-dot {
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--bds-ink-3);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--bds-ink-3) 18%, transparent);
}

.mode-dot--accent {
    background: var(--bds-accent);
    box-shadow: 0 0 0 3px var(--bds-accent-soft);
}

.mode-badge {
    padding: 4px 8px;
    border-radius: 999px;
    background: var(--bds-chip);
    font-size: 10.5px;
    font-weight: 600;
    line-height: 1.2;
    color: var(--bds-ink-2);
    white-space: nowrap;
}

.mode-badge--accent {
    background: var(--bds-accent-soft);
    color: var(--bds-accent);
}

.mode-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 13px;
}

.mode-chip {
    padding: 5px 9px;
    border: 1px solid var(--bds-line);
    border-radius: 8px;
    background: color-mix(in srgb, var(--bds-bg-elev) 82%, transparent);
    font-size: 11.5px;
    line-height: 1.2;
    color: var(--bds-ink-2);
    white-space: nowrap;
}

.mode-panel--central .mode-chip {
    background: color-mix(in srgb, var(--bds-accent) 7%, var(--bds-bg-elev));
}

.mode-foot {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-top: auto;
    padding-top: 14px;
    font-size: 11.5px;
    line-height: 1.35;
    color: var(--bds-ink-3);
}

.mode-foot .picon {
    width: 13px;
    height: 13px;
    color: var(--bds-ink-3);
    stroke-width: 2.2;
}

.mode-foot--accent {
    color: var(--bds-ink-2);
}

.mode-foot--accent .picon {
    color: var(--bds-accent);
}

.mode-or {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
}

.mode-or::before {
    content: '';
    position: absolute;
    top: 14px;
    bottom: 14px;
    left: 50%;
    width: 1px;
    background: repeating-linear-gradient(to bottom, var(--bds-line-strong) 0 3px, transparent 3px 7px);
}

.mode-or-badge {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border: 1px solid var(--bds-line);
    border-radius: 50%;
    background: var(--bds-bg-elev);
    font-size: 10px;
    line-height: 1;
    color: var(--bds-ink-2);
}

/* ---- 卡片 B：扫码通知 ---- */
.notify-stage {
    display: flex;
    align-items: center;
    gap: 16px;
    margin-top: 20px;
    padding: 16px 14px 10px 12px;
}

.phone {
    position: relative;
    flex: none;
    width: 106px;
    padding: 7px 6px 6px;
    border-radius: 22px;
    background: #262522;
    box-shadow: 0 18px 30px -14px rgba(27, 26, 23, 0.5), inset 0 0 0 1px rgba(255, 255, 255, 0.08);
    transform: rotate(-3deg);
}

.phone-notch {
    display: block;
    width: 34px;
    height: 5px;
    margin: 0 auto 6px;
    border-radius: 999px;
    background: #3d3a36;
}

.phone-screen {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 9px 7px 8px;
    border-radius: 15px;
    background: #fffdf8;
}

.phone-kicker {
    font-family: var(--bds-font-ui);
    font-size: 9px;
    font-weight: 700;
    line-height: 1.3;
    letter-spacing: 0.04em;
    color: #1b1a17;
    white-space: nowrap;
}

.qr {
    width: 78px;
    height: 78px;
    padding: 5px;
    border: 1px solid rgba(27, 26, 23, 0.1);
    border-radius: 8px;
    background: #ffffff;
    box-shadow: 0 3px 8px rgba(27, 26, 23, 0.06);
}

.qr svg {
    display: block;
    width: 100%;
    height: 100%;
}

.phone-warn {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 3px 6px;
    border-radius: 999px;
    background: #fdeee1;
    font-family: var(--bds-font-ui);
    font-size: 8px;
    line-height: 1.2;
    color: #a84a1b;
    white-space: nowrap;
}

.phone-warn .picon {
    width: 9px;
    height: 9px;
}

.toast {
    position: relative;
    flex: 1;
    min-width: 0;
    overflow: hidden;
    padding: 14px 15px 13px;
    border: 1px solid var(--bds-line);
    border-radius: 18px;
    background: var(--bds-bg-elev);
    box-shadow: 0 18px 34px -20px rgba(27, 26, 23, 0.35), 0 2px 6px rgba(27, 26, 23, 0.04);
    transform: rotate(1.2deg);
}

.toast-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
}

.toast-badge {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 4px 7px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
    white-space: nowrap;
}

.toast-badge .picon {
    width: 10px;
    height: 10px;
}

.toast-badge--urgent {
    background: #d64545;
    color: #fff;
}

.toast-badge--pin {
    background: var(--bds-chip);
    color: var(--bds-ink-2);
}

.toast-from {
    display: block;
    margin-top: 7px;
    font-size: 10.5px;
    line-height: 1.4;
    color: var(--bds-ink-3);
}

.toast-msg {
    margin: 7px 0 0;
    font-size: 13.2px;
    font-weight: 600;
    line-height: 1.55;
    color: var(--bds-ink);
}

.toast-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 12px;
}

.toast-count {
    font-family: var(--bds-font-num);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--bds-ink-3);
}

.toast-close {
    font-size: 10.5px;
    font-weight: 600;
    color: var(--bds-accent);
    white-space: nowrap;
}

.toast-progress {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 3px;
    background: var(--bds-chip);
}

.toast-progress i {
    display: block;
    width: 68%;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--bds-accent), #f6a04d);
}

/* ---- 卡片 C：天气 ---- */
.wx {
    margin-top: auto;
    padding-top: 22px;
}

.wx-main {
    display: flex;
    align-items: center;
    gap: 10px;
}

.wx-emoji {
    font-size: 40px;
    line-height: 1;
}

.wx-temp-wrap {
    display: flex;
    flex-direction: column;
    line-height: 1.1;
}

.wx-temp {
    font-family: var(--bds-font-num);
    font-size: 40px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.02em;
    color: var(--bds-ink);
}

.wx-state {
    margin-top: 3px;
    font-size: 11.5px;
    line-height: 1.3;
    color: var(--bds-ink-2);
}

.wx-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 12px;
}

.wx-meta span {
    padding: 5px 8px;
    border-radius: 8px;
    background: var(--bds-chip);
    font-size: 11px;
    line-height: 1.2;
    color: var(--bds-ink-2);
    white-space: nowrap;
}

.wx-alert {
    display: flex;
    align-items: center;
    gap: 7px;
    margin-top: 12px;
    padding: 9px 10px;
    border: 1px dashed color-mix(in srgb, var(--bds-accent) 34%, transparent);
    border-radius: 12px;
    background: var(--bds-accent-soft);
    font-size: 11px;
    line-height: 1.35;
    color: var(--bds-ink-2);
}

.wx-alert-icon {
    display: inline-flex;
    flex: none;
    color: var(--bds-accent);
}

.wx-alert-icon .picon {
    width: 14px;
    height: 14px;
}

.wx-alert-label {
    font-weight: 700;
    color: var(--bds-ink);
    white-space: nowrap;
}

.wx-alert-value {
    margin-left: auto;
    font-size: 10.5px;
    line-height: 1.35;
    color: var(--bds-ink-3);
    text-align: right;
}

/* ---- 卡片 D：离线缓存 ---- */
.cache {
    margin-top: auto;
    padding-top: 22px;
}

.cache-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
}

.cache-state {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.3;
    color: var(--bds-green);
}

.cache-state i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--bds-green);
    box-shadow: 0 0 0 3px var(--bds-green-soft);
}

.cache-wifi {
    display: inline-flex;
    color: var(--bds-ink-3);
}

.cache-wifi .picon {
    width: 15px;
    height: 15px;
}

.cache-rows {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 9px;
    border: 1px solid var(--bds-line);
    border-radius: 16px;
    background: color-mix(in srgb, var(--bds-bg) 54%, var(--bds-card-strong));
}

.cache-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 7px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--bds-bg-elev) 72%, transparent);
    font-size: 12px;
    line-height: 1.2;
    color: var(--bds-ink-2);
}

.cache-row > .picon {
    width: 13px;
    height: 13px;
    color: var(--bds-ink-3);
}

.cache-check {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 16px;
    height: 16px;
    margin-left: auto;
    border-radius: 50%;
    background: var(--bds-green-soft);
    color: var(--bds-green);
}

.cache-check .picon {
    width: 10px;
    height: 10px;
    stroke-width: 2.6;
}

.cache-foot {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: 10px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--bds-ink-2);
}

.cache-foot span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
}

.cache-foot .picon {
    width: 12px;
    height: 12px;
    color: var(--bds-accent);
}

.cache-foot em {
    padding-left: 17px;
    font-style: normal;
    color: var(--bds-ink-3);
}

/* ---- 卡片 E：系统集成 ---- */
.sys {
    margin-top: auto;
    padding-top: 22px;
}

.sys-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
}

.sys-item {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
    padding: 9px;
    border: 1px solid var(--bds-line);
    border-radius: 13px;
    background: color-mix(in srgb, var(--bds-bg) 54%, var(--bds-card-strong));
}

.sys-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 28px;
    height: 28px;
    border-radius: 9px;
    background: var(--bds-accent-soft);
    color: var(--bds-accent);
}

.sys-icon .picon {
    width: 15px;
    height: 15px;
}

.sys-item strong {
    display: block;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.3;
    color: var(--bds-ink);
}

.sys-item em {
    display: block;
    margin-top: 1px;
    font-style: normal;
    font-size: 10px;
    line-height: 1.4;
    color: var(--bds-ink-3);
}

.sys-keys {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin-top: 12px;
    padding-top: 11px;
    border-top: 1px dashed var(--bds-line);
    font-size: 11px;
    line-height: 1.4;
    color: var(--bds-ink-2);
}

.sys-keys-label {
    margin-right: 2px;
    font-weight: 600;
    color: var(--bds-ink-3);
}

.sys-key {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
}

.sys-key kbd {
    padding: 4px 6px;
    border: 1px solid var(--bds-line-strong);
    border-radius: 6px;
    background: var(--bds-bg-elev);
    box-shadow: 0 1px 0 var(--bds-line);
    font-family: var(--bds-font-num);
    font-size: 10px;
    font-weight: 600;
    line-height: 1;
    color: var(--bds-ink-2);
}

/* ---- 卡片 F：数据与安全 ---- */
.sec-intro,
.sec-grid {
    position: relative;
    z-index: 1;
}

.sec-intro .fcard-desc {
    max-width: 380px;
}

.sec-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 22px 26px;
}

.sec-item {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
}

.sec-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    margin-bottom: 5px;
    border: 1px solid var(--bds-line);
    border-radius: 10px;
    background: var(--bds-bg-elev);
    color: var(--bds-accent);
}

.sec-icon .picon {
    width: 16px;
    height: 16px;
}

.sec-item strong {
    font-size: 14px;
    font-weight: 700;
    line-height: 1.4;
    color: var(--bds-ink);
}

.sec-item p {
    font-size: 12.6px;
    line-height: 1.72;
    color: var(--bds-ink-2);
}

/* ============ 使用场景 ============ */
.section--scenes {
    padding: 88px 0 84px;
    background: linear-gradient(180deg, transparent 0%, var(--bds-bg-soft) 12%, var(--bds-bg-soft) 88%, transparent 100%);
}

.scene-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 22px;
}

.scene-card {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--bds-line);
    border-radius: 30px;
    background: var(--bds-card-strong);
    box-shadow: var(--bds-shadow-sm);
    transition: transform 0.35s cubic-bezier(0.22, 0.8, 0.28, 1), box-shadow 0.3s ease;
}

.scene-card:hover {
    transform: translateY(-3px);
    box-shadow: 0 30px 56px -28px rgba(27, 26, 23, 0.32);
}

.scene-art {
    position: relative;
    height: 292px;
    overflow: hidden;
}

/* 场景一：黑板 + 看板屏幕 */
.scene-art--classroom {
    background: linear-gradient(170deg, #e9e0cf 0%, #d8ccb6 100%);
}

:global(.bds-layout[data-bds-theme='dark']) .scene-art--classroom {
    background: linear-gradient(170deg, #2d2822 0%, #201d19 100%);
}

.chalk-wall {
    position: absolute;
    left: 24px;
    right: 24px;
    top: 24px;
    height: 196px;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    border: 7px solid #8f6b44;
    border-radius: 18px;
    background: linear-gradient(150deg, #365345 0%, #2a4438 55%, #243b31 100%);
    box-shadow: inset 0 0 34px rgba(0, 0, 0, 0.35), 0 10px 22px -12px rgba(27, 26, 23, 0.5);
}

.chalk-wall::before {
    content: '';
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.035) 0 1px, transparent 1px 5px);
}

.chalk-wall::after {
    content: '';
    position: absolute;
    left: 10%;
    right: 10%;
    bottom: 20px;
    height: 9px;
    border-radius: 4px;
    background: linear-gradient(180deg, #c9b48e, #9a8259);
    box-shadow: 0 4px 8px rgba(0, 0, 0, 0.35);
}

.chalk-formula {
    position: relative;
    z-index: 1;
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 27px;
    font-style: italic;
    letter-spacing: 0.12em;
    color: rgba(255, 255, 255, 0.3);
    transform: rotate(-3deg);
    white-space: nowrap;
}

.class-board {
    position: absolute;
    left: 50%;
    top: 44px;
    z-index: 2;
    display: flex;
    align-items: stretch;
    width: min(82%, 440px);
    height: 220px;
    padding: 14px 14px;
    overflow: hidden;
    border: 5px solid #262522;
    border-radius: 16px;
    background: linear-gradient(160deg, #fbf7ef, #f3eee4);
    box-shadow: 0 26px 42px -18px rgba(27, 26, 23, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.7);
    color: #1b1a17;
    transform: translateX(-50%);
}

.cb-main {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    flex: 1;
    min-width: 0;
    padding-right: 10px;
}

.cb-state {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-family: var(--bds-font-ui);
    font-size: 10px;
    font-weight: 600;
    line-height: 1.2;
    color: #e8590c;
    white-space: nowrap;
}

.cb-state i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #e8590c;
}

.cb-clock {
    margin-top: 6px;
    font-family: var(--bds-font-num);
    font-size: 44px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.02em;
    color: #1b1a17;
}

.cb-subject {
    margin-top: 4px;
    font-family: var(--bds-font-ui);
    font-size: 26px;
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: 0.04em;
    color: #1b1a17;
}

.cb-next {
    margin-top: 6px;
    font-family: var(--bds-font-ui);
    font-size: 10.5px;
    line-height: 1.3;
    color: #6f6a5f;
    white-space: nowrap;
}

.cb-list {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-self: center;
    flex: none;
    width: 44%;
    max-width: 168px;
    padding: 10px 9px;
    border: 1px solid rgba(27, 26, 23, 0.08);
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.8);
    box-shadow: 0 8px 18px -12px rgba(27, 26, 23, 0.3);
    font-family: var(--bds-font-ui);
}

.cb-list-head {
    margin-bottom: 3px;
    font-size: 10px;
    font-weight: 700;
    line-height: 1.4;
    color: #1b1a17;
}

.cb-item {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 4px 5px;
    border-radius: 7px;
    font-size: 10.5px;
    line-height: 1.2;
    color: #4d493f;
}

.cb-item span {
    font-family: var(--bds-font-num);
    font-size: 9.5px;
    color: #9a9385;
}

.cb-item strong {
    font-weight: 600;
    color: #1b1a17;
}

.cb-item.is-now {
    background: rgba(232, 89, 12, 0.1);
}

.cb-item.is-now span {
    color: #e8590c;
}

.cb-item.is-now i {
    width: 5px;
    height: 5px;
    margin-left: auto;
    border-radius: 50%;
    background: #e8590c;
}

.scene-art-chalk {
    position: absolute;
    inset: auto 0 0 0;
    z-index: 3;
    height: 56px;
    background: linear-gradient(180deg, transparent, rgba(27, 26, 23, 0.12));
    pointer-events: none;
}

/* 场景二：集控中枢 + 三块屏 */
.scene-art--central {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 26px 26px 0;
    background: radial-gradient(90% 70% at 50% 0%, var(--bds-accent-soft) 0%, transparent 68%),
        linear-gradient(170deg, color-mix(in srgb, var(--bds-bg-soft) 72%, var(--bds-card-strong)), color-mix(in srgb, var(--bds-bg-soft) 36%, var(--bds-card-strong)));
}

.hub-wrap {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 9px;
}

.hub {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 14px 9px 10px;
    border: 1px solid var(--bds-line);
    border-radius: 16px;
    background: var(--bds-bg-elev);
    box-shadow: 0 16px 30px -16px rgba(27, 26, 23, 0.32), 0 2px 6px rgba(27, 26, 23, 0.04);
}

.hub img {
    width: 30px;
    height: 30px;
    border-radius: 9px;
    flex: none;
}

.hub-text {
    display: flex;
    flex-direction: column;
    line-height: 1.2;
}

.hub-text strong {
    font-size: 13px;
    font-weight: 700;
    color: var(--bds-ink);
    white-space: nowrap;
}

.hub-text em {
    margin-top: 2px;
    font-style: normal;
    font-size: 10px;
    color: var(--bds-ink-3);
    white-space: nowrap;
}

.hub-live {
    display: inline-flex;
    margin-left: 6px;
}

.hub-live i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--bds-green);
    box-shadow: 0 0 0 3px var(--bds-green-soft);
}

.hub-chips {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 5px;
}

.hub-chips span {
    padding: 4px 8px;
    border: 1px solid var(--bds-line);
    border-radius: 999px;
    background: color-mix(in srgb, var(--bds-bg-elev) 76%, transparent);
    font-size: 10px;
    line-height: 1.2;
    color: var(--bds-ink-2);
    white-space: nowrap;
}

.hub-bus {
    display: flex;
    justify-content: center;
    width: 100%;
    height: 22px;
}

.hub-bus i {
    width: 1px;
    height: 100%;
    background: repeating-linear-gradient(to bottom, var(--bds-accent) 0 3px, transparent 3px 7px);
    opacity: 0.55;
}

.hub-branch {
    position: relative;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
    width: 100%;
    padding-top: 22px;
}

.hub-branch::before {
    content: '';
    position: absolute;
    top: 0;
    left: 16.66%;
    right: 16.66%;
    height: 1px;
    background: repeating-linear-gradient(to right, var(--bds-accent) 0 3px, transparent 3px 7px);
    opacity: 0.55;
}

.mini-screen {
    position: relative;
    min-width: 0;
    padding: 10px 10px 9px;
    border: 1px solid var(--bds-line);
    border-radius: 14px;
    background: var(--bds-bg-elev);
    box-shadow: 0 12px 22px -16px rgba(27, 26, 23, 0.35);
}

.mini-screen::before {
    content: '';
    position: absolute;
    top: -22px;
    left: 50%;
    width: 1px;
    height: 22px;
    background: repeating-linear-gradient(to bottom, var(--bds-accent) 0 3px, transparent 3px 7px);
    opacity: 0.55;
}

.mini-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    overflow: hidden;
    font-size: 10px;
    font-weight: 600;
    line-height: 1.3;
    color: var(--bds-ink-2);
    white-space: nowrap;
}

.mini-head span {
    overflow: hidden;
    text-overflow: ellipsis;
}

.mini-head i {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--bds-green);
    box-shadow: 0 0 0 2px var(--bds-green-soft);
}

.mini-body {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 2px 6px;
    margin-top: 7px;
}

.mini-clock {
    font-family: var(--bds-font-num);
    font-size: 20px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.01em;
    color: var(--bds-ink);
}

.mini-body strong {
    font-size: 13px;
    font-weight: 700;
    color: var(--bds-ink);
}

.mini-foot {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    margin-top: 8px;
    font-size: 9.5px;
    font-weight: 600;
    line-height: 1.3;
    color: var(--bds-green);
}

.mini-foot .picon {
    width: 10px;
    height: 10px;
    stroke-width: 2.6;
}

.scene-body {
    display: flex;
    flex-direction: column;
    padding: 26px 30px 30px;
}

.scene-tag {
    font-family: var(--bds-font-num);
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--bds-accent);
}

.scene-title {
    margin-top: 10px;
    font-size: 24px;
    font-weight: 700;
    line-height: 1.35;
    letter-spacing: -0.01em;
    color: var(--bds-ink);
    text-wrap: balance;
}

.scene-desc {
    margin-top: 10px;
    font-size: 14px;
    line-height: 1.82;
    color: var(--bds-ink-2);
}

.scene-points {
    display: flex;
    flex-direction: column;
    gap: 9px;
    margin-top: 18px;
    padding-top: 18px;
    border-top: 1px dashed var(--bds-line);
}

.scene-points li {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    font-size: 13px;
    line-height: 1.6;
    color: var(--bds-ink-2);
}

.scene-points .picon {
    flex: none;
    width: 14px;
    height: 14px;
    margin-top: 3px;
    color: var(--bds-accent);
    stroke-width: 2.2;
}

.scenes-note {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 6px 10px;
    margin-top: 30px;
    font-size: 13px;
    line-height: 1.6;
    color: var(--bds-ink-2);
    text-align: center;
}

.scenes-note > .picon {
    width: 15px;
    height: 15px;
    color: var(--bds-accent);
}

.scenes-note a {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-weight: 600;
    color: var(--bds-accent);
    text-decoration: none;
    white-space: nowrap;
}

.scenes-note a .picon {
    width: 13px;
    height: 13px;
}

.scenes-note a:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
}

/* ============ 下载 / 获取方式（深墨面板） ============ */
.section--download {
    padding: 92px 0 56px;
}

.dl-panel {
    position: relative;
    overflow: hidden;
    padding: 46px 44px 36px;
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 36px;
    background: #181715;
    color: #f7f4ec;
    box-shadow: 0 40px 80px -40px rgba(27, 26, 23, 0.6);
}

:global(.bds-layout[data-bds-theme='dark']) .dl-panel {
    border-color: rgba(255, 255, 255, 0.08);
    background: #1b1c1f;
    box-shadow: 0 40px 80px -40px rgba(0, 0, 0, 0.8);
}

.dl-decor {
    position: absolute;
    inset: 0;
    background: radial-gradient(60% 80% at 92% 0%, rgba(232, 89, 12, 0.28), transparent 65%),
        radial-gradient(50% 70% at 0% 100%, rgba(246, 196, 83, 0.1), transparent 70%);
    pointer-events: none;
}

.dl-decor::before {
    content: '';
    position: absolute;
    inset: 0;
    background-image: linear-gradient(rgba(255, 255, 255, 0.045) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255, 255, 255, 0.045) 1px, transparent 1px);
    background-size: 48px 48px;
    -webkit-mask-image: radial-gradient(ellipse 70% 80% at 85% 10%, #000, transparent 72%);
    mask-image: radial-gradient(ellipse 70% 80% at 85% 10%, #000, transparent 72%);
}

.dl-grid {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.06fr);
    align-items: start;
    gap: 44px;
}

.dl-copy {
    min-width: 0;
}

.dl-topline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 16px;
}

.eyebrow--light {
    color: #ff9a57;
}

.dl-badge {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 6px 10px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.04);
    font-size: 11.5px;
    line-height: 1.2;
    color: #cfc8bb;
    white-space: nowrap;
}

.dl-title {
    margin-top: 18px;
    font-size: clamp(30px, 3.4vw, 42px);
    color: #f7f4ec;
}

.dl-desc {
    max-width: 500px;
    margin-top: 16px;
    font-size: 14.5px;
    line-height: 1.85;
    color: #b9b2a5;
}

.dl-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 26px;
}

.dl-panel .pbtn--primary {
    background: #e8590c;
    color: #fffaf5;
    box-shadow: 0 14px 28px -12px rgba(232, 89, 12, 0.7);
}

.dl-panel .pbtn--primary:hover {
    background: #f26a1e;
}

.dl-panel .pbtn:focus-visible {
    outline-color: #ffb27d;
}

.dl-avail {
    display: flex;
    flex-direction: column;
    max-width: 460px;
    margin-top: 28px;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 18px;
    background: rgba(255, 255, 255, 0.035);
}

.dl-avail-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 12px 16px;
    font-size: 12.5px;
    line-height: 1.5;
}

.dl-avail-row + .dl-avail-row {
    border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.dl-avail-label {
    flex: none;
    color: #9b958a;
    white-space: nowrap;
}

.dl-avail-value {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 600;
    color: #f0ece3;
    text-align: right;
}

.dl-avail-value .picon {
    flex: none;
    width: 14px;
    height: 14px;
    color: #6fd3a0;
    stroke-width: 2.4;
}

.dl-avail-value--waiting {
    font-weight: 500;
    color: #ffb27d;
}

.dl-avail-value--waiting i {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #ff9a57;
    box-shadow: 0 0 0 3px rgba(255, 138, 61, 0.16);
}

/* （2026-12-19 21:32）安装包已发布：可用状态改成可点的下载/ Release 链接 */
.dl-avail-value--ready {
    text-decoration: none;
    transition: color 0.18s ease;
}

.dl-avail-value--ready:hover {
    color: #ffb27d;
    text-decoration: underline;
    text-underline-offset: 3px;
}

.dl-avail-value--ready:focus-visible {
    outline: 2px solid #ffb27d;
    outline-offset: 3px;
    border-radius: 4px;
}

.dl-fine {
    margin-top: 12px;
    font-size: 11.5px;
    line-height: 1.6;
    color: #807a70;
}

.dl-steps {
    min-width: 0;
    padding: 22px 22px 18px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 24px;
    background: rgba(255, 255, 255, 0.035);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
}

.dl-steps-head {
    margin-bottom: 16px;
}

.dl-steps-head h3 {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    line-height: 1.4;
    letter-spacing: 0.01em;
    color: #f7f4ec;
}

.dl-steps-head span {
    display: block;
    margin-top: 5px;
    font-size: 11.5px;
    line-height: 1.55;
    color: #8f897d;
}

.dl-steplist {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.dl-step-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 7px;
}

.dl-step-no {
    flex: none;
    font-family: var(--bds-font-num);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: #ff9a57;
}

.dl-step-title {
    flex: 1;
    min-width: 0;
    font-size: 12.5px;
    font-weight: 600;
    line-height: 1.4;
    color: #e6e1d7;
}

.dl-copybtn {
    display: inline-flex;
    align-items: center;
    flex: none;
    gap: 4px;
    height: 27px;
    padding: 0 9px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.04);
    font-family: var(--bds-font-ui);
    font-size: 10.5px;
    line-height: 1;
    color: #c7c0b2;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}

.dl-copybtn:hover {
    border-color: rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.09);
    color: #ffffff;
}

.dl-copybtn.is-done {
    border-color: rgba(127, 220, 174, 0.35);
    background: rgba(127, 220, 174, 0.1);
    color: #7fdcae;
}

.dl-copybtn.is-failed {
    border-color: rgba(255, 155, 147, 0.35);
    color: #ff9b93;
}

.dl-copybtn .picon {
    width: 12px;
    height: 12px;
}

.dl-copybtn:focus-visible {
    outline: 2px solid #ff9a57;
    outline-offset: 2px;
}

.dl-code {
    margin: 0;
    padding: 11px 13px;
    overflow-x: auto;
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 12px;
    background: rgba(0, 0, 0, 0.32);
    font-family: 'Cascadia Mono', 'Cascadia Code', Consolas, 'SF Mono', Menlo, monospace;
    font-size: 11.5px;
    line-height: 1.7;
    color: #e9e4d9;
    scrollbar-width: thin;
}

.dl-code code {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-family: inherit;
}

.dl-code-line {
    white-space: pre;
}

.dl-code-line i {
    margin-right: 8px;
    font-style: normal;
    color: #ff9a57;
    user-select: none;
    -webkit-user-select: none;
}

.dl-note {
    margin-top: 16px;
    padding-top: 13px;
    border-top: 1px dashed rgba(255, 255, 255, 0.1);
    font-size: 11.5px;
    line-height: 1.7;
    color: #9b958a;
}

.dl-note strong {
    font-weight: 600;
    color: #d8d2c6;
}

.dl-more {
    margin-top: 10px;
    font-size: 11.5px;
    line-height: 1.6;
    color: #8f897d;
}

.dl-more a {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: 3px;
    border-bottom: 1px solid transparent;
    font-weight: 500;
    color: #ffb27d;
    text-decoration: none;
}

.dl-more a:hover {
    border-bottom-color: currentColor;
}

.dl-more a .picon {
    width: 11px;
    height: 11px;
}

.dl-req {
    position: relative;
    z-index: 1;
    margin-top: 36px;
    padding-top: 24px;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.dl-req h3 {
    margin: 0 0 14px;
    font-family: var(--bds-font-num);
    font-size: 10.5px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: #8f897d;
}

.dl-reqgrid {
    display: grid;
    grid-template-columns: 0.85fr 1.15fr 1.55fr 1fr 1.7fr;
    gap: 18px 24px;
    margin: 0;
}

.dl-reqgrid dt {
    margin-bottom: 5px;
    font-size: 10.5px;
    line-height: 1.4;
    letter-spacing: 0.04em;
    color: #8f897d;
}

.dl-reqgrid dd {
    margin: 0;
    font-size: 12px;
    line-height: 1.65;
    color: #ded8cc;
}

/* ============ FAQ ============ */
.section--faq {
    padding: 88px 0 80px;
}

.faq-layout {
    display: grid;
    grid-template-columns: minmax(0, 0.82fr) minmax(0, 1.25fr);
    align-items: start;
    gap: 56px;
}

.faq-intro {
    position: sticky;
    top: 104px;
    min-width: 0;
}

.faq-card {
    max-width: 380px;
    margin-top: 28px;
    padding: 22px;
    border: 1px solid var(--bds-line);
    border-radius: 24px;
    background: var(--bds-card);
    -webkit-backdrop-filter: blur(16px);
    backdrop-filter: blur(16px);
    box-shadow: var(--bds-shadow-sm);
}

.faq-card-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    margin-bottom: 12px;
    border: 1px solid var(--bds-line);
    border-radius: 12px;
    background: var(--bds-bg-elev);
    color: var(--bds-ink);
}

.faq-card-icon .picon {
    width: 20px;
    height: 20px;
}

.faq-card strong {
    display: block;
    font-size: 15px;
    font-weight: 700;
    line-height: 1.4;
    color: var(--bds-ink);
}

.faq-card p {
    margin-top: 6px;
    font-size: 12.8px;
    line-height: 1.75;
    color: var(--bds-ink-2);
}

.faq-card-links {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin-top: 14px;
}

.faq-card-link {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 12.5px;
    font-weight: 600;
    line-height: 1.4;
    color: var(--bds-accent);
    text-decoration: none;
}

.faq-card-link .picon {
    width: 13px;
    height: 13px;
}

.faq-card-link:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
}

.faq-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
}

.faq-item {
    overflow: hidden;
    border: 1px solid var(--bds-line);
    border-radius: 20px;
    background: var(--bds-card);
    -webkit-backdrop-filter: blur(14px);
    backdrop-filter: blur(14px);
    box-shadow: 0 1px 2px rgba(27, 26, 23, 0.02);
    transition: border-color 0.25s ease, background-color 0.25s ease, box-shadow 0.25s ease;
}

.faq-item[open] {
    border-color: color-mix(in srgb, var(--bds-accent) 24%, var(--bds-line));
    background: var(--bds-card-strong);
    box-shadow: var(--bds-shadow-sm);
}

.faq-q {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 19px 20px;
    list-style: none;
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
}

.faq-q::-webkit-details-marker {
    display: none;
}

.faq-q:focus-visible {
    border-radius: 20px;
    outline: 2px solid var(--bds-accent);
    outline-offset: -2px;
}

.faq-no {
    flex: none;
    width: 22px;
    font-family: var(--bds-font-num);
    font-size: 11px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: 0.06em;
    color: var(--bds-ink-3);
}

.faq-item[open] .faq-no {
    color: var(--bds-accent);
}

.faq-q-text {
    flex: 1;
    min-width: 0;
    font-size: 15.5px;
    font-weight: 600;
    line-height: 1.45;
    color: var(--bds-ink);
}

.faq-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: var(--bds-chip);
    color: var(--bds-ink-2);
    transition: transform 0.25s ease, background-color 0.25s ease, color 0.25s ease;
}

.faq-chevron .picon {
    width: 14px;
    height: 14px;
}

.faq-item[open] .faq-chevron {
    background: var(--bds-accent-soft);
    color: var(--bds-accent);
    transform: rotate(180deg);
}

.faq-a {
    padding: 0 56px 20px 54px;
}

.faq-a p {
    font-size: 13.5px;
    line-height: 1.9;
    color: var(--bds-ink-2);
    animation: faq-in 0.28s ease both;
}

@keyframes faq-in {
    from {
        opacity: 0;
        transform: translateY(-4px);
    }
    to {
        opacity: 1;
        transform: none;
    }
}

/* ============ 结尾 CTA ============ */
.final {
    padding: 24px 0 104px;
}

.final-panel {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    overflow: hidden;
    padding: 58px 32px 56px;
    border: 1px solid var(--bds-line);
    border-radius: 36px;
    background: radial-gradient(70% 120% at 50% 0%, color-mix(in srgb, var(--bds-accent) 17%, transparent), transparent 68%),
        var(--bds-card-strong);
    box-shadow: var(--bds-shadow-sm);
    text-align: center;
}

.final-glow {
    position: absolute;
    top: -160px;
    left: 50%;
    width: 520px;
    height: 300px;
    background: radial-gradient(ellipse, color-mix(in srgb, var(--bds-yellow) 34%, transparent), transparent 70%);
    filter: blur(6px);
    pointer-events: none;
    transform: translateX(-50%);
}

.final-rings {
    position: absolute;
    inset: 0;
    pointer-events: none;
}

.final-rings i {
    position: absolute;
    border: 1px solid color-mix(in srgb, var(--bds-accent) 16%, transparent);
    border-radius: 50%;
}

.final-rings i:nth-child(1) {
    left: -150px;
    bottom: -200px;
    width: 360px;
    height: 360px;
}

.final-rings i:nth-child(2) {
    right: -110px;
    bottom: -140px;
    width: 280px;
    height: 280px;
}

.final-rings i:nth-child(3) {
    right: -260px;
    top: -330px;
    width: 520px;
    height: 520px;
}

.final-kicker {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 6px 14px 6px 7px;
    border: 1px solid var(--bds-line);
    border-radius: 999px;
    background: color-mix(in srgb, var(--bds-bg-elev) 72%, transparent);
    font-size: 11.5px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: 0.02em;
    color: var(--bds-ink-2);
}

.final-kicker img {
    width: 30px;
    height: 30px;
    border-radius: 9px;
    flex: none;
}

.final-title {
    position: relative;
    z-index: 1;
    margin-top: 22px;
    font-size: clamp(30px, 4vw, 46px);
    font-weight: 700;
    line-height: 1.28;
    letter-spacing: -0.025em;
    color: var(--bds-ink);
    white-space: pre-line;
    text-wrap: balance;
}

.final-desc {
    position: relative;
    z-index: 1;
    max-width: 520px;
    margin-top: 16px;
    font-size: 14.5px;
    line-height: 1.85;
    color: var(--bds-ink-2);
}

.final-actions {
    position: relative;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 12px;
    margin-top: 28px;
}

/* ============ 响应式 ============ */
@media (max-width: 1180px) {
    .float-chip {
        display: none;
    }
}

@media (max-width: 1020px) {
    .hero {
        padding-top: 48px;
    }

    .hero-inner {
        grid-template-columns: minmax(0, 1fr);
        gap: 40px;
    }

    .hero-copy {
        max-width: 640px;
    }

    .hero-visual {
        width: 100%;
        max-width: 720px;
        margin: 0 auto;
    }

    .fcard--modes,
    .fcard--notify {
        grid-column: span 12;
    }

    .fcard--weather,
    .fcard--offline {
        grid-column: span 6;
    }

    .fcard--system {
        grid-column: span 12;
    }

    .fcard--security {
        grid-template-columns: minmax(0, 1fr);
        gap: 26px;
    }

    .sec-intro .fcard-desc {
        max-width: 560px;
    }

    .dl-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 32px;
    }

    .dl-copy {
        max-width: 640px;
    }

    .dl-steps {
        width: 100%;
    }

    .dl-reqgrid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .faq-layout {
        grid-template-columns: minmax(0, 1fr);
        gap: 32px;
    }

    .faq-intro {
        position: static;
    }

    .faq-card {
        max-width: 560px;
    }
}

@media (max-width: 860px) {
    .scene-grid {
        grid-template-columns: minmax(0, 1fr);
    }

    .scene-art {
        height: 280px;
    }
}

@media (max-width: 760px) {
    .section {
        padding: 68px 0;
    }

    .section--features {
        padding-top: 58px;
    }

    .section-head {
        margin-bottom: 32px;
    }

    .fcard {
        padding: 22px;
        border-radius: 24px;
    }

    .fcard--weather,
    .fcard--offline,
    .fcard--system {
        grid-column: span 12;
    }

    .fcard--security {
        padding: 24px 22px;
    }

    .scene-body {
        padding: 22px 22px 24px;
    }

    .scene-title {
        font-size: 22px;
    }

    .dl-panel {
        padding: 28px 22px 24px;
        border-radius: 28px;
    }

    .dl-reqgrid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .final {
        padding: 12px 0 72px;
    }

    .final-panel {
        padding: 42px 22px;
        border-radius: 28px;
    }
}

@media (max-width: 640px) {
    .container {
        padding: 0 20px;
    }

    .hero {
        padding: 36px 0 36px;
    }

    .hero-title {
        margin-top: 16px;
    }

    .hero-slogan {
        margin-top: 16px;
        font-size: clamp(26px, 7.4vw, 34px);
    }

    .hero-slogan.is-en {
        font-size: clamp(22px, 6vw, 28px);
    }

    .hero-caret {
        width: 4px;
        margin-left: 7px;
    }

    .hero-desc {
        font-size: 14.5px;
    }

    .hero-actions {
        margin-top: 22px;
    }

    .hero-link {
        margin-left: 0;
    }

    .hero-proof {
        gap: 6px 14px;
        margin-top: 18px;
        font-size: 12px;
    }

    .hero-status {
        margin-top: 16px;
        font-size: 11.5px;
    }

    .hero-visual {
        max-width: 100%;
    }

    .board-window {
        border-radius: 20px;
    }

    .board-window-bar {
        height: 34px;
        padding: 0 11px;
        gap: 8px;
    }

    .window-title {
        flex-wrap: nowrap;
        overflow: hidden;
    }

    .window-title strong {
        font-size: 10.5px;
    }

    .window-title em {
        font-size: 9.5px;
    }

    .hero-caption {
        margin-top: 13px;
        font-size: 11.5px;
    }

    .section {
        padding: 62px 0;
    }

    .section-title {
        font-size: clamp(26px, 7.4vw, 34px);
    }

    .section-desc {
        font-size: 14px;
    }

    .fcard-title {
        font-size: 20px;
    }

    .fcard--weather .fcard-title,
    .fcard--offline .fcard-title,
    .fcard--system .fcard-title {
        font-size: 19px;
    }

    .scene-art {
        height: 268px;
    }

    .chalk-wall {
        left: 16px;
        right: 16px;
        top: 18px;
        height: 176px;
    }

    .class-board {
        top: 34px;
        width: 88%;
        height: 206px;
        padding: 12px;
        border-width: 4px;
    }

    .cb-clock {
        font-size: 34px;
    }

    .cb-subject {
        font-size: 21px;
    }

    .cb-next {
        font-size: 9px;
    }

    .cb-list {
        width: 47%;
        padding: 8px 7px;
    }

    .scene-art--central {
        padding: 22px 14px 0;
    }

    .hub {
        padding: 8px 12px 8px 9px;
        gap: 8px;
    }

    .hub img {
        width: 26px;
        height: 26px;
    }

    .hub-text strong {
        font-size: 12px;
    }

    .hub-text em {
        font-size: 9px;
    }

    .hub-branch {
        gap: 7px;
        padding-top: 18px;
    }

    .mini-screen {
        padding: 8px 7px;
        border-radius: 12px;
    }

    .mini-screen::before {
        top: -18px;
        height: 18px;
    }

    .mini-head {
        font-size: 9px;
    }

    .mini-clock {
        font-size: 17px;
    }

    .mini-body strong {
        font-size: 11.5px;
    }

    .mini-foot {
        font-size: 8.5px;
        margin-top: 6px;
    }

    .dl-panel {
        padding: 24px 18px 20px;
    }

    .dl-title {
        font-size: clamp(26px, 7.2vw, 34px);
    }

    .dl-steps {
        padding: 18px 14px 15px;
        border-radius: 20px;
    }

    .dl-step-title {
        font-size: 12px;
    }

    .dl-code {
        font-size: 10.5px;
        padding: 10px;
    }

    .dl-avail-row {
        padding: 11px 13px;
        font-size: 12px;
    }

    .dl-req {
        margin-top: 26px;
        padding-top: 20px;
    }

    .faq-q {
        gap: 9px;
        padding: 16px;
    }

    .faq-no {
        width: 19px;
    }

    .faq-q-text {
        font-size: 14.5px;
    }

    .faq-chevron {
        width: 26px;
        height: 26px;
    }

    .faq-a {
        padding: 0 18px 18px 44px;
    }

    .faq-a p {
        font-size: 13px;
    }

    .final-panel {
        padding: 38px 18px;
    }

    .final-kicker {
        font-size: 10.5px;
    }
}

@media (max-width: 520px) {
    /*（2026-12-19 19:14）小屏收窄收尾标题字号，避免「事。」单独成行；构建命令在窄屏换行显示完整 URL。 */
    .final-title {
        font-size: clamp(22px, 6vw, 28px);
    }

    .dl-code-line {
        white-space: pre-wrap;
        overflow-wrap: normal;
    }

    .fcard--modes {
        padding-bottom: 20px;
    }

    .modes {
        grid-template-columns: minmax(0, 1fr);
    }

    .mode-or {
        flex-direction: row;
        height: 28px;
    }

    .mode-or::before {
        top: 50%;
        bottom: auto;
        left: 20px;
        right: 20px;
        width: auto;
        height: 1px;
        background: repeating-linear-gradient(to right, var(--bds-line-strong) 0 3px, transparent 3px 7px);
    }

    .notify-stage {
        flex-direction: column;
        align-items: center;
        gap: 18px;
        padding: 18px 4px 8px;
    }

    .phone {
        transform: rotate(-2deg);
    }

    .toast {
        flex: none;
        width: 100%;
        transform: none;
    }

    .sec-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 18px;
    }

    .dl-reqgrid {
        grid-template-columns: minmax(0, 1fr);
        gap: 14px;
    }

    .faq-no {
        display: none;
    }

    .faq-a {
        padding-left: 18px;
    }

    .final-actions {
        width: 100%;
    }

    .final-actions .pbtn {
        flex: 1 1 auto;
    }
}

@media (prefers-reduced-motion: reduce) {
    .hero-anim,
    .float-chip,
    .ticker-track,
    .pulse-dot::after,
    .hero-caret,
    .faq-a p {
        animation: none;
    }

    .fcard,
    .scene-card,
    .pbtn,
    .faq-chevron {
        transition: none;
    }

    /* （2026-12-25 19:50）减少动态效果时不跟着鼠标浮动，预览保持静止。 */
    .hero-float {
        transform: none;
    }
}
</style>
