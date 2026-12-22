import {useState} from 'react';
import {batchPublicationSlots,publicationStatus} from '../shared/publication.mjs';
import {formattedSchedule,localDateTime} from './scheduling';
import type {Account,Entry} from './types';
import {Modal} from './ui';
import type {Text} from './ui';

const defaultTimes='08:00, 11:00, 14:00, 18:00, 21:00';
let lastApprovedTimes=defaultTimes;

export function BatchSchedule({entries,accounts,save,close,t,language,disabled}:{entries:Entry[];accounts:Account[];
  save:(entries:Entry[])=>Promise<boolean>;close:()=>void;t:Text;language:string;disabled:boolean}){
  const candidates=entries.filter(entry=>entry.kind==='draft'&&!entry.scheduledAt&&publicationStatus(entry,Date.now())!=='published');
  const [selected,setSelected]=useState(()=>new Set(candidates.slice(-5).map(entry=>entry.id)));
  const [accountId,setAccountId]=useState(accounts[0]?.id??'');
  const [start,setStart]=useState(()=>localDateTime(new Date()).date);
  const [times,setTimes]=useState(lastApprovedTimes);
  const [preview,setPreview]=useState<{baseline:Entry[];updates:Entry[]}|null>(null);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const ready=!disabled&&!busy&&accounts.some(account=>account.id===accountId);

  function generatePreview(){
    setMessage('');
    const drafts=candidates.filter(entry=>selected.has(entry.id));
    const slots=batchPublicationSlots(entries,drafts.length,accountId,start,times.trim().split(/[,،\s]+/),Date.now());
    if(!slots.length){
      setPreview(null);
      setMessage(t('Choose drafts and enter valid times in HH:MM format.','اختار مسودات واكتب المواعيد بصيغة ساعة:دقيقة.'));
      return;
    }
    setPreview({baseline:entries,updates:drafts.map((draft,index)=>{
      const scheduledAt=slots[index];
      return {...draft,scheduledAt,date:localDateTime(new Date(scheduledAt)).date,reviewStatus:'approved',
        targets:[...(draft.targets??[]).filter(target=>target.accountId!==accountId),{accountId,mode:'manual',published:false}]};
    })});
  }

  async function commit(){
    if(!preview||!ready)return;
    if(preview.baseline!==entries||Date.parse(preview.updates[0].scheduledAt!)<=Date.now()){
      setPreview(null);
      setMessage(t('The drafts or times changed. Preview the schedule again.','المسودات أو المواعيد اتغيّرت. اعمل معاينة جديدة.'));
      return;
    }
    const updates=new Map(preview.updates.map(entry=>[entry.id,entry]));
    setBusy(true);
    try{
      if(await save(entries.map(entry=>updates.get(entry.id)??entry))){
        lastApprovedTimes=times;
        close();
      }
      else setMessage(t('Could not save the schedule.','تعذّر حفظ جدول النشر.'));
    }catch(error){
      setMessage(error instanceof Error?error.message:t('Could not save the schedule.','تعذّر حفظ جدول النشر.'));
    }finally{setBusy(false);}
  }

  return <Modal title={t('Batch scheduling','جدولة دفعة')} close={()=>{if(!busy)close();}}>
    <fieldset disabled={!ready} onChange={()=>setPreview(null)}>
      <label>{t('Publishing account','حساب النشر')}<select value={accountId} onChange={event=>setAccountId(event.target.value)}>
        {accounts.map(account=><option key={account.id} value={account.id}>{account.name} · {account.platform}</option>)}
      </select></label>
      <label>{t('Start date','تاريخ البداية')}<input type="date" value={start} onChange={event=>setStart(event.target.value)}/></label>
      <label>{t('Daily times, separated by commas','المواعيد اليومية، افصل بينها بفاصلة')}
        <input dir="ltr" value={times} onChange={event=>setTimes(event.target.value)}/></label>
      <button type="button" className="secondary" onClick={()=>{setPreview(null);setSelected(new Set(candidates.map(entry=>entry.id)));}}>
        {t('Select all drafts','حدد كل المسودات')}</button>
      {candidates.map(draft=><label className="check" key={draft.id}>
        <input type="checkbox" checked={selected.has(draft.id)} onChange={event=>{
          const next=new Set(selected);
          if(event.target.checked)next.add(draft.id);
          else next.delete(draft.id);
          setSelected(next);
        }}/>{draft.title}</label>)}
    </fieldset>
    <p className="hint">{t('Confirming approves the selected drafts and schedules manual publishing reminders for the chosen account.',
      'الاعتماد بيوافق على المسودات المختارة ويجدول تذكيرات للنشر اليدوي على الحساب المحدد.')}</p>
    {message&&<p role="status">{message}</p>}
    {preview&&<ol>{preview.updates.map(entry=><li key={entry.id}>{entry.title} · {formattedSchedule(entry,language)}</li>)}</ol>}
    <button className="secondary" disabled={!ready||!selected.size} onClick={generatePreview}>{t('Preview schedule','معاينة المواعيد')}</button>
    <button className="primary" disabled={!ready||!preview} onClick={()=>void commit()}>{t('Approve schedule','اعتماد الجدول')}</button>
  </Modal>;
}
