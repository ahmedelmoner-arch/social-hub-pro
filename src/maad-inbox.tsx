import {useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {z} from 'zod';
import {cloud} from './cloud';
import {draftImageTypes,draftVideoTypes,maxDraftImages} from './draft-images';
import type {DraftImage} from './draft-images';
import type {QueuedImage} from './draft-editor';
import type {Entry} from './types';
import {Modal} from './ui';
import type {Text} from './ui';

const source=z.object({
  id:z.uuid(),seq:z.number().int().positive().max(999999999999999),
  kind:z.enum(['text','photo','reel']),caption:z.string().max(60000),
  suggested_at:z.number().int().min(0).max(4102444800000),
  media:z.array(z.object({id:z.string().regex(/^[0-9a-f]{64}$/),mime:z.string(),size:z.number().int().positive()})).max(12)
});
type Draft=z.infer<typeof source>;
export type PreparedMaadDraft={entry:Entry;files:QueuedImage[]};
const MAX_IMAGE_BYTES=8*1024*1024;
const addressPreference='social-hub-owner-inbox-address';

function supported(draft:Draft){
  if(draft.caption.length>50000)return false;
  if(draft.kind==='reel')return draft.media.length===1&&draftVideoTypes.includes(draft.media[0].mime)&&draft.media[0].size<=25*1024*1024;
  return draft.media.length<=maxDraftImages&&draft.media.every(file=>draftImageTypes.includes(file.mime)&&file.size<=MAX_IMAGE_BYTES);
}

export function MaadInbox({t,existing,close,select,importAll}:{
  t:Text;existing:ReadonlySet<string>;close:()=>void;select:(entry:Entry,files:QueuedImage[])=>void;
  importAll:(drafts:AsyncIterable<PreparedMaadDraft>)=>Promise<boolean>;
}){
  const [key,setKey]=useState('');
  const [address,setAddress]=useState(()=>{
    try{return localStorage.getItem(addressPreference)??'';}
    catch{return '';}
  });
  const [drafts,setDrafts]=useState<Draft[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [more,setMore]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [progress,setProgress]=useState('');
  const importIds=useRef(new Map<string,string>());
  const readKey=key.trim().replace(/^Bearer\s+/i,'');
  const validKey=/^[A-Za-z0-9_-]{32,160}$/.test(readKey);
  const inbox=address.trim();

  async function readPage(after:number){
      if(!validKey)throw new Error(t('Enter the inbox read key in its original format.','اكتب مفتاح قراءة الصندوق بصيغته الأصلية.'));
      if(!inbox)throw new Error(t('Enter an inbox name or address.','اكتب اسم الصندوق أو رابطه.'));
      const result=await cloud.functions.invoke('maad-inbox',{body:{key:readKey,address:inbox,action:'list',after}});
      if(result.error){
        const response=result.error.context;
        const detail=response instanceof Response?await response.json().catch(()=>null):null;
        if(['invalid_key','key_rejected_by_inbox'].includes(detail?.error)){
          throw new Error(t('This inbox rejected the read key. Check that you selected the address where the key was issued.',
            'الصندوق ده رفض المفتاح. تأكد إنك مختار نفس عنوان الصندوق اللي أخدت منه مفتاح القراءة.'));
        }
        if(detail?.error==='invalid_key_format')throw new Error(t('The read key format is invalid.','صيغة مفتاح القراءة غير صالحة.'));
        if(detail?.error==='unknown_inbox')throw new Error(t('Use a Workers or Pages inbox address.','اكتب رابط صندوق على Cloudflare Workers أو Pages.'));
        if(['owner_required','unauthorized'].includes(detail?.error)){
          throw new Error(t('Sign in as the platform owner and try again.','سجّل الدخول بحساب الأدمن وجرّب تاني.'));
        }
        throw new Error(t('Could not read the inbox. Try again.','تعذّر قراءة صندوق الوارد. جرّب تاني.'));
      }
      const next=source.array().max(20).parse(result.data.items);
      if(next.some((draft,index)=>draft.seq<=(index?next[index-1].seq:after))){
        throw new Error(t('The inbox returned an invalid page.','صندوق الوارد رجّع صفحة بترتيب غير صالح.'));
      }
      if(typeof result.data.address==='string'){
        try{localStorage.setItem(addressPreference,result.data.address);}catch{/* the current import can still continue */}
      }
      return next;
  }

  async function list(event:FormEvent<HTMLFormElement>,append=false){
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');setProgress('');
    try{
      const next=await readPage(append?(drafts.at(-1)?.seq??0):0);
      setDrafts(current=>append?[...current,...next]:next);
      setMore(next.length===20);setLoaded(true);
    }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }

  async function prepare(draft:Draft,reusableIds=false):Promise<PreparedMaadDraft>{
      const files:QueuedImage[]=[];
      for(const media of draft.media){
        const result=await cloud.functions.invoke<Blob>('maad-inbox',{body:{key:readKey,address:inbox,action:'media',mediaId:media.id}});
        if(result.error||!(result.data instanceof Blob)||result.data.size!==media.size){
          throw new Error(t('Could not download an attachment from the source draft.','تعذّر تنزيل مرفق من المسودة الأصلية.'));
        }
        const extension=media.mime.split('/')[1].replace('jpeg','jpg').replace('quicktime','mov');
        const name='maad-media-'+(files.length+1)+'.'+extension;
        const mediaKey=draft.id+':'+files.length+':'+media.id;
        const id=reusableIds?importIds.current.get(mediaKey)??crypto.randomUUID():crypto.randomUUID();
        if(reusableIds)importIds.current.set(mediaKey,id);
        files.push({image:{id,name,mime:media.mime as DraftImage['mime']},file:new File([result.data],name,{type:media.mime})});
      }
      const title=draft.caption.split(/\r?\n/).find(line=>line.trim())?.trim().slice(0,100)||t('Imported draft','مسودة مستوردة');
      return {entry:{id:draft.id,kind:'draft',title,body:draft.caption,date:'',reviewStatus:'pending',
        suggestedAt:draft.suggested_at?new Date(draft.suggested_at).toISOString():undefined,images:files.map(item=>item.image)},files};
  }

  async function importDraft(draft:Draft){
    if(busy||!supported(draft)||existing.has(draft.id))return;
    setBusy(true);setError('');
    try{
      const {entry,files}=await prepare(draft);
      select(entry,files);
    }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }

  async function importInbox(){
    if(busy||!validKey||!inbox)return;
    setBusy(true);setError('');setProgress(t('Reading all inbox pages…','جارٍ قراءة كل صفحات الصندوق…'));
    let imported=0,duplicates=0,unsupported=0;
    const seen=new Set(existing);
    async function* collect(){
      let after=0;
      for(;;){
        const page=await readPage(after);
        for(const draft of page){
          if(seen.has(draft.id)){duplicates++;continue;}
          seen.add(draft.id);
          if(!supported(draft)){unsupported++;continue;}
          setProgress(t('Preparing draft '+(imported+1),'جارٍ تجهيز المسودة رقم '+(imported+1)));
          yield await prepare(draft,true);
          imported++;
        }
        if(page.length<20)return;
        after=page[page.length-1].seq;
      }
    }
    try{
      if(!await importAll(collect()))throw new Error(t('Could not save the import. Retry to continue.','تعذّر حفظ الدفعة. جرّب الاستيراد مرة تانية.'));
      importIds.current.clear();
      setProgress(t('Imported '+imported+' · Already present '+duplicates+' · Unsupported '+unsupported,
        'تم استيراد '+imported+' · موجودة بالفعل '+duplicates+' · تجاوزت الحدود '+unsupported));
    }catch(reason){
      setProgress('');
      setError(reason instanceof Error?reason.message:String(reason));
    }finally{setBusy(false);}
  }

  return <Modal title={t('Maad Alnashr inbox','صندوق وارد معاد النشر')} close={()=>!busy&&close()} className="draft-dialog">
    <p className="hint">{t('Imports from the linked inbox. Suggested times stay pending review.',
      'الاستيراد من صندوق الوارد المرتبط. المواعيد بتتحفظ كمواعيد مقترحة لحد المراجعة.')}</p>
    <form className="form" onSubmit={list}>
      <label>{t('Inbox name or address','اسم صندوق الوارد أو رابطه')}
        <input dir="ltr" required value={address} maxLength={500} autoComplete="off" spellCheck={false} disabled={busy} onChange={event=>{
          setAddress(event.target.value);setKey('');setDrafts([]);setLoaded(false);setMore(false);setError('');setProgress('');
        }}/>
      </label>
      <p className="hint">{t('Enter the Worker name in your namespace, or paste a full Workers or Pages address.',
        'اكتب اسم الصندوق لو على Workers في حسابك، أو الصق رابط Workers أو Pages كامل.')}</p>
      <label>{t('Inbox read key','مفتاح قراءة صندوق الوارد')}<input type="password" dir="ltr" required
        maxLength={200} autoComplete="off" value={key} disabled={busy} onChange={event=>{
          setKey(event.target.value);setDrafts([]);setLoaded(false);setMore(false);setError('');setProgress('');
        }}/></label>
      <div className="dialog-actions">
        <button className="primary" disabled={busy}>{t('Read inbox','اقرأ الصندوق')}</button>
        <button type="button" className="secondary" disabled={busy||!validKey||!inbox} onClick={()=>void importInbox()}>
          {t('Import the entire inbox','استورد كل مسودات الصندوق')}
        </button>
      </div>
    </form>
    {error&&<p className="error" role="alert">{error}</p>}
    {progress&&<p role="status">{progress}</p>}
    {loaded&&!drafts.length&&<p>{t('No drafts in this inbox yet.','صندوق الوارد فاضي حاليًا.')}</p>}
    {drafts.map(draft=><section className="notice" key={draft.id}>
      <strong>{draft.caption.slice(0,160)||t('Draft without caption','مسودة من غير كابشن')}</strong>
      {draft.suggested_at>0&&<small>{t('Suggested time','الموعد المقترح')} · {new Date(draft.suggested_at).toLocaleString()}</small>}
      {supported(draft)?
        <button className="secondary" disabled={busy||existing.has(draft.id)} onClick={()=>void importDraft(draft)}>
          {existing.has(draft.id)?t('Already imported','مستوردة بالفعل'):t('Open as draft','افتح كمسودة')}
        </button>:<small>{t('This draft exceeds the current text or media limits.','المسودة بتتجاوز حدود النص أو الوسائط الحالية.')}</small>}
    </section>)}
    {more&&<form onSubmit={event=>void list(event,true)}><button className="secondary" disabled={busy}>{t('Load more','حمّل المزيد')}</button></form>}
  </Modal>;
}
