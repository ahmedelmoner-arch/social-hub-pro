import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Columns2,ExternalLink,Grid2X2,House,Maximize,RefreshCw,Square,X,ZoomIn,ZoomOut,Columns3} from 'lucide-react';
import {accountDestination,prefersSystemBrowser} from '../shared/model.mjs';
import {IconButton} from './ui';
import type {Text} from './ui';
import type {Account,Pane,ViewStatus} from './types';
const hub=window.hub;
export function Browser({accounts,tabs,active,select,close,hidden,suspend,t,report}:{
  accounts:Account[];tabs:string[];active:string;select:(id:string)=>void;close:(id:string)=>void;
  hidden:boolean;suspend:boolean;t:Text;report:(message:string)=>void;
}){
  const root=useRef<HTMLDivElement>(null);
  const [layout,setLayout]=useState(1);
  const [split,setSplit]=useState(50);
  const [statuses,setStatuses]=useState<Record<string,ViewStatus>>({});
  const start=Math.min(Math.max(0,tabs.indexOf(active)-layout+1),Math.max(0,tabs.length-layout));
  const visible=(layout===1?[active]:tabs.slice(start,start+layout)).map(id=>accounts.find(account=>account.id===id)).filter((item):item is Account=>Boolean(item));
  const key=visible.map(item=>item.id+'='+item.url+':'+item.openMode).join('\n');
  useEffect(()=>hub?.onStatus(status=>setStatuses(current=>{
    const last=current[status.id];
    return last?.kind===status.kind&&last.url===status.url?current:{...current,[status.id]:status};
  })),[]);
  useLayoutEffect(()=>{
    function measure(){
      const panes:Pane[]=[];
      if(!hidden) for(const surface of root.current?.querySelectorAll<HTMLElement>('[data-pane]')??[]){
        const rect=surface.getBoundingClientRect();
        const x=Math.max(0,Math.ceil(rect.left));
        const y=Math.max(0,Math.ceil(rect.top));
        const width=Math.min(innerWidth,Math.floor(rect.right))-x;
        const height=Math.min(innerHeight,Math.floor(rect.bottom))-y;
        if(width>0&&height>0) panes.push({id:surface.dataset.pane!,x,y,width,height});
      }
      void hub?.panes(panes).catch(reason=>report(String(reason)));
    }
    measure();
    const observer=new ResizeObserver(measure);
    if(root.current){
      observer.observe(root.current);
      root.current.querySelectorAll('[data-pane]').forEach(element=>observer.observe(element));
    }
    window.addEventListener('resize',measure);
    window.addEventListener('scroll',measure,true);
    return ()=>{
      observer.disconnect();
      window.removeEventListener('resize',measure);
      window.removeEventListener('scroll',measure,true);
    };
  },[hidden,layout,split,key,suspend,report]);
  useLayoutEffect(()=>()=>{void hub?.panes([]).catch(console.error);},[]);
  const controls=[
    ['back',ArrowLeft,t('Back','رجوع')],['forward',ArrowRight,t('Forward','تقدم')],['reload',RefreshCw,t('Reload','إعادة تحميل')],
    ['home',House,t('Home','الرئيسية')],['zoomOut',ZoomOut,t('Zoom out','تصغير')],['zoomIn',ZoomIn,t('Zoom in','تكبير')],
    ['fullscreen',Maximize,t('Full screen','ملء الشاشة')],['external',ExternalLink,t('Open externally','فتح خارجي')]
  ] as const;
  return <div ref={root} className="browser-workspace">
    <div className="browser-tabs"><div className="tabs">{tabs.map(id=><div className={'tab'+(id===active?' active':'')} key={id}>
      <button onClick={()=>select(id)} aria-pressed={active===id}>{accounts.find(item=>item.id===id)?.name}</button>
      <IconButton click={()=>close(id)} label={t('Close tab','إغلاق التبويب')}><X size={15}/></IconButton>
    </div>)}</div><div className="layouts">{[Square,Columns2,Columns3,Grid2X2].map((Icon,index)=><IconButton key={index} label={t('Layout ','تخطيط ')+(index+1)} pressed={layout===index+1}
      click={()=>{setLayout(index+1);setSplit(index===2?34:50);}}><Icon size={18}/></IconButton>)}</div></div>
    {layout>1&&<label className="split">{t('Panel width','عرض اللوحة')}<input type="range" min={22} max={72} value={split} onChange={event=>setSplit(Number(event.target.value))}/></label>}
    <div className={'panes layout-'+visible.length} style={{'--split':split+'%'} as React.CSSProperties}>
      {visible.map(account=><section className="pane" key={account.id} aria-label={account.name}>
        <div className="browser-toolbar"><strong>{account.name}</strong>{controls.map(([action,Icon,label])=><IconButton key={action} label={label} click={()=>void hub?.action(account.id,action).catch(reason=>report(String(reason)))}><Icon size={15}/></IconButton>)}</div>
        <div className="pane-status">{statuses[account.id]?.kind==='external'?t('Sign-in requires the system browser. Use Open externally.','يتطلب تسجيل الدخول متصفح النظام. استخدم زر الفتح الخارجي.'):
          statuses[account.id]?.kind==='failed'?t('Unable to load. Reload or open externally.','تعذر التحميل. أعد المحاولة أو افتح خارجيًا.'):
          statuses[account.id]?.kind==='loading'?t('Loading…','جارٍ التحميل…'):new URL(account.url).hostname}</div>
        {!accountDestination(account)?<div className="empty">{t('Correct the account link before opening it.','صحّح رابط الحساب قبل فتحه.')}</div>:
          prefersSystemBrowser(account)?<div className="empty"><button className="secondary" onClick={()=>void hub?.action(account.id,'external').catch(reason=>report(String(reason)))}>{t('Open externally','فتح خارجي')}</button></div>:
          <div className="surface" data-pane={account.id}/>}
      </section>)}
    </div>
  </div>;
}
