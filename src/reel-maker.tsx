import {useEffect,useRef,useState} from 'react';
import {Download,Video} from 'lucide-react';
import {reelFormat,renderBrowserReel} from './browser-reel';
import {downloadBlob} from './scheduling';
import type {Text} from './ui';

export function ReelMaker({t,onDraft,disabled}:{t:Text;onDraft:(text:string,file:File)=>void;disabled:boolean}){
  const [image,setImage]=useState<File|null>(null);
  const [audio,setAudio]=useState<File|null>(null);
  const [caption,setCaption]=useState('');
  const [seconds,setSeconds]=useState(5);
  const [result,setResult]=useState<{file:File;caption:string;url:string}|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const pending=useRef<AbortController|null>(null);
  const supported=reelFormat();
  useEffect(()=>()=>pending.current?.abort(),[]);
  useEffect(()=>()=>{if(result)URL.revokeObjectURL(result.url);},[result]);

  async function render(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!image||!supported||disabled||pending.current)return;
    setResult(null);setError('');setBusy(true);
    const controller=new AbortController();
    pending.current=controller;
    try{
      const file=await renderBrowserReel({image,audio,caption,seconds,signal:controller.signal});
      if(!controller.signal.aborted)setResult({file,caption,url:URL.createObjectURL(file)});
    }catch(reason){
      setError(reason instanceof DOMException&&reason.name==='AbortError'?
        t('Export stopped. Keep this tab visible while creating the reel.','التصدير وقف. خلّي التبويب مفتوح وقدّامك أثناء إنشاء الريلز.'):
        t('Could not export the reel. Try another image, audio file, or browser.','تعذّر تصدير الريلز. جرّب صورة أو صوت أو متصفح تاني.'));
    }finally{
      pending.current=null;
      setBusy(false);
    }
  }

  function selectFile(event:React.ChangeEvent<HTMLInputElement>,kind:'image'|'audio'){
    const file=event.target.files?.[0]??null;
    const valid=!file||file.size>0&&file.size<=8*1024*1024&&
      (kind==='image'?['image/jpeg','image/png','image/webp'].includes(file.type):file.type.startsWith('audio/'));
    (kind==='image'?setImage:setAudio)(valid?file:null);
    if(!valid)event.target.value='';
    setError(valid?'':t('Choose a supported file up to 8 MB.','اختار ملف مدعوم حجمه لحد ٨ ميجابايت.'));
  }

  return <section className="settings-card localai-panel reel-maker">
    <div className="section-head"><h2 className="card-title"><Video size={21}/>{t('Create a reel from a photo','اعمل ريلز من صورة')}</h2></div>
    <p className="hint">{t('Turn a photo into a vertical clip with zoom, on-screen text and optional audio. Export runs on this device.',
      'حوّل صورة لفيديو عمودي بحركة تقريب ونص على الشاشة، وتقدر تضيف صوت. التصدير بيتم على جهازك.')}</p>
    {!supported?<p role="status">{t('Video export is unavailable in this browser.','تصدير الفيديو غير متاح في المتصفح ده.')}</p>:
      <form className="form" onSubmit={render}>
        <div className="form-pair">
          <label>{t('Photo','الصورة')}<input type="file" required accept="image/jpeg,image/png,image/webp"
            disabled={busy} onChange={event=>selectFile(event,'image')}/></label>
          <label>{t('Audio (optional)','صوت اختياري')}<input type="file" accept="audio/*"
            disabled={busy} onChange={event=>selectFile(event,'audio')}/></label>
        </div>
        <label>{t('On-screen text','نص على الفيديو')}<input value={caption} maxLength={110}
          disabled={busy} onChange={event=>setCaption(event.target.value)}/></label>
        <label>{t('Duration','مدة الفيديو')}<select value={seconds} disabled={busy} onChange={event=>setSeconds(Number(event.target.value))}>
          {[5,8,12].map(duration=><option key={duration} value={duration}>{t(duration+' seconds',duration+' ثواني')}</option>)}
        </select></label>
        <button className="primary" disabled={busy||disabled||!image}><Video size={17}/>{busy?t('Exporting…','جارٍ التصدير…'):t('Create reel','أنشئ الريلز')}</button>
        {busy&&<button type="button" className="secondary" onClick={()=>pending.current?.abort()}>{t('Cancel','إلغاء')}</button>}
      </form>}
    {error&&<p className="error" role="alert">{error}</p>}
    {result&&<div className="localai-result">
      <video src={result.url} controls playsInline/>
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={()=>downloadBlob(result.file,result.file.name)}><Download size={16}/>{t('Download','نزّل الفيديو')}</button>
        <button type="button" className="secondary" onClick={()=>onDraft(result.caption,result.file)} disabled={disabled}>{t('Use in a new draft','استخدم في مسودة جديدة')}</button>
      </div>
      {result.file.type==='video/webm'&&<small>{t('This browser exported WebM. Check that your destination supports it.',
        'المتصفح صدّر بصيغة WebM. تأكد إن المنصة اللي هتنشر عليها بتقبلها.')}</small>}
    </div>}
  </section>;
}
