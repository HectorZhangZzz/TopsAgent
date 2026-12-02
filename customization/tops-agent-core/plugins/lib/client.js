window.__ModuleLoader__.load({
  id: '@tops/board-plugins',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const copy = {
      zh: { title: '插件', choose: '上传插件文件', help: '请上传TopsFuture发布的官方插件', working: '正在安装…', empty: '暂无已安装插件', list: '已安装', unavailable: '加载失败', retry: '重试', loadError: '未能读取设备插件', network: '无法连接开发板', done: '已安装', existing: '已安装此版本', large: '文件不能超过 4 MiB', format: '请选择 .topsagent 插件文件' },
      en: { title: 'Plugins', choose: 'Upload plugin file', help: 'Please upload an official plugin released by TopsFuture.', working: 'Installing…', empty: 'No plugins installed', list: 'Installed', unavailable: 'Failed to load', retry: 'Retry', loadError: 'Could not read device plugins', network: 'Could not reach the board', done: 'Installed', existing: 'This version is already installed', large: 'The file exceeds 4 MiB', format: 'Choose a .topsagent plugin file.' }
    };
    const css = `
      .tops-plugins{height:100%;min-width:0;overflow:auto;box-sizing:border-box;color:var(--dsw-alias-label-primary);padding:clamp(20px,4vw,48px);padding-bottom:max(24px,env(safe-area-inset-bottom))}
      .tops-plugins-inner{max-width:640px;margin:0 auto}
      .tops-plugins h1{font-size:clamp(23px,3vw,30px);line-height:1.35;letter-spacing:-.03em;font-weight:650;margin:0}
      .tops-plugins header{display:flex;align-items:center;gap:10px;margin-bottom:28px}
      .tops-plugins p{font-size:14px;line-height:1.6;margin:10px 0;color:var(--dsw-alias-label-secondary)}
      .tops-plugins .upload,.tops-plugins .retry{font:inherit;cursor:pointer}
      .tops-plugins .upload{border:0;background:#3059a4;color:white;border-radius:8px;font-size:14px;font-weight:600;min-height:44px;padding:0 18px}
      .tops-plugins button:focus-visible{outline:2px solid #638cdd;outline-offset:3px}
      .tops-plugins .upload:disabled{opacity:.65;cursor:progress}
      .tops-plugins .retry{color:inherit;border:1px solid currentColor;border-radius:6px;background:transparent;min-height:40px;padding:0 12px}
      .tops-plugins .installed{border-top:1px solid var(--dsw-alias-border-primary, #aab3c14d);margin-top:30px;padding-top:20px}
      .tops-plugins h2{font-size:16px;margin:0 0 10px}
      .tops-plugins ul{padding:0;margin:0;list-style:none}
      .tops-plugins li{display:flex;justify-content:space-between;gap:16px;padding:9px 0;font-size:14px}
      .tops-plugins li span{color:var(--dsw-alias-label-secondary)}
      @media(max-width:767px){.tops-plugins header{margin-bottom:22px}}
    `;
    const endpoint = operation => new URL('api/tops.plugins' + (operation ? '.' + operation : ''), document.baseURI);
    function PanelIcon({ size = 18 }) {
      return h('svg', { width:size, height:size, viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', strokeWidth:1.6, strokeLinejoin:'round', 'aria-hidden':true }, h('path', { d:'M5 4h6a2 2 0 1 1 4 0h4v6a2 2 0 1 1 0 4v5h-5a2 2 0 1 0-4 0H5v-6a2 2 0 0 1 0-4Z' }));
    }
    function Panel({ t }) {
      const file = React.useRef(null);
      const [record, setRecord] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [message, setMessage] = React.useState('');
      const [error, setError] = React.useState(false);
      const [revision, refresh] = React.useReducer(n => n + 1, 0);
      React.useEffect(() => {
        const controller = new AbortController();
        fetch(endpoint(), { signal: controller.signal, credentials:'same-origin', cache:'no-store' })
          .then(async res => { if (!res.ok) throw Error(); return res.json(); })
          .then(data => { if (!controller.signal.aborted) { setRecord(data); setError(false); } })
          .catch(() => { if (!controller.signal.aborted) setError(true); });
        return () => controller.abort();
      }, [revision]);
      async function upload(event) {
        const selected = event.target.files?.[0];
        event.target.value = '';
        if (!selected || busy) return;
        if (!/^[^/\\\u0000-\u001f\u007f]+\.topsagent$/i.test(selected.name)) { setMessage(t('format')); return; }
        if (selected.size > 4 * 1024 * 1024) { setMessage(t('large')); return; }
        setBusy(true);
        setMessage('');
        try {
          const result = await fetch(endpoint('install'), { method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/octet-stream','X-Tops-Plugin-Filename':encodeURIComponent(selected.name)}, body:selected });
          const data = await result.json();
          setMessage(result.ok ? (data.existing ? t('existing') : t('done') + ' · ' + data.installed.label) : data.error);
          if (result.ok) refresh();
        } catch { setMessage(t('network')); }
        finally { setBusy(false); }
      }
      const list = (rows, failed) => rows?.length ? h('ul', null, rows.map(row => h('li', { key:row.id }, row.label, h('span', null, (failed ? t('unavailable') + ' · ' : '') + row.version)))) : null;
      return h('main', { className:'tops-plugins' }, h('div', { className:'tops-plugins-inner' },
        h('header', null, h('h1',null,t('title'))),
        h('input',{ type:'file', accept:'.topsagent', hidden:true, ref:file, onChange:upload }),
        h('button',{ className:'upload', type:'button', disabled:busy, onClick:() => file.current?.click() },busy ? t('working') : t('choose')),
        h('p',null,t('help')), h('p',{ role:'status','aria-live':'polite' },message),
        h('section',{ className:'installed' },h('h2',null,t('list')), error ? h(React.Fragment,null,h('p',{role:'alert'},t('loadError')),h('button',{className:'retry',type:'button',onClick:refresh},t('retry'))) : !record ? null :
          record.installed.length || record.unavailable.length ? h(React.Fragment,null,list(record.installed,false),list(record.unavailable,true)) : h('p',null,t('empty')))
      ));
    }
    function apply(ctx) {
      const ns = 'tops.board.plugins';
      ctx.effect(() => ctx.locale.register(ns, copy), 'Tops plugin translations');
      const t = ctx.locale.bind(ns);
      ctx.effect(() => {
        const style = document.createElement('style');
        style.textContent = css;
        document.head.append(style);
        return () => style.remove();
      }, 'Tops plugin panel styles');
      ctx.slots.inject('main', () => ctx.slots.register({ name:'main', key:'plugins', locale:ns }, Panel));
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name:'sidebar.panellist', id:'plugins', order:0, label:() => t('title'), locale:ns }, PanelIcon));
    }
    return { inject:['slots','locale'], apply };
  }
});
