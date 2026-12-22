import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {ArrowDownToLine,CalendarPlus,ExternalLink,ImagePlus,Trash2,X} from 'lucide-react';
import {accountDestination,contentSchema} from '../shared/model.mjs';
import {needsScheduleApproval,quickPublicationTime} from '../shared/publication.mjs';
import type {Account,Entry} from './types';
import {IconButton,Modal} from './ui';
import type {Text} from './ui';
import {draftImageTypes,draftVideoTypes,imageAccepted,maxDraftImages,readDraftImage,videoAccepted} from './draft-images';
import type {DraftImage,ImageScope} from './draft-images';
import {downloadBlob,exportReminder,localDateTime} from './scheduling';

export const kinds={draft:['Draft','مسودة'],caption:['Caption','كابشن'],hashtags:['Hashtags','وسوم'],reply:['Saved reply','رد محفوظ']} as const;
type Target=NonNullable<Entry['targets']>[number];
export type QueuedImage={image:DraftImage;file:File};

export function DraftEditor({item,initialFiles,exists,accounts,canOpen,scope,t,disabled,save,remove,duplicate,open,close,report}:{
  item:Entry;exists:boolean;accounts:Account[];canOpen:(id:string)=>boolean;scope:ImageScope;t:Text;disabled:boolean;
  initialFiles?:QueuedImage[];
  save:(entry:Entry,images:QueuedImage[])=>Promise<boolean>;remove:()=>Promise<boolean>;duplicate:()=>void;
  open:(account:Account)=>void;close:()=>void;report:(message:string)=>void;
}){
  const [entry,setEntry]=useState(()=>item.scheduledAt&&!item.reviewStatus?{...item,reviewStatus:'approved' as const}:item);
  const [files,setFiles]=useState<QueuedImage[]>(initialFiles??[]);
  const initialSlot=item.scheduledAt?localDateTime(new Date(item.scheduledAt)):{date:item.date,time:''};
  const [date,setDate]=useState(initialSlot.date);
  const [time,setTime]=useState(initialSlot.time);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [shareFiles,setShareFiles]=useState<File[]|null>(null);
  const images=entry.images??[];
  const targets=entry.targets??[];

  function attach(selected:File[]){
    setShareFiles(null);
    const hasVideo=images.some(image=>image.mime?.startsWith('video/'));
    if(selected.some(file=>file.type.startsWith('video/'))||hasVideo){
      const video=selected[0];
      if(images.length||selected.length!==1||!video||!videoAccepted(video)){
        setError(t('Choose one MP4, MOV or WebM video up to 25 MB in a draft without other attachments.','اختار فيديو واحد MP4 أو MOV أو WebM لحد ٢٥ ميجابايت في مسودة من غير مرفقات تانية.'));
        return;
      }
      const image={id:crypto.randomUUID(),name:video.name.slice(0,240)||'reel',mime:video.type as DraftImage['mime']};
      setFiles([{image,file:video}]);
      setEntry(current=>({...current,images:[image]}));
      setError('');
      return;
    }
    const valid=selected.filter(imageAccepted);
    const room=maxDraftImages-images.length;
    const incoming=valid.slice(0,room).map(file=>({
      file,image:{id:crypto.randomUUID(),name:file.name.slice(0,240)||'image',mime:file.type as DraftImage['mime']}
    }));
    setFiles(current=>[...current,...incoming]);
    setEntry(current=>({...current,images:[...(current.images??[]),...incoming.map(item=>item.image)]}));
    setError(valid.length<selected.length?t('Use JPG, PNG, WebP or GIF images up to 8 MB.','استخدم JPG أو PNG أو WebP أو GIF بحجم لا يزيد عن ٨ ميجابايت للصورة.'):
      valid.length>room?t('A draft holds up to 12 images.','الحد الأقصى ١٢ صورة للمسودة.'):'');
  }
  function detach(id:string){
    setShareFiles(null);
    setFiles(current=>current.filter(item=>item.image.id!==id));
    setEntry(current=>({...current,images:(current.images??[]).filter(image=>image.id!==id)}));
  }
  async function prepareShare(){
    setBusy(true);
    setError('');
    try{
      const attachments=await Promise.all(images.map(async image=>{
        const local=files.find(file=>file.image.id===image.id)?.file;
        if(local)return local;
        const blob=await readDraftImage(image,scope);
        if(!blob)throw new Error(t('An attachment could not be opened.','تعذّر فتح أحد المرفقات.'));
        return new File([blob],image.name,{type:blob.type||image.mime});
      }));
      if(!navigator.canShare?.({files:attachments})){
        setError(t('File sharing is unavailable here. Download the attachments from their previews.','مشاركة الملفات غير متاحة هنا. نزّل المرفقات من المعاينة.'));
        return;
      }
      setShareFiles(attachments);
    }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  async function shareDraft(){
    setError('');
    try{
      await navigator.share({title:entry.title,text:entry.body,files:shareFiles??undefined});
    }catch(reason){
      if(!(reason instanceof DOMException&&reason.name==='AbortError')){
        setError(t('Sharing failed. Try sharing the caption and attachments separately.','المشاركة ما تمتش. جرّب مشاركة الكابشن والمرفقات بشكل منفصل.'));
      }
    }
  }
  function changeTarget(id:string,change:Partial<Target>|null){
    setEntry(current=>{
      const currentTargets=current.targets??[];
      const previous=currentTargets.find(target=>target.accountId===id);
      return {...current,targets:change===null?currentTargets.filter(target=>target.accountId!==id):previous?
        currentTargets.map(target=>target.accountId===id?{...target,...change}:target):
        [...currentTargets,{accountId:id,mode:accounts.find(account=>account.id===id)?.publishPreference??'manual',published:false,...change}]};
    });
  }
  function parse(){
    if(time&&!date){setError(t('Choose a date for the reminder time.','اختار تاريخ لموعد التذكير.'));return null;}
    const slot=date&&time?new Date(date+'T'+time):null;
    if(slot&&(!Number.isFinite(slot.valueOf())||localDateTime(slot).time!==time)){
      setError(t('Choose a valid local date and time.','اختار تاريخ ووقت محليين صالحين.'));return null;
    }
    const result=contentSchema.safeParse({...entry,date,scheduledAt:slot?.toISOString()});
    if(!result.success){setError(t('Enter a valid title and content.','أدخل عنوانًا ومحتوى صالحًا.'));return null;}
    if(result.data.kind==='draft'&&needsScheduleApproval(result.data,item)){
      setError(t('Approve the draft in Review before saving a new publishing time.','اعتمد المسودة في قسم المراجعة قبل حفظ موعد نشر جديد.'));
      return null;
    }
    return result.data;
  }
  async function persist(account?:Account){
    if(busy||disabled)return;
    const parsed=parse();
    if(!parsed)return;
    setBusy(true);setError('');
    try{
      if(await save(parsed,files)){
        close();
        if(account)open(account);
      }else setError(t('The draft was not saved. Your changes are still here.','المسودة ما اتحفظتش. تعديلاتك لسه موجودة هنا.'));
    }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();void persist();}
  function quickTime(option:string){
    if(option==='none'){setDate('');setTime('');return;}
    const slot=localDateTime(quickPublicationTime(option,Date.now()));
    setDate(slot.date);setTime(slot.time);
  }
  function markPublished(){
    setEntry(current=>({...current,publishedAt:current.publishedAt?undefined:new Date().toISOString(),
      pinned:current.publishedAt?current.pinned:false,
      targets:current.targets?.map(target=>({...target,published:!current.publishedAt}))}));
  }
  async function erase(){
    if(busy||!window.confirm(t('Delete this content item?','حذف عنصر المحتوى؟')))return;
    setBusy(true);
    try{if(await remove())close();}
    finally{setBusy(false);}
  }

  return <Modal title={entry.kind==='draft'?t('Post draft','مسودة منشور'):t('Content item','عنصر محتوى')} close={()=>!busy&&close()} className="draft-dialog">
    <form className="form draft-form" onSubmit={submit}>
      <div className="form-pair"><label>{t('Type','النوع')}<select value={entry.kind} disabled={busy} onChange={event=>setEntry({...entry,kind:event.target.value as Entry['kind']})}>
        {Object.entries(kinds).map(([key,[en,ar]])=><option key={key} value={key}>{t(en,ar)}</option>)}
      </select></label>
      <label>{t('Title','العنوان')}<input required maxLength={100} disabled={busy} value={entry.title} onChange={event=>setEntry({...entry,title:event.target.value})}/></label></div>
      <label>{entry.kind==='draft'?t('Caption','الكابشن'):t('Content','المحتوى')}<textarea rows={5} maxLength={50000} disabled={busy} value={entry.body} onChange={event=>setEntry({...entry,body:event.target.value})}/></label>
      {entry.kind==='draft'&&<>
        <section className="draft-section">
          <div className="section-head"><div><h3>{t('Post media','وسائط المنشور')}</h3><small>{t('Up to 12 images or one video','لحد ١٢ صورة أو فيديو واحد')}</small></div>
            <label className="secondary file-label"><ImagePlus size={17}/>{t('Attach media','أرفق صور أو فيديو')}<input type="file" accept={[...draftImageTypes,...draftVideoTypes].join(',')} multiple disabled={busy||images.length>=maxDraftImages||images.some(image=>image.mime?.startsWith('video/'))} onChange={event=>{
              const next=Array.from(event.target.files??[]);event.target.value='';attach(next);
            }}/></label>
          </div>
          {images.length>0&&<div className="draft-image-grid">{images.map(image=><ImageTile key={image.id} {...{image,scope,t,busy}} file={files.find(item=>item.image.id===image.id)?.file} remove={()=>detach(image.id)}/>)}</div>}
        </section>
        <section className="draft-section">
          <div className="section-head"><div><h3>{t('Publishing accounts','حسابات النشر')}</h3><small>{t('Manual publishing is ready. Automatic publishing needs a verified platform connection.','النشر اليدوي متاح. النشر التلقائي يحتاج ربط رسمي مفعّل مع المنصة.')}</small></div></div>
          {accounts.length===0&&<p className="hint">{t('Add an account in the workspace to select it here.','أضف حساب من مساحة العمل لاختياره هنا.')}</p>}
          <div className="draft-targets">
            {accounts.map(account=>{
              const target=targets.find(item=>item.accountId===account.id);
              const available=canOpen(account.id);
              if(!available&&!target)return null;
              return <div className="draft-target" key={account.id}>
                <label className="check"><input type="checkbox" checked={Boolean(target)} disabled={busy} onChange={event=>changeTarget(account.id,event.target.checked?{}:null)}/>
                  <span><strong>{account.name}</strong><small>{account.platform}</small></span></label>
                {target&&<div className="draft-target-controls">
                  <label>{t('Publishing mode','طريقة النشر')}<select disabled={busy||!available} value={target.mode} onChange={event=>changeTarget(account.id,{mode:event.target.value as Target['mode']})}>
                    <option value="manual">{t('Manual','يدوي')}</option>
                    <option value="automatic-requested">{t('Automatic · connection required','تلقائي · يحتاج ربط')}</option>
                  </select></label>
                  {target.mode==='automatic-requested'&&<small>{t('Waiting for an official integration. You can still publish manually.','بانتظار ربط رسمي. تقدر تنشر يدويًا.')}</small>}
                  {!available&&<small>{t('Outside your current plan.','خارج حدود خطتك الحالية.')}</small>}
                  <label className="check"><input type="checkbox" checked={target.published} disabled={busy} onChange={event=>changeTarget(account.id,{published:event.target.checked})}/>{t('Mark as published','اتنشر بالفعل')}</label>
                  {available&&accountDestination(account)&&(window.hub
                    ? <button className="text-button" type="button" disabled={busy||disabled} onClick={()=>void persist(account)}><ExternalLink size={16}/>{t('Save and open platform','احفظ وافتح المنصة')}</button>
                    : <button className="text-button" type="button" onClick={()=>open(account)}><ExternalLink size={16}/>{t('Open platform','افتح المنصة')}</button>)}
                </div>}
              </div>;
            })}
            {targets.filter(target=>!accounts.some(account=>account.id===target.accountId)).map(target=><div className="draft-target" key={target.accountId}>
              <small>{t('This account was removed.','الحساب ده اتحذف.')}</small><button type="button" className="text-button" disabled={busy} onClick={()=>changeTarget(target.accountId,null)}>{t('Remove target','إزالة الحساب')}</button>
            </div>)}
          </div>
        </section>
      </>}
      {entry.kind==='draft'&&<section className="draft-section">
        <h3>{t('Review','المراجعة')}</h3>
        <label>{t('Review decision','قرار المراجعة')}<select value={entry.reviewStatus??(item.scheduledAt?'approved':'pending')} disabled={busy}
          onChange={event=>setEntry({...entry,reviewStatus:event.target.value as Entry['reviewStatus']})}>
          <option value="pending">{t('Pending review','بانتظار المراجعة')}</option>
          <option value="needs-revision">{t('Needs revision','يحتاج تعديل')}</option>
          <option value="approved">{t('Approved','معتمد')}</option>
        </select></label>
        <label>{t('Review note','ملاحظة المراجعة')}<textarea rows={2} maxLength={1000} disabled={busy}
          value={entry.reviewNote??''} onChange={event=>setEntry({...entry,reviewNote:event.target.value})}/></label>
      </section>}
      <section className="draft-section">
        <h3>{t('Schedule','الجدولة')}</h3>
        {entry.kind==='draft'&&<div className="segmented" role="group" aria-label={t('Quick schedule','الجدولة السريعة')}>
          {([['hour',t('In one hour','بعد ساعة')],['morning',t('Tomorrow morning','بكرة الصبح')],['week',t('In one week','بعد أسبوع')],['none',t('No time','بدون موعد')]] as const)
            .map(([key,label])=><button type="button" key={key} disabled={busy} onClick={()=>quickTime(key)}>{label}</button>)}
        </div>}
        {entry.kind==='draft'&&entry.suggestedAt&&<div className="dialog-actions">
          <small>{t('Suggested time','الموعد المقترح')} · {new Date(entry.suggestedAt).toLocaleString()}</small>
          <button type="button" className="secondary" disabled={busy} onClick={()=>{
            const slot=localDateTime(new Date(entry.suggestedAt!));
            setDate(slot.date);setTime(slot.time);
          }}>{t('Use suggested time','استخدم الموعد المقترح')}</button>
        </div>}
        <div className="form-pair">
          <label>{t('Planned date','التاريخ المخطط')}<input type="date" disabled={busy} value={date} onChange={event=>setDate(event.target.value)}/></label>
          {entry.kind==='draft'&&<label>{t('Local time','الوقت المحلي')}<input type="time" disabled={busy} value={time} onChange={event=>setTime(event.target.value)}/></label>}
        </div>
        {entry.kind==='draft'&&<label>{t('Remind me','ذكّرني')}<select disabled={busy} value={entry.remindMinutes??15} onChange={event=>setEntry({...entry,remindMinutes:Number(event.target.value) as Entry['remindMinutes']})}>
          <option value={0}>{t('At the scheduled time','في موعد النشر')}</option>
          <option value={15}>{t('15 minutes before','قبل ١٥ دقيقة')}</option>
          <option value={30}>{t('30 minutes before','قبل ٣٠ دقيقة')}</option>
          <option value={60}>{t('1 hour before','قبل ساعة')}</option>
          <option value={1440}>{t('1 day before','قبل يوم')}</option>
        </select></label>}
        {entry.kind==='draft'&&<label className="check"><input type="checkbox" disabled={busy} checked={Boolean(entry.pinned)}
          onChange={event=>setEntry({...entry,pinned:event.target.checked})}/>{t('Pin this draft','ثبّت المسودة في الأعلى')}</label>}
        {entry.kind==='draft'&&exists&&<div className="dialog-actions">
          {entry.publishedAt&&<small>{t('Recorded publishing time','وقت النشر المسجّل')} · {new Date(entry.publishedAt).toLocaleString()}
            {entry.scheduledAt&&entry.publishedAt>entry.scheduledAt?' · '+t('Published after its scheduled time','اتنشر بعد الموعد'):''}</small>}
          <button type="button" className="secondary" disabled={busy} onClick={markPublished}>
            {entry.publishedAt?t('Return to draft','رجّع كمسودة'):t('Record as published','سجّل إنه اتنشر')}
          </button>
        </div>}
      </section>
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="dialog-actions">
        {exists&&<button className="danger" type="button" disabled={busy||disabled} onClick={()=>void erase()}><Trash2 size={16}/>{t('Delete','حذف')}</button>}
        {exists&&item.kind==='draft'&&<button type="button" className="secondary" disabled={busy||disabled} onClick={duplicate}>
          {t('Duplicate saved draft','اعمل نسخة من المسودة المحفوظة')}</button>}
        <button type="button" className="secondary" onClick={()=>void navigator.clipboard.writeText(entry.body).then(()=>report(t('Copied','تم النسخ'))).catch(reason=>setError(String(reason)))}>{entry.kind==='draft'?t('Copy caption','نسخ الكابشن'):t('Copy content','نسخ المحتوى')}</button>
        {entry.kind==='draft'&&typeof navigator.share==='function'&&<button type="button" className="secondary" disabled={busy}
          onClick={()=>void (images.length&&!shareFiles?prepareShare():shareDraft())}>
          {images.length&&!shareFiles?t('Prepare attachments for sharing','جهّز المرفقات للمشاركة'):t('Share post','شارك المنشور')}
        </button>}
        {entry.kind==='draft'&&date&&time&&<button type="button" className="secondary" onClick={()=>{const parsed=parse();if(parsed)exportReminder(parsed,t);}}><CalendarPlus size={16}/>{t('Export reminder','صدّر التذكير')}</button>}
        <button className="primary" disabled={busy||disabled}>{busy?t('Saving…','جارٍ الحفظ…'):t('Save','حفظ')}</button>
      </div>
    </form>
  </Modal>;
}

function ImageTile({image,file,scope,t,busy,remove}:{
  image:DraftImage;file?:File;scope:ImageScope;t:Text;busy:boolean;remove:()=>void;
}){
  const [preview,setPreview]=useState<{url:string;blob:Blob}|null>(null);
  const [unavailable,setUnavailable]=useState(false);
  useEffect(()=>{
    let disposed=false;
    let url='';
    void (file?Promise.resolve(file):readDraftImage(image,scope)).then(blob=>{
      if(disposed)return;
      if(!blob){setUnavailable(true);return;}
      url=URL.createObjectURL(blob);
      setPreview({url,blob});
    }).catch(()=>{if(!disposed)setUnavailable(true);});
    return ()=>{disposed=true;if(url)URL.revokeObjectURL(url);};
  },[image.id,file,scope.memberId,scope.localId]);
  return <div className="draft-image">
    {preview?(preview.blob.type.startsWith('video/')||image.mime?.startsWith('video/')
      ?<video controls preload="metadata" src={preview.url} aria-label={image.name}/>
      :<img src={preview.url} alt={image.name}/>):<div className="draft-image-placeholder">{unavailable?t('Media unavailable','الوسائط غير متاحة'):t('Loading media…','جارٍ تحميل الوسائط…')}</div>}
    <div className="draft-image-actions"><small title={image.name}>{image.name}</small>
      {preview&&<IconButton label={preview.blob.type.startsWith('video/')?t('Download video','تنزيل الفيديو'):t('Download image','تنزيل الصورة')} click={()=>downloadBlob(preview.blob,image.name)}><ArrowDownToLine size={15}/></IconButton>}
      <button className="icon-button" type="button" disabled={busy} aria-label={t('Remove attachment','إزالة المرفق')} onClick={remove}><X size={17}/></button>
    </div>
  </div>;
}
