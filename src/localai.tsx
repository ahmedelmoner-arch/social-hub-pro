import {useEffect,useState} from 'react';
import {Download,Sparkles} from 'lucide-react';
import {cloud} from './cloud';
import {downloadBlob} from './scheduling';
import type {Text} from './ui';
import {ReelMaker} from './reel-maker';

const modes={
  text:['Write text','كتابة وكابشن'],
  vision:['Describe an image','وصف صورة'],
  image:['Generate an image','إنشاء صورة'],
  edit:['Edit an image','تعديل صورة'],
  speech:['Generate voice-over','تعليق صوتي'],
  transcribe:['Transcribe audio','تفريغ الصوت'],
  music:['Generate music or sound','موسيقى ومؤثرات'],
  video:['Generate a short video','فيديو قصير']
} as const;
type Mode=keyof typeof modes;
type Result={text:string}|{file:File};
const images='image/png,image/jpeg,image/webp';
const audio='audio/mpeg,audio/wav,audio/x-wav,audio/ogg,audio/mp4,audio/webm,audio/flac';
const extensions:Record<string,string>={
  'image/png':'png','image/jpeg':'jpg','video/mp4':'mp4','audio/mpeg':'mp3','audio/wav':'wav',
  'audio/x-wav':'wav','audio/ogg':'ogg','audio/mp4':'m4a','audio/webm':'webm','audio/flac':'flac'
};

export function LocalAI({t,onDraft,disabled}:{t:Text;onDraft:(text:string,file?:File)=>void;disabled:boolean}){
  const [available,setAvailable]=useState<Mode[]|null>(null);
  const [mode,setMode]=useState<Mode>('text');
  const [prompt,setPrompt]=useState('');
  const [file,setFile]=useState<File|null>(null);
  const [result,setResult]=useState<Result|null>(null);
  const [mediaUrl,setMediaUrl]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [refresh,setRefresh]=useState(0);
  const requiresFile=mode==='vision'||mode==='edit'||mode==='transcribe';
  const acceptsFile=requiresFile||mode==='video';
  const outputFile=result&&'file' in result?result.file:null;

  async function errorMessage(error:{context?:unknown}){
    const detail=error.context instanceof Response?await error.context.json().catch(()=>null):null;
    switch(detail?.error){
      case 'plan_required':return t('An active plan with LocalAI is required.','LocalAI يحتاج اشتراك ساري في خطة مفعّل فيها.');
      case 'daily_limit':return t('You reached your daily generation limit.','وصلت للحد اليومي للتوليد.');
      case 'generation_timeout':return t('The model did not finish before the request timed out.','النموذج ما خلّصش قبل انتهاء مهلة الطلب.');
      case 'result_too_large':return t('The output exceeds the file size limit.','حجم الملف الناتج أكبر من الحد المسموح.');
      case 'invalid_input':return t('Check the prompt and attached file.','راجع الوصف والملف اللي رفعته.');
      case 'not_configured':case 'model_unavailable':return t('The LocalAI server or model is not configured.','سيرفر LocalAI أو النموذج لسه مش متجهّز.');
      case 'unauthorized':return t('Sign in again to use LocalAI.','سجّل الدخول من جديد عشان تستخدم LocalAI.');
      default:return t('LocalAI could not complete the request.','LocalAI ما قدرش يكمّل الطلب.');
    }
  }

  useEffect(()=>{
    let active=true;
    setAvailable(null);setError('');
    void cloud.functions.invoke<{modes:Mode[]}>('localai',{body:{mode:'status'}}).then(async response=>{
      if(response.error){
        const message=await errorMessage(response.error);
        if(active){setAvailable([]);setError(message);}
        return;
      }
      if(!active)return;
      const configured=Array.isArray(response.data?.modes)?response.data.modes.filter(key=>Object.hasOwn(modes,key)):[];
      setAvailable(configured);
      if(configured[0])setMode(configured[0]);
    });
    return ()=>{active=false;};
  },[refresh]);

  useEffect(()=>{
    if(!outputFile){setMediaUrl('');return;}
    const url=URL.createObjectURL(outputFile);
    setMediaUrl(url);
    return ()=>URL.revokeObjectURL(url);
  },[outputFile]);

  async function generate(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||disabled||!available?.includes(mode))return;
    setBusy(true);setError('');setResult(null);
    try{
      const data=new FormData();
      data.set('mode',mode);data.set('prompt',prompt.trim());
      if(file&&acceptsFile)data.set('file',file);
      const response=await cloud.functions.invoke('localai',{body:data});
      if(response.error){setError(await errorMessage(response.error));return;}
      const media=response.response?.headers.get('x-localai-media-type')??'';
      if(response.data instanceof Blob&&Object.hasOwn(extensions,media)){
        setResult({file:new File([response.data],'localai.'+extensions[media],{type:media})});
      }else if(typeof response.data?.text==='string'){
        setResult({text:response.data.text});
      }else setError(t('LocalAI returned an unexpected result.','LocalAI رجّع نتيجة بصيغة غير متوقعة.'));
    }catch{setError(t('Could not connect to LocalAI.','تعذّر الاتصال بـ LocalAI.'));}
    finally{setBusy(false);}
  }

  return <div className="localai-tools">
    <ReelMaker {...{t,onDraft,disabled}}/>
    <section className="settings-card localai-panel">
    <div className="section-head"><h2 className="card-title"><Sparkles size={21}/>LocalAI</h2></div>
    {available===null&&<p role="status">{t('Checking available models…','جارٍ مراجعة النماذج المتاحة…')}</p>}
    {available?.length===0&&!error&&<p role="status">{t('No LocalAI models are connected yet.','سيرفر LocalAI والنماذج لسه مش متوصلين.')}</p>}
    {available?.length===0&&<button type="button" className="secondary" onClick={()=>setRefresh(value=>value+1)}>{t('Refresh availability','راجع الاتصال')}</button>}
    {Boolean(available?.length)&&<form className="form" onSubmit={generate}>
      <label>{t('Tool','الأداة')}<select value={mode} disabled={busy} onChange={event=>{
        setMode(event.target.value as Mode);setFile(null);setResult(null);setError('');
      }}>{available?.map(key=><option key={key} value={key}>{t(modes[key][0],modes[key][1])}</option>)}</select></label>
      {mode!=='transcribe'&&<label>{t('Prompt','الوصف أو النص')}<textarea required maxLength={4000} rows={4}
        value={prompt} disabled={busy} onChange={event=>setPrompt(event.target.value)}/></label>}
      {acceptsFile&&<label>{mode==='transcribe'?t('Audio file','ملف صوت'):t('Reference image','صورة مرجعية')}
        <input key={mode} type="file" accept={mode==='transcribe'?audio:images} required={requiresFile} disabled={busy}
          onChange={event=>{
            const item=event.target.files?.[0]??null;
            if(item&&item.size>8*1024*1024){
              event.target.value='';setFile(null);setError(t('Files must be 8 MB or smaller.','الحد الأقصى للملف ٨ ميجابايت.'));
              return;
            }
            setFile(item);setError('');
          }}/>
      </label>}
      <button type="submit" className="primary" disabled={busy||disabled}><Sparkles size={17}/>
        {busy?t('Generating…','جارٍ التوليد…'):t('Run LocalAI','شغّل LocalAI')}
      </button>
    </form>}
    {error&&<p className="error" role="alert">{error}</p>}
    {result&&'text' in result&&<div className="localai-result">
      <label>{t('Result','النتيجة')}<textarea readOnly value={result.text} rows={6}/></label>
      <button type="button" className="secondary" disabled={disabled} onClick={()=>onDraft(result.text)}>{t('Use in a new draft','استخدم في مسودة جديدة')}</button>
    </div>}
    {outputFile&&mediaUrl&&<div className="localai-result">
      {outputFile.type.startsWith('audio/')?<audio controls src={mediaUrl}/>:
        outputFile.type.startsWith('video/')?<video controls src={mediaUrl}/>:<img src={mediaUrl} alt={t('LocalAI result','نتيجة LocalAI')}/>}
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={()=>downloadBlob(outputFile,outputFile.name)}><Download size={16}/>{t('Download','نزّل الملف')}</button>
        {!outputFile.type.startsWith('audio/')&&<button type="button" className="secondary" disabled={disabled} onClick={()=>onDraft('',outputFile)}>
          {t('Use in a new draft','استخدم في مسودة جديدة')}
        </button>}
      </div>
    </div>}
    </section>
  </div>;
}
