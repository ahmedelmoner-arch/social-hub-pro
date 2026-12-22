import type {Entry} from './types';
import type {Text} from './ui';

export function localDateTime(value:Date){
  const pad=(part:number)=>String(part).padStart(2,'0');
  return {
    date:value.getFullYear()+'-'+pad(value.getMonth()+1)+'-'+pad(value.getDate()),
    time:pad(value.getHours())+':'+pad(value.getMinutes())
  };
}

export function draftDate(entry:Entry){
  return entry.scheduledAt?localDateTime(new Date(entry.scheduledAt)).date:entry.date;
}

export function formattedSchedule(entry:Entry,language:string){
  return entry.scheduledAt
    ? new Intl.DateTimeFormat(language,{dateStyle:'medium',timeStyle:'short'}).format(new Date(entry.scheduledAt))
    : entry.date;
}

export function downloadBlob(blob:Blob,name:string){
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function exportReminder(entry:Entry,t:Text){
  if(!entry.scheduledAt)return;
  const stamp=(value:string)=>new Date(value).toISOString().replace(/[-:]|\.\d{3}/g,'');
  const escape=(value:string)=>value.replace(/[\\;,]/g,'\\$&').replace(/\r\n|\r|\n/g,'\\n');
  const event=[
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Social Hub Pro//Content Studio//EN',
    'BEGIN:VEVENT','UID:'+entry.id+'@socialhub','DTSTAMP:'+stamp(new Date().toISOString()),
    'DTSTART:'+stamp(entry.scheduledAt),'SUMMARY:'+escape(entry.title),'URL:'+draftLink(entry.id),
    'DESCRIPTION:'+escape(t('Open Social Hub Pro to review and publish the scheduled draft.','افتح Social Hub Pro لمراجعة المسودة المجدولة ونشرها.')),
    'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+escape(t('Publishing reminder','تذكير بالنشر')),
    'TRIGGER:'+((entry.remindMinutes??15)===0?'PT0M':'-PT'+(entry.remindMinutes??15)+'M'),
    'END:VALARM','END:VEVENT','END:VCALENDAR'
  ].join('\r\n')+'\r\n';
  downloadBlob(new Blob([event],{type:'text/calendar;charset=utf-8'}),'social-hub-reminder.ics');
}

function draftLink(id:string){
  const url=new URL('./',location.href);
  url.searchParams.set('draft',id);
  return url.href;
}

export async function notifySchedule(title:string,body:string,draftId?:string){
  if(typeof Notification==='undefined'||Notification.permission!=='granted')return;
  const worker='serviceWorker' in navigator?await navigator.serviceWorker.getRegistration():undefined;
  const url=draftId?draftLink(draftId):undefined;
  if(worker?.active)await worker.showNotification(title,{body,icon:'./icon-192.png',data:{url}});
  else {
    const notification=new Notification(title,{body});
    if(url)notification.onclick=()=>{
      notification.close();
      window.focus();
      window.location.assign(url);
    };
  }
}
