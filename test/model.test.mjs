import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {externalOnly,initialState,partition,stateSchema,webUrl} from '../shared/model.mjs';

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
