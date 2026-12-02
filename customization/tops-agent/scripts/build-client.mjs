#!/usr/bin/env node
/** Build the out-of-tree presentation plugin without rebuilding Harness. */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const [tokens, desktop, mobile] = await Promise.all([
  readFile(new URL('assets/theme.json', root), 'utf8').then(JSON.parse),
  readFile(new URL('assets/desktop.css', root), 'utf8'),
  readFile(new URL('assets/mobile.css', root), 'utf8'),
]);
const output = `/** Tops Agent 0.1.0: product presentation over the original theme preference. */
window.__ModuleLoader__.load({
  id: '@tops/agent-ui',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const tokens = ${JSON.stringify(tokens)};
    const css = ${JSON.stringify(desktop + '\n' + mobile)};
    function apply(ctx) {
      const assetRoot = new URL('tops-agent/', document.baseURI);
      const markUrl = new URL('tops-mark.svg', assetRoot).href;
      const fontUrl = new URL('manrope.ttf', assetRoot).href;
      const style = document.createElement('style');
      style.dataset.topsAgentStyle = '0.1.0';
      style.textContent = '@font-face {font-family:"Tops Manrope";src:url("' + fontUrl + '") format("truetype");font-weight:200 800;font-style:normal;font-display:swap;}\\n' + css;
      ctx.effect(() => {
        const prior = document.body.getAttribute('data-tops-agent-ui');
        document.body.setAttribute('data-tops-agent-ui', '0.1.0');
        document.head.appendChild(style);
        return () => {
          style.remove();
          if (prior === null) document.body.removeAttribute('data-tops-agent-ui');
          else document.body.setAttribute('data-tops-agent-ui', prior);
        };
      }, 'tops-agent: product stylesheet');
      ctx.effect(() => ctx.theme.overrideTokens('@tops/agent-ui', tokens), 'tops-agent: A/B palettes');
      function Mark({size = 28, className = ''}) {
        return h('span', {
          className: 'tops-agent-mark ' + className,
          'aria-hidden': true,
          style: {width:size, height:size * 42 / 44, maskImage:'url("' + markUrl + '")', WebkitMaskImage:'url("' + markUrl + '")'}
        });
      }
      function Name() { return h('span', {className:'tops-agent-name'}, 'Tops Agent'); }
      ctx.slots.inject('sidebar.brand.mark', () => ctx.slots.inject('sidebar.brand.name', function* () {
        yield ctx.slots.register({name:'sidebar.brand.mark'}, Mark);
        yield ctx.slots.register({name:'sidebar.brand.name'}, Name);
      }));
      ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({name:'conversation.hero.brand.mark'}, Mark));
    }
    return {inject:['theme','slots'], apply};
  }
});
`;
await writeFile(new URL('lib/client.js', root), output);
console.log(JSON.stringify({output:fileURLToPath(new URL('lib/client.js', root)), tokenCount:Object.keys(tokens).length, desktopBytes:desktop.length, mobileBytes:mobile.length}));
