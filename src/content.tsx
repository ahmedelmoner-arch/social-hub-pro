import {Fragment,useEffect,useRef,useState} from 'react';
import {ArrowDownToLine,Bell,CalendarDays,ChevronRight,Clock3,FileText,Image,LayoutGrid,List,Pin,Plus,Search,Sparkles,Trash2,Video} from 'lucide-react';
import {publicationStatus} from '../shared/publication.mjs';
import type {Account,Entry} from './types';
import {IconButton} from './ui';
import type {Text} from './ui';
import {addMedia,readMedia,removeMedia} from './media';
import type {Media} from './media';
import {DraftEditor,kinds} from './draft-editor';
import type {QueuedImage} from './draft-editor';
import {deleteDraftImages,imageAccepted,uploadDraftImage,videoAccepted} from './draft-images';
import type {DraftImage,ImageScope} from './draft-images';
import {draftDate,formattedSchedule,localDateTime,notifySchedule} from './scheduling';
import {MaadInbox} from './maad-inbox';
import type {PreparedMaadDraft} from './maad-inbox';
import {BatchSchedule} from './batch-schedule';
import {StudioGallery,StudioWeek} from './studio-views';
import {LocalAI} from './localai';

export function Content({entries,save,disabled,t,report,mediaScope,memberId,accounts,canOpen,open,language,ownerInbox,requestedDraft,clearRequestedDraft,previewCovers,canUseLocalAI}:{
  entries:Entry[];save:(entries:Entry[])=>Promise<boolean>;disabled:boolean;t:Text;report:(message:string)=>void;
  mediaScope?:string;memberId?:string;accounts:Account[];canOpen:(id:string)=>boolean;open:(account:Account)=>void;language:string;
  ownerInbox?:boolean;
  requestedDraft:string|null;clearRequestedDraft:()=>void;
  previewCovers?:Record<string,string>;
  canUseLocalAI?:boolean;
}){
  const [tab,setTab]=useState<'entries'|'queue'|'calendar'|'media'|'localai'>('entries');
  const [gallery,setGallery]=useState(true);
  const [weekly,setWeekly]=useState(true);
  const [week,setWeek]=useState(()=>new Date());
  const [queueFilter,setQueueFilter]=useState('all');
  const [accountFilter,setAccountFilter]=useState('');
  const [query,setQuery]=useState('');
  const [now,setNow]=useState(Date.now);
  const [entry,setEntry]=useState<Entry|null>(null);
  const [inbox,setInbox]=useState(false);
  const [batch,setBatch]=useState(false);
  const [approvedTimes,setApprovedTimes]=useState('08:00, 11:00, 14:00, 18:00, 21:00');
  const [initialFiles,setInitialFiles]=useState<QueuedImage[]>([]);
  const [month,setMonth]=useState(localDateTime(new Date()).date.slice(0,7));
  const [permission,setPermission]=useState(typeof Notification==='undefined'?'unavailable':Notification.permission);
  const staged=useRef(new Map<string,DraftImage>());
  const preview=Boolean(previewCovers);
  const scope:ImageScope={memberId,localId:mediaScope};
  const queue=entries.filter(item=>item.kind==='draft').sort((a,b)=>
    (a.scheduledAt?Date.parse(a.scheduledAt):Number.MAX_SAFE_INTEGER)-(b.scheduledAt?Date.parse(b.scheduledAt):Number.MAX_SAFE_INTEGER));
  const matchesAccount=(item:Entry)=>!accountFilter||item.targets?.some(target=>target.accountId===accountFilter);
  const next=queue.find(item=>matchesAccount(item)&&item.scheduledAt&&['scheduled','due'].includes(publicationStatus(item,now)));
  const search=query.trim().toLocaleLowerCase();
  const visibleQueue=queue.filter(item=>{
    if(queueFilter==='all')return true;
    if(queueFilter==='drafts')return !item.scheduledAt&&publicationStatus(item,now)!=='published';
    return publicationStatus(item,now)===queueFilter;
  }).sort((a,b)=>Number(Boolean(b.pinned))-Number(Boolean(a.pinned)));
  const shown=(tab==='calendar'&&!weekly?entries.filter(item=>draftDate(item).startsWith(month)&&draftDate(item))
    .sort((a,b)=>(a.scheduledAt||a.date).localeCompare(b.scheduledAt||b.date)):
    tab==='queue'?visibleQueue:entries).filter(item=>
      matchesAccount(item)&&
      (!search||[item.title,item.body].some(value=>value.toLocaleLowerCase().includes(search))));
  const statuses={
    published:t('Published','تم النشر'),due:t('Due','حان وقت النشر'),scheduled:t('Upcoming','قادم'),
    approved:t('Approved','معتمد'),draft:t('Draft','مسودة'),pending:t('Pending review','بانتظار المراجعة'),
    'needs-revision':t('Needs revision','يحتاج تعديل')
  };
  useEffect(()=>{
    const timer=window.setInterval(()=>setNow(Date.now()),15000);
    const refresh=()=>setNow(Date.now());
    window.addEventListener('focus',refresh);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[]);
  const newDraft=()=>{setInitialFiles([]);setEntry({id:crypto.randomUUID(),kind:'draft',title:'',body:'',date:''});};
  function openDraft(item:Entry){setInitialFiles([]);setEntry(item);}
  function localaiDraft(text:string,file?:File){
    if(file&&!imageAccepted(file)&&!videoAccepted(file)){
      report(t('The generated file exceeds the draft limits. You can still download it.','الملف الناتج أكبر من حد المسودة. تقدر تنزّله.'));
      return;
    }
    const image=file?{id:crypto.randomUUID(),name:file.name,mime:file.type as DraftImage['mime']}:undefined;
    const title=text.split(/\r?\n/).find(line=>line.trim())?.trim().slice(0,100)||'LocalAI';
    setInitialFiles(file&&image?[{file,image}]:[]);
    setEntry({id:crypto.randomUUID(),kind:'draft',title,body:text,date:'',images:image?[image]:[]});
  }
  useEffect(()=>{
    if(!requestedDraft)return;
    const item=entries.find(entry=>entry.id===requestedDraft&&entry.kind==='draft');
    if(item)openDraft(item);
    clearRequestedDraft();
  },[requestedDraft,entries,clearRequestedDraft]);
  function duplicateDraft(item:Entry){
    openDraft({
      id:crypto.randomUUID(),kind:'draft',title:item.title,body:item.body,date:'',
      images:item.images,remindMinutes:item.remindMinutes,
      targets:item.targets?.map(target=>({...target,published:false}))
    });
  }
  function dayGroup(item:Entry){return item.pinned?'pinned':draftDate(item);}
  function groupLabel(group:string){
    if(group==='pinned')return t('Pinned','مثبّت');
    if(!group)return t('Without a time','من غير موعد');
    return new Intl.DateTimeFormat(language,{dateStyle:'full'}).format(new Date(group+'T12:00:00'));
  }
  function countdown(item:Entry){
    if(!item.scheduledAt)return '';
    const remaining=Date.parse(item.scheduledAt)-now;
    const minute=60000,hour=60*minute,day=24*hour;
    const unit=Math.abs(remaining)>=day?'day':Math.abs(remaining)>=hour?'hour':'minute';
    const interval=unit==='day'?day:unit==='hour'?hour:minute;
    return new Intl.RelativeTimeFormat(language,{numeric:'auto'}).format(Math.ceil(remaining/interval),unit);
  }

  async function enableNotifications(){
    if(typeof Notification==='undefined')return;
    try{setPermission(await Notification.requestPermission());}
    catch{report(t('Browser notifications are unavailable here.','تنبيهات المتصفح غير متاحة هنا.'));}
  }
  async function testNotification(){
    try{
      await notifySchedule(t('Publishing reminder test','تجربة تذكير النشر'),
        t('Your device can show Social Hub reminders.','جهازك يقدر يعرض تذكيرات Social Hub.'));
    }catch{report(t('The device could not show the notification.','الجهاز ما قدرش يعرض الإشعار.'));}
  }
  async function discardUnused(images:DraftImage[],next:Entry[]){
    const active=new Set(next.flatMap(item=>item.images??[]).map(image=>image.id));
    try{await deleteDraftImages(images.filter(image=>!active.has(image.id)),scope);}
    catch{report(t('The draft was saved. Some unused image files could not be removed.','تم حفظ المسودة. تعذّر حذف بعض ملفات الصور غير المستخدمة.'));}
  }
  async function stageFiles(pending:QueuedImage[]){
    for(const item of pending){
      if(staged.current.has(item.image.id))continue;
      await uploadDraftImage(item.image,item.file,scope);
      staged.current.set(item.image.id,item.image);
    }
  }
  async function saveDraft(nextEntry:Entry,pending:QueuedImage[]){
    const previous=entries.find(item=>item.id===nextEntry.id);
    const next=previous?entries.map(item=>item.id===nextEntry.id?nextEntry:item):[...entries,nextEntry];
    await stageFiles(pending);
    // A failed response can reach the browser after the server has committed.
    // Keep newly uploaded files available for retry until a save is confirmed.
    if(!await save(next))return false;
    await discardUnused([...(previous?.images??[]),...staged.current.values()],next);
    staged.current.clear();
    return true;
  }
  async function importMaadDrafts(drafts:AsyncIterable<PreparedMaadDraft>){
    const next=[...entries];
    for await(const {entry,files} of drafts){
      await stageFiles(files);
      next.push(entry);
    }
    if(next.length===entries.length)return true;
    if(!await save(next))return false;
    await discardUnused([...staged.current.values()],next);
    staged.current.clear();
    return true;
  }
  async function removeDraft(item:Entry){
    const next=entries.filter(other=>other.id!==item.id);
    if(!await save(next))return false;
    await discardUnused(item.images??[],next);
    return true;
  }

  const view={entries:shown,accounts,now,language,t,open:openDraft,statuses};
  const canBatch=!disabled&&accounts.some(account=>canOpen(account.id))&&
    entries.some(item=>item.kind==='draft'&&!item.scheduledAt&&publicationStatus(item,now)!=='published');
  return <div className="studio-workspace">
    <div className="heading studio-heading"><h1>{t('Content studio','استوديو المحتوى')}</h1>
      <div className="studio-heading-actions">
        <button className="primary" disabled={disabled} onClick={newDraft}><Plus size={18}/>{t('New post','منشور جديد')}</button>
        <button className="secondary" disabled={!canBatch} onClick={()=>setBatch(true)}><CalendarDays size={17}/>{t('Batch scheduling','جدولة دفعة')}</button>
      </div>
    </div>
    <div className="studio-toolbar">
      <div className="segmented">{([['entries',LayoutGrid,'Creator library','مكتبة المبدع'],['calendar',CalendarDays,'Calendar','التقويم'],['queue',Clock3,'Publishing queue','قائمة النشر'],['media',Image,'Media','الوسائط']] as const).filter(([key])=>!preview||key!=='media').map(([key,Icon,en,ar])=>
        <button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}><Icon size={17}/>{t(en,ar)}</button>)}
        {canUseLocalAI&&<button aria-pressed={tab==='localai'} onClick={()=>setTab('localai')}><Sparkles size={17}/>LocalAI</button>}
      </div>
      {!preview&&permission==='default'&&<button className="secondary" onClick={()=>void enableNotifications()}><Bell size={16}/>{t('Enable reminders','فعّل إشعارات التذكير')}</button>}
      {!preview&&permission==='granted'&&<button className="secondary" onClick={()=>void testNotification()}><Bell size={16}/>{t('Test notification','جرّب إشعار دلوقتي')}</button>}
      {ownerInbox&&<button className="secondary" disabled={disabled} onClick={()=>setInbox(true)}>{t('Import from Maad Alnashr','استيراد من معاد النشر')}</button>}
    </div>
    {tab==='localai'&&canUseLocalAI?<LocalAI t={t} onDraft={localaiDraft} disabled={disabled}/>:
      tab==='media'?<MediaLibrary {...{t,report,mediaScope}}/>:<section className="studio-results">
      {next&&<button className="studio-next" onClick={()=>openDraft(next)}>
        <Clock3 size={24}/><span><small>{publicationStatus(next,now)==='due'?t('Due now','موعد مستحق'):t('Next publication','موعد النشر القادم')}</small>
          <strong>{next.title}</strong><small>{formattedSchedule(next,language)} · {countdown(next)}</small></span><ChevronRight size={19}/>
      </button>}
      <div className="studio-filters">
      <label className="search studio-search"><Search size={17}/><input type="search" aria-label={t('Find a post','ابحث عن منشور')}
        placeholder={t('Search titles or captions','ابحث بالعنوان أو الكابشن')} value={query} onChange={event=>setQuery(event.target.value)}/></label>
      {accounts.length>0&&<label>
        <select aria-label={t('Publishing account','حساب النشر')} value={accountFilter} onChange={event=>setAccountFilter(event.target.value)}>
          <option value="">{t('All destinations','كل وجهات النشر')}</option>
          {accounts.map(account=><option key={account.id} value={account.id}>{account.name} · {account.platform}</option>)}
        </select>
      </label>}
      {tab==='entries'&&<div className="segmented" role="group" aria-label={t('Library view','عرض المكتبة')}>
        <button type="button" aria-pressed={gallery} aria-label={t('Gallery view','عرض البطاقات')} onClick={()=>setGallery(true)}><LayoutGrid size={18}/></button>
        <button type="button" aria-pressed={!gallery} aria-label={t('List view','عرض القائمة')} onClick={()=>setGallery(false)}><List size={18}/></button>
      </div>}
      {tab==='calendar'&&<div className="segmented" role="group" aria-label={t('Calendar view','عرض التقويم')}>
        <button type="button" aria-pressed={weekly} onClick={()=>setWeekly(true)}>{t('Week','الأسبوع')}</button>
        <button type="button" aria-pressed={!weekly} onClick={()=>setWeekly(false)}>{t('Month','الشهر')}</button>
      </div>}
      </div>
      {tab==='queue'&&<div className="segmented" aria-label={t('Filter publishing queue','تصفية قائمة النشر')} role="group">
        {([['all',t('All','الكل')],['due',statuses.due],['scheduled',statuses.scheduled],['drafts',t('Drafts without a time','مسودات بدون موعد')],['published',statuses.published]] as const).map(([key,label])=>
          <button key={key} aria-pressed={queueFilter===key} onClick={()=>setQueueFilter(key)}>{label}</button>)}
      </div>}
      {tab==='calendar'&&<>
        {!weekly&&<label className="month">{t('Month','الشهر')}<input type="month" value={month} onChange={event=>setMonth(event.target.value)}/></label>}
        <p className="hint"><Bell size={15}/>{t('Reminders appear while the app is running. Export a reminder to your device calendar for alerts when it is closed.','التذكير بيظهر والتطبيق مفتوح. صدّر الموعد لتقويم جهازك عشان يوصلك التنبيه وهو مقفول.')}</p>
      </>}
      {tab==='calendar'&&weekly?<StudioWeek {...view} anchor={week} changeWeek={setWeek}/>:
        tab==='entries'&&gallery&&shown.length?<StudioGallery {...view} scope={scope} previewCovers={previewCovers}/>:
        shown.length?shown.map((item,index)=>{
        const targets=item.targets??[];
        const published=targets.filter(target=>target.published).length;
        const status=publicationStatus(item,now);
        const group=dayGroup(item);
        return <Fragment key={item.id}>
          {tab==='queue'&&(index===0||dayGroup(shown[index-1])!==group)&&<h3 className="studio-day">{groupLabel(group)}</h3>}
          <button className="content-row" onClick={()=>openDraft(item)}>
          <span className="stat-icon violet">{item.pinned?<Pin size={19}/>:item.images?.some(media=>media.mime?.startsWith('video/'))?<Video size={19}/>:tab==='calendar'?<CalendarDays size={19}/>:<FileText size={19}/>}</span>
          <span><strong>{item.title}</strong><small>{t(kinds[item.kind][0],kinds[item.kind][1])}{item.date||item.scheduledAt?' · '+formattedSchedule(item,language):''}
            {item.images?.length?' · '+item.images.length+' '+t('attachments','مرفقات'):''}
            {targets.length?' · '+published+'/'+targets.length+' '+t('published','تم نشره'):''}</small></span>
          {item.kind==='draft'&&<small className={'publication-state publication-'+status}>{statuses[status]}</small>}
          <ChevronRight size={18}/>
        </button></Fragment>;
      }):<div className="empty"><strong>{t('No content items to show','لا توجد عناصر محتوى لعرضها')}</strong>
        {!entries.length&&<button type="button" className="secondary" disabled={disabled} onClick={newDraft}><Plus size={16}/>{t('Create your first post','أنشئ أول منشور')}</button>}
      </div>}
    </section>}
    {inbox&&<MaadInbox t={t} existing={new Set(entries.map(item=>item.id))} close={()=>setInbox(false)} importAll={importMaadDrafts}
      select={(item,files)=>{setInitialFiles(files);setInbox(false);setEntry(item);}}/>}
    {batch&&<BatchSchedule {...{entries,save,disabled,t,language,approvedTimes}} rememberTimes={setApprovedTimes}
      accounts={accounts.filter(account=>canOpen(account.id))} close={()=>setBatch(false)}/>}
    {entry&&<DraftEditor key={entry.id} item={entry} initialFiles={initialFiles} exists={entries.some(item=>item.id===entry.id)} {...{accounts,canOpen,scope,t,disabled,open,report}}
      save={saveDraft} remove={()=>removeDraft(entry)} duplicate={()=>duplicateDraft(entry)} close={()=>setEntry(null)}/>}
  </div>;
}


function MediaLibrary({t,report,mediaScope}:{t:Text;report:(message:string)=>void;mediaScope?:string}){
  const [media,setMedia]=useState<Media[]>([]);
  useEffect(()=>{void readMedia(mediaScope).then(setMedia).catch(reason=>report(String(reason)));},[report,mediaScope]);
  return <section className="content-list">
    <label className="secondary file-label"><Plus size={17}/>{t('Add images or videos','أضف صورًا أو فيديوهات')}<input type="file" accept="image/*,video/*" multiple onChange={async event=>{
      const files=Array.from(event.target.files??[]);
      event.target.value='';
      try{for(const file of files)if(/^(image|video)\//.test(file.type))await addMedia(file,mediaScope);}
      catch(reason){report(String(reason));}
      finally{void readMedia(mediaScope).then(setMedia).catch(reason=>report(String(reason)));}
    }}/></label>
    {media.map(item=><div className="content-row" key={item.id}><span className="stat-icon violet"><Image size={19}/></span><span><strong>{item.file.name}</strong><small>{Math.ceil(item.file.size/1024)} KB</small></span>
      <IconButton label={t('Download','تنزيل')} click={()=>{
        const url=URL.createObjectURL(item.file);
        const link=document.createElement('a');link.href=url;link.download=item.file.name;link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }}><ArrowDownToLine size={17}/></IconButton>
      <IconButton label={t('Delete','حذف')} click={()=>{if(confirm(t('Delete media file?','حذف ملف الوسائط؟')))void removeMedia(item.id,mediaScope).then(()=>readMedia(mediaScope)).then(setMedia).catch(reason=>report(String(reason)));}}><Trash2 size={17}/></IconButton></div>)}
    {!media.length&&<div className="empty"><strong>{t('No media files yet','لا توجد ملفات وسائط بعد')}</strong></div>}
  </section>;
}
