import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('notification clicks open only the studio URL, reusing a matching tab',async()=>{
  const handlers=new Map();
  const scope='https://example.com/social-hub/';
  const opened=[];
  const focused=[];
  const tabs=[];
  const self={
    registration:{scope},
    addEventListener:(name,handler)=>handlers.set(name,handler),
    clients:{matchAll:async()=>tabs,openWindow:async url=>opened.push(url)}
  };
  runInNewContext(readFileSync(new URL('../scripts/offline.js',import.meta.url),'utf8'),{self,URL});
  async function click(url){
    let pending;
    handlers.get('notificationclick')({
      notification:{data:{url},close(){}},waitUntil(promise){pending=promise;}
    });
    await pending;
  }
  const target=scope+'?draft=draft-id';
  await click('https://other.example/social-hub/?draft=draft-id');
  await click('https://example.com/other/?draft=draft-id');
  await click(target);
  tabs.push({url:target,focus:async()=>focused.push(target)});
  await click(target);
  assert.deepEqual(opened,[target]);
  assert.deepEqual(focused,[target]);
});
