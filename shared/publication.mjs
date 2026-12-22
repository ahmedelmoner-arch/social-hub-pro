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
