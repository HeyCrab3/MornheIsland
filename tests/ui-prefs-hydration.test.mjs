// Node >= 22.13: node --test tests/*.test.mjs
// Execute production source; replace only framework hooks and external services.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import { effectScope, reactive, watch, nextTick } from 'vue';

const root = process.env.AUDIT_SOURCE_ROOT || path.resolve(import.meta.dirname, '..');

function loadUiPrefs({ isClient, storage = {} }) {
  let source = fs.readFileSync(path.join(root, 'composables/useUiPrefs.ts'), 'utf8');
  source = source
    .replace(/^import\s[\s\S]*?;\s*$/gm, '')
    .replace(/^export /gm, '')
    .replace(/import\.meta\.client/g, isClient ? 'true' : 'false');

  const mountedCbs = [];
  const cssVars = new Map();
  let hasInstance = true;

  const ctx = vm.createContext({
    console,
    effectScope,
    reactive,
    watch,
    getCurrentInstance: () => (hasInstance ? {} : null),
    onMounted: (fn) => mountedCbs.push(fn),
    localStorage: {
      getItem: (k) => (k in storage ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); },
    },
    document: {
      documentElement: {
        style: {
          setProperty: (k, v) => cssVars.set(k, v),
        },
      },
    },
  });

  vm.runInContext(stripTypeScriptTypes(source) + '\nglobalThis.__useUiPrefs = useUiPrefs;', ctx, {
    filename: 'composables/useUiPrefs.ts',
  });

  return {
    useUiPrefs: ctx.__useUiPrefs,
    flushMounted() {
      hasInstance = false;
      while (mountedCbs.length) mountedCbs.shift()();
    },
    cssVars,
  };
}

test('defers localStorage load until onMounted to avoid SSR hydration mismatch', async () => {
  const saved = JSON.stringify({
    wallpaper: 'data:image/jpeg;base64,abc',
    blur: 12,
    opacity: 0.75,
    liquid: true,
  });

  // 1. Server render defaults
  const ssr = loadUiPrefs({ isClient: false, storage: { 'mi-ui-prefs-v1': saved } });
  const ssrState = ssr.useUiPrefs();
  assert.equal(ssrState.prefs.wallpaper, null);
  assert.equal(ssrState.prefs.liquid, false);

  // 2. Client setup (before hydration completes) must match SSR defaults
  const client = loadUiPrefs({ isClient: true, storage: { 'mi-ui-prefs-v1': saved } });
  const clientState = client.useUiPrefs();
  assert.equal(clientState.prefs.wallpaper, null);
  assert.equal(clientState.prefs.liquid, false);
  assert.equal(client.cssVars.size, 0);

  // 3. After hydration (onMounted), saved prefs & CSS variables are applied reactively
  client.flushMounted();
  await nextTick();
  assert.equal(clientState.prefs.wallpaper, 'data:image/jpeg;base64,abc');
  assert.equal(clientState.prefs.blur, 12);
  assert.equal(clientState.prefs.opacity, 0.75);
  assert.equal(clientState.prefs.liquid, true);
  assert.equal(client.cssVars.get('--mi-liquid-extra'), '12px');
  assert.equal(client.cssVars.get('--mi-liquid-sat'), '220%');
});

test('registers deep watch only once across multiple useUiPrefs calls', async () => {
  const storage = {};
  const client = loadUiPrefs({ isClient: true, storage });
  const a = client.useUiPrefs();
  const b = client.useUiPrefs();
  client.flushMounted();

  let setCount = 0;
  const origSet = client.cssVars.set.bind(client.cssVars);
  client.cssVars.set = (k, v) => {
    if (k === '--mi-liquid-extra') setCount++;
    return origSet(k, v);
  };

  a.prefs.wallpaper = 'data:image/jpeg;base64,xyz';
  b.prefs.liquid = true;
  await nextTick();
  assert.equal(setCount, 1);
});
