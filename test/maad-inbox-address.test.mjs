import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveInboxAddress} from '../supabase/functions/maad-inbox/address.mjs';

test('a Worker name or a supplied Cloudflare inbox URL resolves to its origin',()=>{
  assert.equal(resolveInboxAddress(' new-campaign '),'https://new-campaign.clorox-sales.workers.dev');
  assert.equal(resolveInboxAddress('https://new-campaign.example.workers.dev/pair'),'https://new-campaign.example.workers.dev');
  assert.equal(resolveInboxAddress('new-campaign.pages.dev/read'),'https://new-campaign.pages.dev');
});

test('inbox addresses reject other hosts, embedded credentials and alternate endpoints',()=>{
  for(const value of ['https://127.0.0.1','https://example.com','https://user@foo.pages.dev',
    'https://foo.pages.dev.example.com','https://foo.pages.dev:444','https://foo.pages.dev/read?key=example',
    'http://foo.pages.dev','https://foo.pages.dev/random','https://foo.pages.dev/#test']){
    assert.equal(resolveInboxAddress(value),null,value);
  }
});
