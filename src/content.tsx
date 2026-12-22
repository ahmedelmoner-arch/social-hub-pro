import {useEffect,useRef,useState} from 'react';
import {ArrowDownToLine,Bell,CalendarDays,ChevronRight,Clock3,FileText,Image,Plus,Trash2} from 'lucide-react';
import {publicationStatus} from '../shared/publication.mjs';
import type {Account,Entry} from './types';
import {IconButton} from './ui';
import type {Text} from './ui';
import {addMedia,readMedia,removeMedia} from './media';
import type {Media} from './media';
import {DraftEditor,kinds} from './draft-editor';
import type {QueuedImage} from './draft-editor';
import {deleteDraftImages,uploadDraftImage} from './draft-images';
import type {DraftImage,ImageScope} from './draft-images';
import {draftDate,formattedSchedule,localDateTime} from './scheduling';
import {MaadInbox} from './maad-inbox';

export function Content({entries,save,disabled,t,report,mediaScope,memberId,accounts,canOpen,open,language,ownerInbox}:{
  entries:Entry[];save:(entries:Entry[])=>Promise<boolean>;disabled:boolean;t:Text;report:(message:string)=>void;
  mediaScope?:string;memberId?:string;accounts:Account[];canOpen:(id:string)=>boolean;open:(account:Account)=>void;language:string;
  ownerInbox?:boolean;
}){
  const [tab,setTab]=useState<'entries'|'queue'|'calendar'|'media'>('entries');
  const [queueFilter,setQueueFilter]=useState('all');
  const [now,setNow]=useState(Date.now);
  const [entry,setEntry]=useState<Entry|null>(null);
  const [inbox,setInbox]=useState(false);
  const [initialFiles,setInitialFiles]=useState<QueuedImage[]>([]);
  const [month,setMonth]=useState(localDateTime(new Date()).date.slice(0,7));
  const [permission,setPermission]=useState(typeof Notification==='undefined'?'unavailable':Notification.permission);
  const staged=useRef(new Map<string,DraftImage>());
  const scope:ImageScope={memberId,localId:mediaScope};
  const queue=entries.filter(item=>item.kind==='draft'&&item.scheduledAt)
    .sort((a,b)=>Date.parse(a.scheduledAt!)-Date.parse(b.scheduledAt!));
  const shown=tab==='calendar'?entries.filter(item=>draftDate(item).startsWith(month)&&draftDate(item))
    .sort((a,b)=>(a.scheduledAt||a.date).localeCompare(b.scheduledAt||b.date)):
    tab==='queue'?queue.filter(item=>queueFilter==='all'||publicationStatus(item,now)===queueFilter):entries;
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

  async function enableNotifications(){
    if(typeof Notification==='undefined')return;
    try{setPermission(await Notification.requestPermission());}
    catch{report(t('Browser notifications are unavailable here.','تنبيهات المتصفح غير متاحة هنا.'));}
  }
  async function discardUnused(images:DraftImage[],next:Entry[]){
    const active=new Set(next.flatMap(item=>item.images??[]).map(image=>image.id));
    try{await deleteDraftImages(images.filter(image=>!active.has(image.id)),scope);}
    catch{report(t('The draft was saved. Some unused image files could not be removed.','تم حفظ المسودة. تعذّر حذف بعض ملفات الصور غير المستخدمة.'));}
  }
  async function saveDraft(nextEntry:Entry,pending:QueuedImage[]){
    const previous=entries.find(item=>item.id===nextEntry.id);
    const next=previous?entries.map(item=>item.id===nextEntry.id?nextEntry:item):[...entries,nextEntry];
    for(const item of pending){
      if(staged.current.has(item.image.id))continue;
      await uploadDraftImage(item.image,item.file,scope);
      staged.current.set(item.image.id,item.image);
    }
    // A failed response can reach the browser after the server has committed.
    // Keep newly uploaded files available for retry until a save is confirmed.
    if(!await save(next))return false;
    await discardUnused([...(previous?.images??[]),...staged.current.values()],next);
    staged.current.clear();
    return true;
  }
  async function removeDraft(item:Entry){
    const next=entries.filter(other=>other.id!==item.id);
    if(!await save(next))return false;
    await discardUnused(item.images??[],next);
    return true;
  }

  return <>
    <div className="heading"><div><h1>{t('Content studio','استوديو المحتوى')}</h1><p>{t('Prepare posts and plan your publishing calendar.','جهّز مسودات بالصور والكابشن، وخطّط لمواعيد النشر.')}</p></div>
      <button className="primary" disabled={disabled} onClick={newDraft}><Plus size={18}/>{t('New item','عنصر جديد')}</button></div>
    <div className="studio-toolbar">
      <div className="segmented">{([['entries',FileText,'Library','المكتبة'],['queue',Clock3,'Publishing queue','قائمة النشر'],['calendar',CalendarDays,'Calendar','التقويم'],['media',Image,'Media','الوسائط']] as const).map(([key,Icon,en,ar])=>
        <button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}><Icon size={17}/>{t(en,ar)}</button>)}</div>
      {permission==='default'&&<button className="secondary" onClick={()=>void enableNotifications()}><Bell size={16}/>{t('Enable reminders','فعّل إشعارات التذكير')}</button>}
      {ownerInbox&&<button className="secondary" disabled={disabled} onClick={()=>setInbox(true)}>{t('Import from Maad Alnashr','استيراد من معاد النشر')}</button>}
    </div>
    {tab==='media'?<MediaLibrary {...{t,report,mediaScope}}/>:<section className="content-list">
      {tab==='queue'&&<div className="segmented" aria-label={t('Filter publishing queue','تصفية قائمة النشر')} role="group">
        {([['all',t('All','الكل')],['due',statuses.due],['scheduled',statuses.scheduled],['published',statuses.published]] as const).map(([key,label])=>
          <button key={key} aria-pressed={queueFilter===key} onClick={()=>setQueueFilter(key)}>{label}</button>)}
      </div>}
      {tab==='calendar'&&<>
        <label className="month">{t('Month','الشهر')}<input type="month" value={month} onChange={event=>setMonth(event.target.value)}/></label>
        <p className="hint"><Bell size={15}/>{t('Reminders appear while the app is running. Export a reminder to your device calendar for alerts when it is closed.','التذكير بيظهر والتطبيق مفتوح. صدّر الموعد لتقويم جهازك عشان يوصلك التنبيه وهو مقفول.')}</p>
      </>}
      {shown.length?shown.map(item=>{
        const targets=item.targets??[];
        const published=targets.filter(target=>target.published).length;
        const status=publicationStatus(item,now);
        return <button className="content-row" key={item.id} onClick={()=>{setInitialFiles([]);setEntry(item);}}>
          <span className="stat-icon violet">{tab==='calendar'?<CalendarDays size={19}/>:<FileText size={19}/>}</span>
          <span><strong>{item.title}</strong><small>{t(kinds[item.kind][0],kinds[item.kind][1])}{item.date||item.scheduledAt?' · '+formattedSchedule(item,language):''}
            {item.images?.length?' · '+item.images.length+' '+t('images','صور'):''}
            {targets.length?' · '+published+'/'+targets.length+' '+t('published','تم نشره'):''}</small></span>
          {item.kind==='draft'&&<small className={'publication-state publication-'+status}>{statuses[status]}</small>}
          <ChevronRight size={18}/>
        </button>;
      }):<div className="empty"><strong>{t('No content items to show','لا توجد عناصر محتوى لعرضها')}</strong></div>}
    </section>}
    {inbox&&<MaadInbox t={t} existing={new Set(entries.map(item=>item.id))} close={()=>setInbox(false)}
      select={(item,files)=>{setInitialFiles(files);setInbox(false);setEntry(item);}}/>}
    {entry&&<DraftEditor key={entry.id} item={entry} initialFiles={initialFiles} exists={entries.some(item=>item.id===entry.id)} {...{accounts,canOpen,scope,t,disabled,open,report}}
      save={saveDraft} remove={()=>removeDraft(entry)} close={()=>setEntry(null)}/>}
  </>;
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
