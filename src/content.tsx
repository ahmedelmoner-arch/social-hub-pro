import {useEffect,useState} from 'react';
import {ArrowDownToLine,CalendarDays,ChevronRight,FileText,Image,Plus,Trash2} from 'lucide-react';
import {contentSchema} from '../shared/model.mjs';
import type {Entry} from './types';
import {IconButton,Modal} from './ui';
import type {Text} from './ui';
import {addMedia,readMedia,removeMedia} from './media';
import type {Media} from './media';
const kinds={draft:['Draft','مسودة'],caption:['Caption','وصف'],hashtags:['Hashtags','وسوم'],reply:['Saved reply','رد محفوظ']} as const;

export function Content({entries,save,disabled,t,report,mediaScope}:{
  entries:Entry[];save:(entries:Entry[])=>Promise<boolean>;disabled:boolean;t:Text;report:(message:string)=>void;mediaScope?:string;
}){
  const [tab,setTab]=useState<'entries'|'calendar'|'media'>('entries');
  const [entry,setEntry]=useState<Entry|null>(null);
  const [month,setMonth]=useState(new Date().toISOString().slice(0,7));
  const shown=tab==='calendar'?entries.filter(item=>item.date&&item.date.startsWith(month)).sort((a,b)=>a.date.localeCompare(b.date)):entries;
  return <>
    <div className="heading"><div><h1>{t('Content studio','استوديو المحتوى')}</h1><p>{t('Prepare posts and plan your publishing calendar.','جهّز المنشورات وخطّط لتقويم النشر.')}</p></div>
      <button className="primary" disabled={disabled} onClick={()=>setEntry({id:crypto.randomUUID(),kind:'draft',title:'',body:'',date:''})}><Plus size={18}/>{t('New item','عنصر جديد')}</button></div>
    <div className="segmented">{([['entries',FileText,'Library','المكتبة'],['calendar',CalendarDays,'Calendar','التقويم'],['media',Image,'Media','الوسائط']] as const).map(([key,Icon,en,ar])=>
      <button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}><Icon size={17}/>{t(en,ar)}</button>)}</div>
    {tab==='media'?<MediaLibrary {...{t,report,mediaScope}}/>:<section className="content-list">
      {tab==='calendar'&&<label className="month">{t('Month','الشهر')}<input type="month" value={month} onChange={event=>setMonth(event.target.value)}/></label>}
      {shown.length?shown.map(item=><button className="content-row" key={item.id} onClick={()=>setEntry(item)}>
        <span className="stat-icon violet">{tab==='calendar'?<CalendarDays size={19}/>:<FileText size={19}/>}</span>
        <span><strong>{item.title}</strong><small>{t(kinds[item.kind][0],kinds[item.kind][1])}{item.date?' · '+item.date:''}</small></span><ChevronRight size={18}/>
      </button>):<div className="empty"><strong>{t('No content items to show','لا توجد عناصر محتوى لعرضها')}</strong></div>}
    </section>}
    {entry&&<Modal title={t('Content item','عنصر محتوى')} close={()=>setEntry(null)}><form className="form" onSubmit={async event=>{
      event.preventDefault();
      const parsed=contentSchema.safeParse(entry);
      if(!parsed.success){report(t('Enter a valid title and content.','أدخل عنوانًا ومحتوى صالحًا.'));return;}
      const next=entries.some(item=>item.id===entry.id)?entries.map(item=>item.id===entry.id?parsed.data:item):[...entries,parsed.data];
      if(await save(next))setEntry(null);
    }}>
      <label>{t('Type','النوع')}<select value={entry.kind} onChange={event=>setEntry({...entry,kind:event.target.value as Entry['kind']})}>{Object.entries(kinds).map(([key,[en,ar]])=><option key={key} value={key}>{t(en,ar)}</option>)}</select></label>
      <label>{t('Title','العنوان')}<input required maxLength={100} value={entry.title} onChange={event=>setEntry({...entry,title:event.target.value})}/></label>
      <label>{t('Content','المحتوى')}<textarea rows={6} maxLength={50000} value={entry.body} onChange={event=>setEntry({...entry,body:event.target.value})}/></label>
      <label>{t('Planned date','التاريخ المخطط')}<input type="date" value={entry.date} onChange={event=>setEntry({...entry,date:event.target.value})}/></label>
      <p className="hint">{t('Copy your content to publish it on the platform.','انسخ المحتوى لنشره على المنصة.')}</p>
      <div className="dialog-actions">
        {entries.some(item=>item.id===entry.id)&&<button className="danger" type="button" disabled={disabled} onClick={async()=>{
          if(confirm(t('Delete this content item?','حذف عنصر المحتوى؟'))&&await save(entries.filter(item=>item.id!==entry.id)))setEntry(null);
        }}><Trash2 size={16}/>{t('Delete','حذف')}</button>}
        <button type="button" className="secondary" onClick={()=>void navigator.clipboard.writeText(entry.body).then(()=>report(t('Copied','تم النسخ'))).catch(reason=>report(String(reason)))}>{t('Copy content','نسخ المحتوى')}</button>
        <button className="primary" disabled={disabled}>{t('Save','حفظ')}</button>
      </div>
    </form></Modal>}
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
