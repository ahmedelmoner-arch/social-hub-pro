import {useEffect,useRef,useState} from 'react';
import {Bell,ChevronRight,CircleHelp,Clapperboard,Globe2,LayoutDashboard,UsersRound,Network,Moon,PanelLeftClose,PanelLeftOpen,Plus,Search,Settings2,ShieldCheck,Star,Sun,X} from 'lucide-react';
import {accountDestination,initialState,platforms,prefersSystemBrowser,stateSchema} from '../shared/model.mjs';
import type {Account,Notice,State} from './types';
import {IconButton,Modal} from './ui';
import type {Text} from './ui';
import {AccountEditor,Accounts,newAccount} from './accounts';
import {Overview} from './overview';
import {Browser} from './browser';
import {Content} from './content';
import {Settings} from './settings';
import type {ManagedWorkspace,OwnerWorkspace} from './cloud';
import {formattedSchedule,notifySchedule} from './scheduling';
import {publicationStatus} from '../shared/publication.mjs';

type Page='overview'|'accounts'|'favorites'|'content'|'settings'|'browser'|'admin';
const pages={
  overview:[LayoutDashboard,'Overview','نظرة عامة'],accounts:[UsersRound,'All accounts','كل الحسابات'],
  favorites:[Star,'Favorites','المفضلة'],content:[Clapperboard,'Content studio','استوديو المحتوى'],
  settings:[Settings2,'Settings','الإعدادات'],browser:[Globe2,'Browser','المتصفح'],
  admin:[ShieldCheck,'Administration','لوحة الإدارة']
} as const;
const hub=window.hub;
const storageKey='social-hub-workspace-v1';

export function App({managed,owner}:{managed?:ManagedWorkspace;owner?:OwnerWorkspace}={}){
  const [state,setState]=useState<State>(initialState);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const busyRef=useRef(false);
  const [page,setPage]=useState<Page>(()=>new URLSearchParams(location.search).get('studio')==='1'?'content':owner?'admin':'overview');
  const previous=useRef<Page>('overview');
  const [collapsed,setCollapsed]=useState(false);
  const [query,setQuery]=useState('');
  const [group,setGroup]=useState('');
  const [editor,setEditor]=useState<Account|null>(null);
  const [modal,setModal]=useState<'notice'|'help'|null>(null);
  const [message,setMessage]=useState('');
  const [tabs,setTabs]=useState<string[]>([]);
  const [active,setActive]=useState('');
  const [notices,setNotices]=useState<Notice[]>([]);
  const [unread,setUnread]=useState(0);
  const [requestedDraft,setRequestedDraft]=useState<string|null>(null);
  const search=useRef<HTMLInputElement>(null);
  const {accounts,settings}=state;
  const t:Text=(en,ar)=>settings.language==='ar'?ar:en;
  const groups=[...new Set(accounts.map(item=>item.group).filter(Boolean))];
  const title=(key:Page)=>t(pages[key][1],pages[key][2]);
  const workspaceKey=owner?storageKey+'-owner-'+owner.userId:storageKey;

  useEffect(()=>{
    async function load(){
      try {
        const saved=managed?await managed.read():hub?await hub.read():JSON.parse(localStorage.getItem(workspaceKey)??'null');
        const current=saved?stateSchema.parse(saved):
          managed||owner?{...initialState,settings:{...initialState.settings,language:'ar' as const}}:initialState;
        if(owner){
          const workspace=await owner.readWorkspace(current);
          if(current.accounts.length||current.content.length){
            localStorage.setItem(workspaceKey,JSON.stringify({...current,accounts:[],content:[]}));
          }
          setState({...current,...workspace});
        }else setState(current);
        setReady(true);
      } catch(reason){setMessage(String(reason));}
    }
    void load();
    return hub?.onNotice(notice=>{setNotices(items=>[notice,...items].slice(0,100));setUnread(count=>count+1);});
  },[]);
  useEffect(()=>{
    document.documentElement.lang=settings.language;
    document.documentElement.dir=settings.language==='ar'?'rtl':'ltr';
    document.documentElement.dataset.theme=settings.theme;
  },[settings.language,settings.theme]);
  useEffect(()=>{
    function key(event:KeyboardEvent){
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();search.current?.focus();}
    }
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[]);
  useEffect(()=>{
    if(!message)return;
    const timer=setTimeout(()=>setMessage(''),5500);
    return ()=>clearTimeout(timer);
  },[message]);
  useEffect(()=>{
    if(!ready)return;
    const url=new URL(window.location.href);
    const id=url.searchParams.get('draft');
    if(!id)return;
    url.searchParams.delete('draft');
    window.history.replaceState(null,'',url);
    openNoticeDraft(id);
  },[ready]);
  function openNoticeDraft(id:string){
    if(!state.content.some(item=>item.kind==='draft'&&item.id===id)){
      setMessage(t('This draft is unavailable in your workspace.','المسودة دي غير متاحة في مساحة عملك.'));
      return;
    }
    setModal(null);
    setRequestedDraft(id);
    setPage('content');
  }
  useEffect(()=>{
    if(!ready)return;
    const key='social-hub-reminders-'+(managed?.userId??owner?.userId??'local');
    const seen=new Set<string>();
    function check(){
      try{
        const stored:unknown=JSON.parse(localStorage.getItem(key)??'[]');
        if(Array.isArray(stored))for(const id of stored)if(typeof id==='string')seen.add(id);
      }catch{/* reminders still work during this session */}
      const now=Date.now();
      const due:Notice[]=[];
      for(const item of state.content){
        if(item.kind!=='draft'||!item.scheduledAt||!['scheduled','due'].includes(publicationStatus(item,now)))continue;
        const scheduled=Date.parse(item.scheduledAt);
        const remind=item.remindMinutes??15;
        const id=item.id+':'+item.scheduledAt+':'+remind;
        if(seen.has(id)||now<scheduled-remind*60000||now>scheduled+86400000)continue;
        seen.add(id);
        const title=settings.language==='ar'?'تذكير بالنشر':'Publishing reminder';
        const body=item.title+' · '+formattedSchedule(item,settings.language);
        due.push({id,draftId:item.id,account:'Social Hub Pro',title,body,at:now});
        if(!settings.focus)void notifySchedule(title,body,item.id).catch(()=>{});
      }
      if(!due.length)return;
      try{localStorage.setItem(key,JSON.stringify([...seen].slice(-300)));}catch{/* already shown in this session */}
      setNotices(current=>[...due,...current].slice(0,100));
      setUnread(count=>count+due.length);
      setMessage(due[0].title+' · '+due[0].body);
    }
    check();
    const timer=window.setInterval(check,30000);
    window.addEventListener('focus',check);
    document.addEventListener('visibilitychange',check);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener('focus',check);
      document.removeEventListener('visibilitychange',check);
    };
  },[ready,state.content,settings.language,settings.focus,managed?.userId,owner?.userId]);

  async function change(next:State|(()=>Promise<State>)){
    if(!ready||busyRef.current)return false;
    busyRef.current=true;
    setBusy(true);
    try {
      if(typeof next==='function')setState(await next());
      else {
        const parsed=stateSchema.parse(next);
        if(managed)await managed.save(parsed);
        else if(hub)await hub.save(parsed);
        else {
          if(owner&&(JSON.stringify(parsed.content)!==JSON.stringify(state.content)||
            JSON.stringify(parsed.accounts)!==JSON.stringify(state.accounts))){
            await owner.saveWorkspace({accounts:parsed.accounts,content:parsed.content});
          }
          localStorage.setItem(workspaceKey,JSON.stringify(owner?{...parsed,accounts:[],content:[]}:parsed));
        }
        setState(parsed);
      }
      return true;
    } catch(reason){setMessage(String(reason));return false;}
    finally {busyRef.current=false;setBusy(false);}
  }

  function go(next:Page,selectedGroup=''){
    if(next!=='browser')previous.current=next;
    setPage(next);setGroup(selectedGroup);setQuery('');
  }
  const allowed=managed?platforms.filter(platform=>managed.plan.platforms.includes(platform.name)):platforms;
  const limit=managed?.plan.account_limit??Infinity;
  const openable=managed?new Set(accounts.filter(account=>allowed.some(platform=>platform.name===account.platform)).slice(0,limit).map(account=>account.id)):undefined;
  function add(platform?:typeof platforms[number]){
    if(accounts.length>=limit||!allowed.length){
      setMessage(t('Your plan has no remaining account slots.','وصلت للحد المتاح في خطتك. راجع الخطط للترقية.'));
      return;
    }
    if(platform&&!allowed.some(item=>item.name===platform.name))return;
    setEditor(newAccount(platform??allowed[0]));
  }
  function open(item:Account){
    if(openable&&!openable.has(item.id)){
      setMessage(t('This account is outside your current plan.','الحساب خارج حدود خطتك الحالية.'));
      return;
    }
    const target=accountDestination(item);
    if(!target){
      setMessage(t('Open Edit account and correct the destination before signing in.','افتح تعديل الحساب وصحّح الرابط قبل تسجيل الدخول.'));
      return;
    }
    if(!hub){window.open(target.href,'_blank','noopener,noreferrer');return;}
    if(prefersSystemBrowser(item)){void hub.action(item.id,'external').catch(reason=>setMessage(String(reason)));return;}
    setTabs(ids=>ids.includes(item.id)?ids:[...ids,item.id]);
    setActive(item.id);
    go('browser');
  }
  function closeTab(id:string){
    const rest=tabs.filter(tab=>tab!==id);
    setTabs(rest);
    if(active===id)setActive(rest.at(-1)??'');
    if(!rest.length&&page==='browser')go(previous.current);
  }
  function move(id:string,target:string){
    const next=[...accounts];
    const from=next.findIndex(item=>item.id===id);
    const to=next.findIndex(item=>item.id===target);
    if(from<0||to<0||from===to)return;
    const [item]=next.splice(from,1);
    next.splice(to,0,item);
    void change({...state,accounts:next});
  }
  function nav(key:Page){
    const Icon=pages[key][0];
    const label=key==='overview'?t('Home','الرئيسية'):key==='accounts'?t('Accounts','الحسابات'):key==='content'?t('Studio','الاستوديو'):key==='admin'?t('Admin','الإدارة'):title(key);
    return <button key={key} className={'nav-item'+(page===key&&!group?' selected':'')} title={title(key)} aria-label={title(key)}
      aria-current={page===key&&!group?'page':undefined} onClick={()=>go(key)}><Icon size={19} strokeWidth={1.9}/><span>{title(key)}</span><span className="mobile-nav-label" aria-hidden="true">{label}</span></button>;
  }
  const disabled=!ready||busy;
  const list=page==='overview'||page==='accounts'||page==='favorites';
  const visible=accounts.filter(item=>(page!=='favorites'||item.favorite)&&(!group||item.group===group)&&
    [item.name,item.platform,item.group,item.url].some(value=>value.toLowerCase().includes(query.trim().toLowerCase())));
  const existing=editor&&accounts.some(item=>item.id===editor.id);
  return <div className={'app'+(collapsed?' collapsed':'')+(settings.compact?' compact':'')}>
    <aside className="sidebar" aria-label={t('Workspace navigation','التنقل في مساحة العمل')}>
      <div className="brand"><div className="brand-mark"><Network size={25} strokeWidth={2.1}/></div><div className="brand-text">Social Hub<span>PRO</span><small>{t('Your social workspace','مساحة عملك الاجتماعية')}</small></div></div>
      <div className="sidebar-main"><p className="eyebrow nav-label">{t('WORKSPACE','مساحة العمل')}</p>
        <nav>{owner&&nav('admin')}{(['overview','accounts','favorites','content'] as const).map(nav)}{tabs.length>0&&nav('browser')}</nav>
        {groups.length>0&&<div className="groups"><p className="eyebrow nav-label">{t('ACCOUNT GROUPS','مجموعات الحسابات')}</p>
          {groups.map(name=><button key={name} className={'nav-item'+(group===name?' selected':'')} title={name} onClick={()=>go('accounts',name)}><span className="group-dot"/><span>{name}</span></button>)}</div>}
      </div>
      <div className="sidebar-foot">{nav('settings')}
        <button className="nav-item" onClick={()=>setModal('help')} title={t('Help','المساعدة')}><CircleHelp size={18}/><span>{t('Help','المساعدة')}</span></button>
        <div className="local"><span/><div>{hub?t('Desktop workspace','مساحة سطح المكتب'):t('Web workspace','مساحة الويب')}<small>{managed||owner?t('Synced to your account','تتزامن مع حسابك'):t('Stored on this device','تُحفظ على هذا الجهاز')}</small></div></div>
      </div>
    </aside>
    <main>
      <header className="topbar">
        <div className="breadcrumb"><IconButton label={t('Toggle sidebar','طي القائمة أو إظهارها')} click={()=>setCollapsed(value=>!value)}>
          {collapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</IconButton>
          <span>{t('Workspace','مساحة العمل')}</span><ChevronRight size={14}/><strong>{title(page)}</strong></div>
        <div className="top-actions"><label className="search"><Search size={17}/><input ref={search} type="search" placeholder={t('Search accounts…','ابحث في الحسابات…')} aria-label={t('Search accounts','ابحث في الحسابات')}
          value={query} onChange={event=>{if(!list){setPage('accounts');setGroup('');}setQuery(event.target.value);}}/><kbd>Ctrl K</kbd></label>
          <IconButton label={t('Toggle theme','تغيير المظهر')} click={()=>void change({...state,settings:{...settings,theme:settings.theme==='dark'?'light':'dark'}})}>
            {settings.theme==='dark'?<Sun size={19}/>:<Moon size={19}/>}</IconButton>
          <span className="bell-wrap"><IconButton label={t('Notifications','الإشعارات')} click={()=>{setModal('notice');setUnread(0);}}><Bell size={19}/></IconButton>
            {unread>0&&<span className="unread">{unread}</span>}</span>
          {(managed||owner)&&<div className="member-tools">{managed?.controls??owner?.controls}</div>}
        </div>
      </header>
      <div className={'main-body'+(page==='browser'?' browser-body':'')}>
        {list&&<>
          <div className="heading"><div><h1>{page==='overview'?t('Workspace overview','نظرة عامة على مساحة العمل'):group||title(page)}</h1>
            <p>{t('Manage your social accounts from one place.','أدر حساباتك الاجتماعية من مكان واحد.')}</p></div>
            <button className="primary" disabled={disabled} onClick={()=>add()}><Plus size={18}/>{t('Add account','إضافة حساب')}</button></div>
          {page==='overview'&&!query&&<Overview {...{accounts,groups,disabled,add,t}} allowed={managed?.plan.platforms}
            content={state.content} language={settings.language} openStudio={()=>go('content')} openDraft={openNoticeDraft}/>}
          <Accounts all={accounts} {...{visible,query,ready,disabled,open,move,t}}
            openable={openable} overview={page==='overview'} favorites={page==='favorites'} edit={setEditor} add={()=>add()} viewAll={()=>go('accounts')}
            pin={item=>void change({...state,accounts:accounts.map(other=>other.id===item.id?{...other,favorite:!other.favorite}:other)})}/>
        </>}
        {page==='browser'&&<Browser {...{accounts,tabs,active,t}} select={setActive} close={closeTab} hidden={Boolean(modal||editor)} suspend={settings.suspend} report={setMessage}/>}
        {page==='content'&&<Content entries={state.content} save={content=>change({...state,content})} report={setMessage}
          requestedDraft={requestedDraft} clearRequestedDraft={()=>setRequestedDraft(null)}
          canUseLocalAI={Boolean(owner||managed?.plan.localai_enabled)}
          mediaScope={managed?.userId??owner?.userId} memberId={managed?.userId??owner?.userId} accounts={accounts} language={settings.language}
          open={open} canOpen={id=>!openable||openable.has(id)} ownerInbox={Boolean(owner)} {...{disabled,t}}/>}
        {page==='settings'&&<Settings {...{state,change,disabled,t}} report={setMessage} managed={Boolean(managed)}/>}
        {page==='admin'&&owner?.panel}
      </div>
      {page!=='browser'&&<footer><ShieldCheck size={15}/>{owner?t('Owner workspace','مساحة عمل الأدمن'):managed?t('Member workspace','مساحة عمل المشترك'):t('Local workspace','مساحة عمل محلية')}<span>{t('Designed by Ahmed Mounir','تصميم أحمد منير')}</span></footer>}
    </main>
    {editor&&<AccountEditor initial={editor} existing={Boolean(existing)} {...{groups,disabled,t}} allowed={managed?.plan.platforms} close={()=>setEditor(null)}
      save={async item=>{
        const next=existing?accounts.map(other=>other.id===item.id?item:other):[...accounts,item];
        if(await change({...state,accounts:next})){setEditor(null);if(!existing)go('accounts');}
      }}
      remove={async()=>{
        if(!confirm(t('Delete this account profile and its local session?','حذف ملف الحساب وجلسته المحلية؟')))return;
        if(await change(hub?()=>hub.remove(editor.id):{...state,accounts:accounts.filter(item=>item.id!==editor.id)})){
          closeTab(editor.id);setEditor(null);
        }
      }}/>}
    {modal==='notice'&&<Modal title={t('Notifications','الإشعارات')} close={()=>setModal(null)}>
      {notices.length?notices.map(item=><article className="notice" key={item.id}>
        <strong>{item.title}</strong><p>{item.account} · {item.body}</p><small>{new Date(item.at).toLocaleString(settings.language)}</small>
        {item.draftId&&<button type="button" className="text-button" onClick={()=>openNoticeDraft(item.draftId!)}>
          {t('Open draft','افتح المسودة')}
        </button>}
      </article>):<p>{t('No workspace notifications yet.','لا توجد إشعارات في مساحة العمل بعد.')}</p>}
    </Modal>}
    {modal==='help'&&<Modal title={t('Using Social Hub Pro','استخدام Social Hub Pro')} close={()=>setModal(null)}>
      <p>{hub?t('Each embedded account profile uses its own persistent browser session. Sign in on the platform itself.','يستخدم كل ملف حساب مدمج جلسة متصفح مستقلة ودائمة. سجّل الدخول على المنصة نفسها.'):
        t('On web and mobile, profiles open in your browser and use its current session. Use the Windows app for isolated sessions and split screen.','على الويب والموبايل، تفتح الملفات في متصفحك وتستخدم جلسته الحالية. استخدم تطبيق ويندوز للجلسات المعزولة وتقسيم الشاشة.')}</p>
      <p>{t('Gmail and YouTube open in the system browser.','يتم فتح Gmail وYouTube في متصفح النظام.')}</p>
      {!hub&&<p>{managed?t('Account profiles, drafts and attached draft images sync to your membership. The general media library stays in this browser.','الحسابات والمسودات والصور المرفقة بتتزامن مع اشتراكك. مكتبة الوسائط العامة بتفضل على المتصفح ده.'):
        t('Sharing this link shares the app. Saved profiles, drafts and files stay in this browser profile.','مشاركة الرابط تتيح فتح التطبيق. ملفات الحسابات والمسودات والوسائط المحفوظة تبقى في ملف المتصفح ده.')}</p>}
    </Modal>}
    {message&&<div className="toast" role="status">{message}<IconButton label={t('Dismiss','إغلاق')} click={()=>setMessage('')}><X size={16}/></IconButton></div>}
  </div>;
}
