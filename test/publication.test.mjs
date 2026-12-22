import {test} from 'node:test';
import assert from 'node:assert/strict';
import {batchPublicationSlots,needsScheduleApproval,publicationStatus,quickPublicationTime} from '../shared/publication.mjs';

test('batch scheduling skips elapsed and occupied slots for the selected account',()=>{
  const time=(day,hour)=>new Date(2026,11,day,hour).toISOString();
  const entries=[
    {scheduledAt:time(22,14),targets:[{accountId:'first'}]},
    {scheduledAt:time(22,18),targets:[{accountId:'other'}]}
  ];
  assert.deepEqual(batchPublicationSlots(entries,3,'first','2026-12-22',['18:00','08:00','14:00','18:00'],
    Date.parse(time(22,9))),[time(22,18),time(23,8),time(23,14)]);
  assert.deepEqual(batchPublicationSlots(entries,1,'first','2026-12-22',['24:00'],Date.parse(time(22,9))),[]);
});

test('legacy schedules become due and review decisions take precedence',()=>{
  const entry={scheduledAt:'2026-12-22T12:00:00.000Z'};
  const due=Date.parse(entry.scheduledAt);
  assert.equal(publicationStatus(entry,due-1),'scheduled');
  assert.equal(publicationStatus(entry,due),'due');
  assert.equal(publicationStatus({...entry,reviewStatus:'needs-revision'},due),'needs-revision');
  assert.equal(publicationStatus({...entry,targets:[{published:true}]},due),'published');
});

test('only a new or changed time requires approval',()=>{
  const scheduled={scheduledAt:'2026-12-22T12:00:00.000Z'};
  assert.equal(needsScheduleApproval(scheduled,{}),true);
  assert.equal(needsScheduleApproval({...scheduled,reviewStatus:'approved'},{}),false);
  assert.equal(needsScheduleApproval({...scheduled,reviewStatus:'needs-revision'},scheduled),false);
});

test('quick scheduling uses the local morning and records publication without requiring a target',()=>{
  const now=new Date(2026,11,22,13,25).getTime();
  assert.equal(quickPublicationTime('hour',now).getTime(),now+3600000);
  assert.equal(quickPublicationTime('morning',now).getTime(),new Date(2026,11,23,8).getTime());
  assert.equal(quickPublicationTime('week',now).getTime(),new Date(2026,11,29,13,25).getTime());
  assert.equal(publicationStatus({publishedAt:new Date(now).toISOString()},now),'published');
});
