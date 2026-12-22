import {test} from 'node:test';
import assert from 'node:assert/strict';
import {needsScheduleApproval,publicationStatus,quickPublicationTime} from '../shared/publication.mjs';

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
