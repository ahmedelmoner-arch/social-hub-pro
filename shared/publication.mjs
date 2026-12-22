export function publicationStatus(entry,now){
  if(entry.publishedAt||entry.targets?.length&&entry.targets.every(target=>target.published))return 'published';
  if(entry.reviewStatus==='needs-revision')return 'needs-revision';
  if(entry.reviewStatus==='pending')return 'pending';
  if(!entry.scheduledAt)return entry.reviewStatus==='approved'?'approved':'draft';
  return Date.parse(entry.scheduledAt)<=now?'due':'scheduled';
}

export function quickPublicationTime(option,now){
  const time=new Date(now);
  if(option==='hour')time.setTime(time.getTime()+3600000);
  if(option==='week')time.setDate(time.getDate()+7);
  if(option==='morning'){
    time.setDate(time.getDate()+1);
    time.setHours(8,0,0,0);
  }
  return time;
}

export function needsScheduleApproval(entry,previous){
  return Boolean(entry.scheduledAt&&entry.scheduledAt!==previous?.scheduledAt&&entry.reviewStatus!=='approved');
}

export function batchPublicationSlots(entries,count,accountId,start,times,now){
  const clockTimes=[...new Set(times)].sort();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!clockTimes.length||
    clockTimes.some(time=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)))return [];
  const firstDay=new Date(start+'T12:00:00');
  if(Number.isNaN(firstDay.getTime()))return [];
  const today=new Date(now);
  today.setHours(12,0,0,0);
  const day=firstDay<today?today:firstDay;
  const reserved=new Set(entries.filter(entry=>entry.scheduledAt&&
    (entry.targets??[]).some(target=>target.accountId===accountId))
    .map(entry=>Math.floor(Date.parse(entry.scheduledAt)/60000)));
  const slots=[];
  while(slots.length<count){
    for(const time of clockTimes){
      const [hours,minutes]=time.split(':').map(Number);
      const slot=new Date(day);
      slot.setHours(hours,minutes,0,0);
      if(slot<=now||slot.getHours()!==hours||reserved.has(Math.floor(slot/60000)))continue;
      slots.push(slot.toISOString());
      if(slots.length===count)break;
    }
    day.setDate(day.getDate()+1);
  }
  return slots;
}
