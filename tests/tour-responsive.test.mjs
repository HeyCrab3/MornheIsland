// Node >= 22.13: node --test tests/*.test.mjs
// Execute production source; replace only framework hooks and external services.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import { ref, reactive, computed, watch } from 'vue';

const root = process.env.AUDIT_SOURCE_ROOT || path.resolve(import.meta.dirname, '..');

function loadUseTour() {
  let source = fs.readFileSync(path.join(root, 'composables/useTour.ts'), 'utf8');
  source = source
    .replace(/^import\s[\s\S]*?;\s*$/gm, '')
    .replace(/\bexport\s+(?=(?:const|function|type|interface)\b)/g, '');
  const ctx = vm.createContext({
    console,
    setTimeout: () => 0,
    computed,
    readonly: (x) => x,
    ref,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  });
  vm.runInContext(stripTypeScriptTypes(source) + '\nglobalThis.__exports = { TOURS, useTour };', ctx, {
    filename: 'composables/useTour.ts',
  });
  return ctx.__exports;
}

function loadTourRunner({ width, height, elements = {}, routePath = '/' }) {
  const { TOURS, useTour } = loadUseTour();
  let source = fs.readFileSync(path.join(root, 'components/TourRunner.vue'), 'utf8');
  source = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  source = source.replace(/^import\s[\s\S]*?;\s*$/gm, '');

  const vw = ref(width);
  const vh = ref(height);

  class FakeDOMRect {
    constructor(x = 0, y = 0, w = 0, h = 0) {
      this.x = x; this.y = y; this.left = x; this.top = y;
      this.width = w; this.height = h;
      this.right = x + w; this.bottom = y + h;
    }
  }

  const ctx = vm.createContext({
    console,
    setTimeout: () => 0,
    computed,
    nextTick: async () => {},
    watch,
    DOMRect: FakeDOMRect,
    useWindowSize: () => ({ width: vw, height: vh }),
    useRoute: () => ({ path: routePath }),
    navigateTo: async () => {},
    useTour,
    TOURS,
    window: {
      innerWidth: width,
      innerHeight: height,
      getComputedStyle: (el) => el.__style || { display: 'block', visibility: 'visible' },
      addEventListener() {},
    },
    document: {
      documentElement: { clientWidth: width, clientHeight: height },
      querySelector: (sel) => elements[sel] || null,
    },
  });

  vm.runInContext(
    stripTypeScriptTypes(source) +
      '\nglobalThis.__runner = { visibleSteps, resolvePlacement, resolveTarget, startTour };',
    ctx,
    { filename: 'components/TourRunner.vue' },
  );

  return { ...ctx.__runner, vw, vh };
}

test('hides desktopOnly steps like subnav on mobile and maps side placements to bottom', () => {
  const mobile = loadTourRunner({ width: 375, height: 667 });
  mobile.startTour('dashboard', true);
  assert.equal(
    mobile.visibleSteps.value.some((s) => s.target === '[data-tour="subnav"]'),
    false,
  );
  assert.equal(mobile.resolvePlacement('right'), 'bottom');
  assert.equal(mobile.resolvePlacement('left-start'), 'bottom');
  assert.equal(mobile.resolvePlacement('top'), 'top');

  const desktop = loadTourRunner({ width: 1280, height: 800 });
  desktop.startTour('dashboard', true);
  assert.equal(
    desktop.visibleSteps.value.some((s) => s.target === '[data-tour="subnav"]'),
    true,
  );
  assert.equal(desktop.resolvePlacement('right'), 'right');
});

test('returns null for display:none elements instead of anchoring to (0,0)', () => {
  const hiddenEl = {
    __style: { display: 'none', visibility: 'visible' },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }),
  };
  const runner = loadTourRunner({
    width: 375,
    height: 667,
    elements: { '[data-tour="subnav"]': hiddenEl },
  });
  const getter = runner.resolveTarget('[data-tour="subnav"]');
  assert.equal(getter(), null);
});

test('scrolls tall tables to top and clamps bounding rect so tour card stays in viewport', () => {
  let scrollCalls = [];
  let currentRect = { left: 16, top: 700, width: 343, height: 2200, right: 359, bottom: 2900 };
  const tallLogsCard = {
    __style: { display: 'block', visibility: 'visible' },
    scrollIntoView(opts) {
      scrollCalls.push(opts);
      // Simulate scrolling card header into view near topbar
      currentRect = { left: 16, top: 72, width: 343, height: 2200, right: 359, bottom: 2272 };
    },
    getBoundingClientRect: () => currentRect,
  };

  const runner = loadTourRunner({
    width: 375,
    height: 667,
    elements: { '[data-tour="sec-logs"]': tallLogsCard },
  });

  const target = runner.resolveTarget('[data-tour="sec-logs"]')();
  assert.ok(target);
  // First check before scroll: below fold, returns raw rect so el-tour triggers scrollIntoView
  const preScroll = target.getBoundingClientRect();
  assert.equal(preScroll.bottom, 2900);

  target.scrollIntoView({ block: 'center' });
  assert.deepEqual(JSON.parse(JSON.stringify(scrollCalls[0])), { block: 'start', inline: 'nearest' });

  // After scroll: height is clamped to leave >= 260px room at bottom of 667px viewport
  const postScroll = target.getBoundingClientRect();
  assert.equal(postScroll.top, 72);
  assert.ok(667 - postScroll.bottom >= 260);
  assert.ok(postScroll.right <= 375 - 8);
});
