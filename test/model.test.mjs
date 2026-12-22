import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {accountDestination,contentSchema,externalOnly,initialState,mergeLegacyAccounts,partition,prefersSystemBrowser,stateSchema,webUrl} from '../shared/model.mjs';

test('account launch validates the official destination and respects browser preference',()=>{
  const facebook=url=>({platform:'Facebook',url});
  assert.equal(accountDestination(facebook('https://www.facebook.com/profile.php?id=123')).hostname,'www.facebook.com');
  for(const url of ['https://facebook.com.example.net','http://facebook.com','https://facebook.com:444',
    'https://facebook.com/?access_token=placeholder','https://facebook.com/#refresh_token=placeholder']){
    assert.equal(accountDestination(facebook(url)),null,url);
  }
  assert.equal(accountDestination({platform:'Custom',url:'http://127.0.0.1:5000'}).hostname,'127.0.0.1');
  assert.equal(accountDestination({platform:'Custom',url:'http://example.com'}),null);
  assert.equal(prefersSystemBrowser({...facebook('https://www.facebook.com'),openMode:'browser'}),true);
  assert.equal(prefersSystemBrowser(facebook('https://www.facebook.com')),false);
});

test('owner migration merges profiles from another device without overwriting cloud edits',()=>{
  const cloud=[{id:'shared-profile',name:'Cloud name'}];
  const local=[{id:'shared-profile',name:'Old local name'},{id:'phone-profile',name:'Phone profile'}];
  const merged=mergeLegacyAccounts(cloud,local);
  assert.deepEqual(merged,[cloud[0],local[1]]);
  assert.deepEqual(mergeLegacyAccounts(merged,local),merged);
});

test('legacy drafts remain intact and scheduled drafts keep image references and publishing targets',()=>{
  const legacy={id:randomUUID(),kind:'draft',title:'Legacy draft',body:'Caption',date:'2026-12-22'};
  assert.deepEqual(contentSchema.parse(legacy),legacy);
  const updated={...legacy,scheduledAt:'2026-12-22T14:00:00.000Z',remindMinutes:15,
    images:[{id:randomUUID(),name:'cover.png'}],
    targets:[{accountId:randomUUID(),mode:'automatic-requested',published:false}]};
  assert.deepEqual(contentSchema.parse(updated),updated);
  assert.equal(contentSchema.safeParse({...updated,targets:[updated.targets[0],updated.targets[0]]}).success,false);
});

test('persistent partitions remain stable and unique per account',()=>{
  const first=randomUUID();
  assert.equal(partition(first),'persist:social-hub-'+first);
  assert.notEqual(partition(first),partition(randomUUID()));
  assert.throws(()=>partition('arbitrary/session/path'));
});
test('accepts ordinary websites and rejects unsupported schemes and URL credentials',()=>{
  assert.ok(webUrl('https://example.org/profile'));
  for(const value of ['file:///test','javascript:void(0)','https://user:secret@example.org','not a URL']) assert.equal(webUrl(value),null);
});
test('Google sign-in, Gmail and YouTube route to the system browser',()=>{
  for(const domain of ['accounts.google.com','mail.google.com','www.youtube.com','studio.youtube.com','www.youtube.com.']) assert.equal(externalOnly('https://'+domain),true);
  for(const domain of ['youtube.com.example.org','notyoutube.com','facebook.com']) assert.equal(externalOnly('https://'+domain),false);
});
test('configuration has no password fields and rejects duplicate profile IDs',()=>{
  const account={id:randomUUID(),name:'Work',group:'',platform:'Facebook',url:'https://facebook.com',color:'#000000',icon:'f',muted:false,favorite:false,password:'example'};
  const parsed=stateSchema.parse({...initialState,accounts:[account]});
  assert.equal('password' in parsed.accounts[0],false);
  assert.equal(stateSchema.safeParse({...initialState,accounts:[account,account]}).success,false);
});
