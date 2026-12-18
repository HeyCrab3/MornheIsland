// Node >= 22.13: node --test tests/*.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHydrationRenderer, defineComponent, h } from 'vue';

const root = process.env.AUDIT_SOURCE_ROOT || path.resolve(import.meta.dirname, '..');

function extractRootTag(file) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  const tpl = src.match(/<template>([\s\S]*?)<\/template>/)?.[1] || '';
  const cleaned = tpl.replace(/<!--[\s\S]*?-->/g, '').trim();
  return cleaned.match(/^<([a-zA-Z0-9-]+)/)?.[1]?.toLowerCase();
}

test('login layout and suspended page do not share a <div> root tag with default layout', () => {
  assert.equal(extractRootTag('layouts/login.vue'), 'main');
  assert.equal(extractRootTag('pages/suspended.vue'), 'main');
});

test('Vue hydration replaces stale default-layout <div> when mounting <main class="login-bg">', () => {
  // Minimal DOM mock implementing the subset used by Vue createHydrationRenderer
  const makeNode = (nodeType, tagName = '') => {
    const node = {
      nodeType,
      tagName: tagName.toUpperCase(),
      namespaceURI: 'http://www.w3.org/1999/xhtml',
      childNodes: [],
      parentNode: null,
      attrs: new Map(),
      style: {},
      hasChildNodes() { return this.childNodes.length > 0; },
      get firstChild() { return this.childNodes[0] || null; },
      get nextSibling() {
        if (!this.parentNode) return null;
        const idx = this.parentNode.childNodes.indexOf(this);
        return this.parentNode.childNodes[idx + 1] || null;
      },
      getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
      setAttribute(k, v) { this.attrs.set(k, String(v)); },
      hasAttribute(k) { return this.attrs.has(k); },
      removeAttribute(k) { this.attrs.delete(k); },
      appendChild(c) {
        c.parentNode = this;
        this.childNodes.push(c);
        return c;
      },
      insertBefore(c, ref) {
        c.parentNode = this;
        if (!ref) return this.appendChild(c);
        const idx = this.childNodes.indexOf(ref);
        if (idx === -1) return this.appendChild(c);
        this.childNodes.splice(idx, 0, c);
        return c;
      },
      removeChild(c) {
        const idx = this.childNodes.indexOf(c);
        if (idx !== -1) this.childNodes.splice(idx, 1);
        c.parentNode = null;
        return c;
      },
    };
    return node;
  };

  const container = makeNode(1, 'div');
  const staleDefaultDiv = makeNode(1, 'div');
  staleDefaultDiv.setAttribute('class', 'h-full');
  staleDefaultDiv.setAttribute('style', 'position:relative;');
  staleDefaultDiv.appendChild(makeNode(1, 'div'));
  container.appendChild(staleDefaultDiv);

  const { hydrate } = createHydrationRenderer({
    patchProp(el, key, _prev, next) {
      if (next == null) el.removeAttribute(key);
      else el.setAttribute(key, next);
    },
    insert(el, parent, anchor) { parent.insertBefore(el, anchor); },
    remove(el) { el.parentNode?.removeChild(el); },
    createElement: (tag) => makeNode(1, tag),
    createText: (t) => ({ ...makeNode(3), data: t }),
    createComment: (t) => ({ ...makeNode(8), data: t }),
    setText() {},
    setElementText() {},
    parentNode: (el) => el.parentNode,
    nextSibling: (el) => el.nextSibling,
    setScopeId(el, id) { el.setAttribute(id, ''); },
  });

  const LoginLayout = Object.assign(
    defineComponent({
      render: () => h('main', { class: 'login-bg' }, [h('div', { class: 'login-wrapper' })]),
    }),
    { __scopeId: 'data-v-947712a9' },
  );

  hydrate(h(LoginLayout), container);
  const mountedRoot = container.firstChild;
  assert.equal(mountedRoot.tagName, 'MAIN');
  assert.equal(mountedRoot.getAttribute('class'), 'login-bg');
  assert.equal(mountedRoot.hasAttribute('data-v-947712a9'), true);
  assert.equal(mountedRoot.firstChild.getAttribute('class'), 'login-wrapper');
  assert.equal(mountedRoot.firstChild.hasAttribute('data-v-947712a9'), true);
});
