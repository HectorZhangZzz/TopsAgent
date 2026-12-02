window.__ModuleLoader__.load({
  id: '@tops/performance',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const categories = ['cpu', 'memory', 'npu', 'media', 'network', 'storage'];
    const engines = ['decode', 'h264', 'jpeg', 'post', 'independent'];
    const text = {
      zh: { title:'性能监视器', description:'查看开发板资源占用与实时吞吐', cpu:'CPU', memory:'内存', npu:'NPU', media:'媒体处理器', network:'网络', storage:'存储',
        live:'每秒更新', pause:'暂停', resume:'继续', paused:'已暂停', waiting:'正在采样', error:'连接中断，正在重试', trend:'最近 60 秒', now:'现在',
        usage:'利用率', used:'已用', available:'可用', total:'总量', swap:'交换空间', temperature:'温度', frequency:'CPU 0 频率', core:'核心',
        decode:'视频解码', h264:'H.264 编码', jpeg:'JPEG 编码', post:'解码后处理', independent:'独立后处理', reports:'条上报', idle:'无帧率上报',
        rx:'接收', tx:'发送', read:'读取', write:'写入', disk:'系统盘', unavailable:'无数据', unitRate:'吞吐量', allCores:'整机', interface:'网卡', root:'根分区', engine:'媒体引擎', avg:'核心平均', traffic:'收发合计', io:'读写合计' },
      en: { title:'Performance monitor', description:'View board utilization and live throughput', cpu:'CPU', memory:'Memory', npu:'NPU', media:'Media processor', network:'Network', storage:'Storage',
        live:'Every second', pause:'Pause', resume:'Resume', paused:'Paused', waiting:'Sampling', error:'Disconnected · retrying', trend:'Last 60 s', now:'Now',
        usage:'Utilization', used:'Used', available:'Available', total:'Total', swap:'Swap used', temperature:'Temperature', frequency:'CPU 0 clock', core:'Core',
        decode:'Video decode', h264:'H.264 encode', jpeg:'JPEG encode', post:'Decoder post-process', independent:'Independent post-process', reports:'reports', idle:'No FPS reported',
        rx:'Receive', tx:'Send', read:'Read', write:'Write', disk:'System disk', unavailable:'Unavailable', unitRate:'Throughput', allCores:'Overall', interface:'Network interface', root:'Root volume', engine:'Media engine', avg:'Core average', traffic:'Receive + send', io:'Read + write' },
    };
    const css = `
    .tp-monitor{box-sizing:border-box;container-type:inline-size;height:100%;width:100%;min-width:0;overflow:auto;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);--muted:var(--dsw-alias-label-secondary);--line:color-mix(in srgb,var(--muted) 24%,transparent);--blue:var(--dsw-alias-brand-primary);--second:#469590;font-variant-numeric:tabular-nums}
    .tp-monitor *{box-sizing:border-box}
    .tp-monitor .tp-wrap{max-width:980px;margin:auto;padding:clamp(13px,4cqw,32px)}
    .tp-head,.tp-heading,.tp-meta,.tp-row,.tp-axis,.tp-legend,.tp-state{display:flex;align-items:center;gap:9px}
    .tp-head,.tp-heading,.tp-row,.tp-axis{justify-content:space-between}
    .tp-head{margin-bottom:18px;flex-wrap:wrap}.tp-head h2,.tp-heading h3{margin:0;line-height:1.35;letter-spacing:-.025em}.tp-head h2{font-size:clamp(21px,4.5cqw,28px);font-weight:650}
    .tp-meta,.tp-axis,.tp-legend,.tp-state{font-size:12px;color:var(--muted)}.tp-state i{width:6px;height:6px;border-radius:50%;background:var(--second)}.tp-state[data-stopped=true] i{background:var(--muted)}
    .tp-monitor button,.tp-monitor select{font:inherit;color:inherit}.tp-monitor button{cursor:pointer}.tp-monitor button:focus-visible,.tp-monitor select:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
    .tp-meta button,.tp-heading select{border:1px solid var(--line);border-radius:6px;background:var(--dsw-alias-bg-layer-1);padding:5px 9px;font-size:12px;min-height:30px}
    .tp-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.tp-grid button{display:grid;gap:5px;align-content:center;text-align:left;border:1px solid var(--line);border-radius:8px;background:var(--dsw-alias-bg-layer-1);padding:10px 12px;min-height:63px;min-width:0}
    .tp-grid button[aria-pressed=true]{border-color:var(--blue);background:color-mix(in srgb,var(--blue) 7%,var(--dsw-alias-bg-base))}
    .tp-grid .tp-name{font-size:12px;color:var(--muted);font-weight:550}.tp-grid strong{font-size:clamp(14px,2.8cqw,20px);line-height:1.2;white-space:nowrap;font-weight:620}
    .tp-sub{font-size:11px;color:var(--muted);line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .tp-detail{margin-top:23px}.tp-heading h3{font-size:18px}.tp-heading select{max-width:55%}
    .tp-legend{margin:8px 0;min-height:16px;flex-wrap:wrap}.tp-legend span{display:inline-flex;align-items:center;gap:5px}.tp-legend i{width:14px;border-top:2px solid}
    .tp-chart{display:grid;grid-template-columns:minmax(0,1fr) max-content;column-gap:7px;align-items:stretch}.tp-chart svg{display:block;width:100%;height:clamp(105px,24cqw,174px);background:color-mix(in srgb,var(--blue) 2%,var(--dsw-alias-bg-base));border:1px solid var(--line);border-radius:4px}.tp-scale{display:flex;flex-direction:column;justify-content:space-between;color:var(--muted);font-size:10px}
    .tp-axis{margin:4px 0 15px}.tp-row{min-height:34px;border-top:1px solid var(--line);font-size:13px}.tp-row span:first-child{color:var(--muted)}.tp-row strong{font-weight:550;text-align:right}
    .tp-cores{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px 12px;margin:14px 0}.tp-cores small{color:var(--muted);display:block;font-size:11px}.tp-cores b{font-size:13px;font-weight:550}.tp-track{height:3px;background:var(--line);margin:4px 0;border-radius:2px}.tp-track i{display:block;height:100%;background:var(--blue)}
    .tp-note{font-size:13px;color:var(--muted);margin:14px 0}.tp-monitor [role=alert]{color:var(--dsw-alias-label-primary)}
    @container (max-width:380px){.tp-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.tp-cores{grid-template-columns:repeat(2,minmax(0,1fr))}.tp-grid button{min-height:54px}.tp-wrap{padding:12px}}
    `;
    function icon({size=24}) {
      return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none','aria-hidden':true,stroke:'var(--dsw-alias-brand-primary)',strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round'},
        h('rect',{x:2.5,y:4,width:19,height:14,rx:2.5}),h('path',{d:'M5 12h3l2-4 3 7 2-4h4M9 21h6M12 18v3'}));
    }
    const finite = Number.isFinite;
    const number = n => finite(n) ? Number(n.toFixed(1)).toString() : '—';
    const withUnit = (n, unit) => finite(n) ? number(n) + unit : '—';
    function size(n, rate=false) {
      if (!finite(n)) return '—';
      const units=['B','KiB','MiB','GiB','TiB'];
      let i=0;
      while(n>=1024 && i<units.length-1){n/=1024;i++;}
      return number(n)+' '+units[i]+(rate?'/s':'');
    }
    function sum(values) {
      return values.length && values.every(finite) ? values.reduce((a,b)=>a+b,0) : null;
    }
    function resources(data, engine) {
      const cpu=data?.cpu, mem=data?.memory, cores=data?.npu.cores ?? [], links=data?.network ?? [], disk=data?.storage;
      const avg=sum(cores.map(x=>x.percent));
      return {
        cpu:[cpu?.percent], memory:[mem?.total ? 100*mem.used/mem.total : null],
        npu:[finite(avg) ? avg/cores.length : null], media:[data?.media[engine]?.fps],
        network:['rx','tx'].map(key=>sum(links.map(x=>x[key]))), storage:[disk?.read,disk?.write],
      };
    }
    function summary(key, values) {
      if(key==='storage' || key==='network') return size(sum(values),true);
      return withUnit(values[0],key==='media'?' FPS':'%');
    }
    function useSamples(ref, paused) {
      const [samples,setSamples]=React.useState([]);
      const [error,setError]=React.useState(false);
      React.useEffect(()=>{
        if(paused)return;
        let visible=false,disposed=false,timer,request;
        function stop(){clearTimeout(timer);request?.abort();request=null;}
        async function poll(){
          if(disposed||!visible||document.hidden||request)return;
          const current=new AbortController();request=current;
          const deadline=setTimeout(()=>current.abort(),8000);
          try{
            const response=await fetch(new URL('api/tops.performance',document.baseURI),{signal:current.signal,credentials:'same-origin',cache:'no-store'});
            if(!response.ok)throw Error('unavailable');
            const data=await response.json();
            if(!finite(data.stamp))throw Error('invalid');
            if(request!==current)return;
            setError(false);
            setSamples(rows=>{
              const tail=rows.at(-1);
              if(tail?.stamp===data.stamp)return rows;
              const recent=tail && data.stamp>=tail.stamp ? rows.filter(row=>row.stamp>data.stamp-60000) : [];
              return [...recent,data].slice(-62);
            });
          } catch { if(request===current)setError(true); }
          finally{
            clearTimeout(deadline);
            if(request===current){request=null;timer=setTimeout(poll,1000);}
          }
        }
        function sync(){if(visible&&!document.hidden){if(!request){clearTimeout(timer);poll();}}else stop();}
        const observer=new IntersectionObserver(entries=>{visible=entries.at(-1).isIntersecting;sync();});
        observer.observe(ref.current);document.addEventListener('visibilitychange',sync);
        return ()=>{disposed=true;stop();observer.disconnect();document.removeEventListener('visibilitychange',sync);};
      },[ref,paused]);
      return {samples,error};
    }
    function chart(samples, series, labels, type, t) {
      const end=samples.at(-1)?.stamp ?? 0;
      const values=samples.map(d=>({stamp:d.stamp, y:series(d)}));
      const max=Math.max(1,...values.flatMap(p=>p.y).filter(finite));
      const height= type==='percent' ? 100 : Math.ceil(max);
      const fmt=v=>type==='bytes'?size(v,true):withUnit(v,type==='fps'?' FPS':'%');
      const colors=['var(--blue)','var(--second)'];
      return h(React.Fragment,null,
        h('div',{className:'tp-legend'},labels.map((label,i)=>h('span',{key:label},h('i',{style:{color:colors[i%2]}}),label))),
        h('div',{className:'tp-chart'},h('svg',{viewBox:'0 0 400 120',preserveAspectRatio:'none',role:'img','aria-label':labels.join(' / ')+' · '+t('trend')},
          [30,60,90].map(y=>h('line',{key:y,x1:0,x2:400,y1:y,y2:y,stroke:'var(--line)',strokeWidth:0.6})),
          labels.map((label,i)=>{
            let path='',prev;
            for(const p of values){
              const v=p.y[i];
              if(!finite(v)){prev=undefined;continue;}
              const x=398+(p.stamp-end)*396/60000,y=118-Math.min(v/height,1)*116;
              path+=(prev && p.stamp-prev.stamp<3000?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)+' ';
              prev={stamp:p.stamp,x,y};
            }
            return h('g',{key:label},h('path',{d:path,fill:'none',stroke:colors[i%2],strokeWidth:2,vectorEffect:'non-scaling-stroke'}),
              prev&&h('circle',{cx:prev.x,cy:prev.y,r:2,fill:colors[i%2]}));
          })),h('div',{className:'tp-scale'},h('span',null,fmt(height)),h('span',null,'0'))),
        h('div',{className:'tp-axis'},h('span',null,t('trend')),h('span',null,t('now'))));
    }
    function Dashboard({t}) {
      const element=React.useRef(null);
      const [kind,select]=React.useState('cpu'),[selectedEngine,pick]=React.useState(null),[paused,pause]=React.useState(false);
      const {samples,error}=useSamples(element,paused),d=samples.at(-1);
      const engine=selectedEngine ?? engines.find(key=>d?.media[key]?.reports>0) ?? 'decode';
      const captions={cpu:t('allCores'),memory:t('used'),npu:t('avg'),media:t(engine),network:t('traffic'),storage:t('io')};
      const value=resources(d,engine), row=(label,content)=>h('div',{className:'tp-row',key:label},h('span',null,label),h('strong',null,content));
      const perCore=(cores)=>h('div',{className:'tp-cores'},cores.map((core,i)=>h('div',{key:core.id??core.name},h('small',null,t('core')+' '+(core.id??core.name?.replace('cpu','')??i)),
        h('div',{className:'tp-track'},h('i',{style:{width:(core.percent??0)+'%'}})),h('b',null,withUnit(core.percent,'%')))));
      const legend={cpu:[t('allCores')],memory:[t('used')],npu:(d?.npu.cores??[]).map(c=>t('core')+' '+c.id),media:[t(engine)],network:[t('rx'),t('tx')],storage:[t('read'),t('write')]};
      let detail=[];
      if(d)switch(kind){
        case 'cpu':detail=[perCore(d.cpu.cores),row(t('frequency'),withUnit(d.cpu.mhz,' MHz')),row(t('temperature'),withUnit(d.cpu.temperature,' °C'))];break;
        case 'memory':detail=[row(t('used'),size(d.memory?.used)),row(t('available'),size(d.memory?.available)),row(t('total'),size(d.memory?.total)),row(t('swap'),size(d.memory?.swapUsed))];break;
        case 'npu':detail=[perCore(d.npu.cores)];break;
        case 'media':detail=engines.map(key=>{const s=d.media[key];return row(t(key),!s?t('unavailable'):s.reports ? number(s.fps)+' FPS · '+s.reports+' '+t('reports'):t('idle'));});break;
        case 'network':detail=[row(t('rx'),size(value.network[0],true)),row(t('tx'),size(value.network[1],true)),...(d.network??[]).map(n=>row(n.name,'↓ '+size(n.rx,true)+'   ↑ '+size(n.tx,true)))];break;
        case 'storage':detail=[row(t('disk'),d.storage.device??'—'),row(t('read'),size(d.storage.read,true)),row(t('write'),size(d.storage.write,true)),row(t('root')+' · '+t('used'),size(d.storage.used)+' / '+size(d.storage.total)),row(t('available'),size(d.storage.available))];break;
      }
      const series=s=>kind==='npu'? (d?.npu.cores??[]).map(c=>s.npu.cores.find(item=>item.id===c.id)?.percent):resources(s,engine)[kind];
      const first=!d||(!finite(value[kind][0])&&samples.length<2);
      const state=paused?'paused':error?'error':!d?'waiting':'live';
      return h('section',{ref:element,className:'tp-monitor','aria-label':t('title')},h('div',{className:'tp-wrap'},
        h('header',{className:'tp-head'},h('h2',null,t('title')),h('div',{className:'tp-meta'},h('span',{className:'tp-state','data-stopped':paused||error},h('i'),t(state)),h('button',{type:'button',onClick:()=>pause(!paused)},t(paused?'resume':'pause')))),
        h('div',{className:'tp-grid'},categories.map(key=>h('button',{key,type:'button','aria-pressed':kind===key,onClick:()=>select(key)},h('span',{className:'tp-name'},t(key)),h('strong',null,summary(key,value[key])),h('span',{className:'tp-sub'},captions[key])))),
        h('section',{className:'tp-detail'},h('div',{className:'tp-heading'},h('h3',null,t(kind)),kind==='media'&&h('select',{value:engine,'aria-label':t('engine'),onChange:e=>pick(e.target.value)},engines.map(k=>h('option',{key:k,value:k},t(k))))),
          chart(samples,series,legend[kind],kind==='media'?'fps':['network','storage'].includes(kind)?'bytes':'percent',t),
          !finite(value[kind][0])&&h('p',{className:'tp-note'},t(kind==='media'&&d?.media[engine]?.reports===0?'idle':first?'waiting':'unavailable')),
          ...detail)));
    }
    function apply(ctx) {
      const id='@tops/performance',ns='tops.performance';
      ctx.effect(()=>ctx.locale.register(ns,text),'Performance copy');
      const t=ctx.locale.bind(ns);
      ctx.effect(()=>ctx.sidebarRightTabs.register({id,kind:'performance',priority:'builtin',title:()=>t('title'),
        guide:[{id:'monitor',order:30,title:()=>t('title'),description:()=>t('description'),icon}]}),'Performance tab');
      ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register({name:'sidebar.right.pane.tab',key:id,locale:ns},Dashboard));
      ctx.effect(()=>{const style=document.createElement('style');style.textContent=css;document.head.append(style);return ()=>style.remove();},'Performance styles');
    }
    return {inject:['sidebarRightTabs','slots','locale'],apply};
  }
});
