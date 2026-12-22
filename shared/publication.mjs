export function publicationStatus(entry,now){
  if(entry.targets?.length&&entry.targets.every(target=>target.published))return 'published';
  if(entry.reviewStatus==='needs-revision')return 'needs-revision';
  if(entry.reviewStatus==='pending')return 'pending';
  if(!entry.scheduledAt)return entry.reviewStatus==='approved'?'approved':'draft';
  return Date.parse(entry.scheduledAt)<=now?'due':'scheduled';
}

export function needsScheduleApproval(entry,previous){
  return Boolean(entry.scheduledAt&&entry.scheduledAt!==previous?.scheduledAt&&entry.reviewStatus!=='approved');
}
