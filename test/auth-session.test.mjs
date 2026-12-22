import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAuthSessionStorage} from '../shared/auth-session.mjs';

function storage(){
  const entries=new Map();
  return {
    getItem:key=>entries.get(key)??null,
    setItem:(key,value)=>entries.set(key,value),
    removeItem:key=>entries.delete(key)
  };
}
const key='test-auth-session';
const pending=JSON.stringify({access_token:'pending'});
const verified=JSON.stringify({access_token:'verified'});

test('MFA session remains tab-only until remembering the verified session',()=>{
  const persistent=storage(),tab=storage();
  const current=createAuthSessionStorage(persistent,tab,key);
  const otherTab=createAuthSessionStorage(persistent,storage(),key);
  current.setItem(key,pending);
  current.beginTemporary();
  assert.equal(persistent.getItem(key),null);
  assert.equal(current.getItem(key),pending);
  assert.equal(otherTab.observes({access_token:'pending'}),false);
  current.setItem(key,verified);
  assert.equal(createAuthSessionStorage(persistent,tab,key).getItem(key),verified);
  assert.equal(otherTab.getItem(key),null);
  current.remember();
  assert.equal(tab.getItem(key),null);
  assert.equal(otherTab.observes({access_token:'verified'}),true);
  current.removeItem(key);
  assert.equal(otherTab.observes(null),true);
});

test('a temporary session ignores another tab’s token and sign-out notifications',()=>{
  const persistent=storage(),tab=storage();
  const current=createAuthSessionStorage(persistent,tab,key);
  current.beginTemporary();
  current.setItem(key,verified);
  persistent.setItem(key,pending);
  assert.equal(current.observes({access_token:'pending'}),false);
  assert.equal(current.observes(null),false);
  current.removeItem(key);
  assert.equal(current.observes(null),true);
  assert.equal(persistent.getItem(key),pending);
});
