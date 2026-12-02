import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

async function mount() {
  const code = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8');
  const attributes = new Map();
  const styles = [];
  const disposers = [];
  const slots = new Map();
  let plugin, applied, removed = false;
  const document = {
    baseURI: 'https://example.com/prefix/',
    body: {
      getAttribute: name => attributes.get(name) ?? null,
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: name => attributes.delete(name),
    },
    head: { appendChild: style => styles.push(style) },
    createElement: () => ({ dataset: {}, textContent: '', remove() { styles.splice(styles.indexOf(this), 1); } }),
  };
  vm.runInNewContext(code, {
    URL, document,
    window: { __ModuleLoader__: { load(spec) {
      assert.equal(spec.id, '@tops/agent-ui');
      plugin = spec.factory(name => {
        assert.equal(name, 'react');
        return {createElement: (tag, props, ...children) => ({tag, props, children})};
      });
    } } },
  });
  const ctx = {
    effect(register) { disposers.push(register()); },
    theme: { overrideTokens(source, tokens) { applied = {source, tokens}; return () => { removed = true; }; } },
    slots: {
      inject(name, register) { const result = register(); if (result?.[Symbol.iterator]) for (const ignored of result) void ignored; },
      register({name}, component) { slots.set(name, component); return () => slots.delete(name); },
    },
  };
  plugin.apply(ctx);
  return {applied, slots, styles, attributes, dispose() { for (const dispose of disposers.reverse()) dispose(); }, get removed() { return removed; }};
}

function contrast(a, b) {
  const luminance = hex => {
    const c = [1,3,5].map(n => parseInt(hex.slice(n,n+2),16)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
    return .2126*c[0]+.7152*c[1]+.0722*c[2];
  };
  const x=luminance(a), y=luminance(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}

test('keeps paired themes readable and does not replace the persisted preference', async () => {
  const s = await mount();
  assert.equal(s.applied.source, '@tops/agent-ui');
  for (const pair of Object.values(s.applied.tokens)) assert.ok(typeof pair.light === 'string' && typeof pair.dark === 'string');
  for (const mode of ['light','dark']) {
    assert.ok(contrast(s.applied.tokens['--dsw-alias-label-primary'][mode], s.applied.tokens['--dsw-alias-bg-base'][mode]) >= 7);
    assert.ok(contrast(s.applied.tokens['--dsw-alias-label-primary-foreground'][mode], s.applied.tokens['--dsw-alias-button-primary-fill'][mode]) >= 4.5);
    assert.ok(contrast(s.applied.tokens['--dsw-alias-label-secondary'][mode], s.applied.tokens['--dsw-alias-bg-base'][mode]) >= 4.5);
  }
  assert.equal(s.slots.get('sidebar.brand.name')().children[0], 'Tops Agent');
  const mark = s.slots.get('conversation.hero.brand.mark')({size:44});
  assert.equal(mark.props.style.height, 42);
  assert.match(mark.props.style.maskImage, /https:\/\/example.com\/prefix\/tops-agent\/tops-mark.svg/);
});

test('unloading the product skin restores stylesheet and theme ownership', async () => {
  const s = await mount();
  assert.equal(s.styles.length, 1);
  assert.equal(s.attributes.get('data-tops-agent-ui'), '0.1.0');
  s.dispose();
  assert.equal(s.styles.length, 0);
  assert.equal(s.attributes.has('data-tops-agent-ui'), false);
  assert.equal(s.removed, true);
});
