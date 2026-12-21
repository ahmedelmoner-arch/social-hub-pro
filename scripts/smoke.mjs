import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {_electron,chromium} from 'playwright-core';
const webOnly=process.argv.includes('--web-only');
import {initialState} from '../shared/model.mjs';

const fixture=createServer((_request,response)=>{
  response.writeHead(200,{'Content-Type':'text/html'});
  response.end('<!doctype html><title>Session test</title><h1>Session test</h1>');
});
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+fixture.address().port;
const serverOptions={stdio:'inherit'};
const dev=webOnly?null:spawn(process.execPath,['node_modules/vite/bin/vite.js'],serverOptions);
const preview=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4191','--strictPort','--bypass-lock'],serverOptions);
const profile=await mkdtemp(join(tmpdir(),'social-hub-smoke-'));
let desktop,browser;

async function waitFor(url){
  for(let attempt=0;attempt<80;attempt++){
    if(await fetch(url).then(response=>response.ok).catch(()=>false))return;
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  throw new Error('Server unavailable: '+url);
}
async function launch(){
  const {default:electronPath}=await import('electron');
  const app=await _electron.launch({executablePath:electronPath,args:['--user-data-dir='+profile,'.'],timeout:30000});
  app.process().stderr?.on('data',chunk=>process.stderr.write(chunk));
  return app;
}
const account=name=>({id:randomUUID(),name,group:'Client A',url:origin,platform:'Custom',color:'#6654e8',icon:'↗',favorite:false,muted:false});
const [first,second]=[account('Personal profile'),account('Business profile')];

try {
  await waitFor('http://127.0.0.1:4191/');
  let page;
  if(!webOnly){
    await waitFor('http://127.0.0.1:5173/');
    desktop=await launch();
    page=await desktop.firstWindow();
    await page.getByRole('heading',{name:'Workspace overview'}).waitFor();
    await page.evaluate(async state=>window.hub.save(state),{...initialState,accounts:[first,second]});
    await page.reload();
    await page.getByRole('button',{name:/Personal profile/}).click();
    await page.getByRole('button',{name:'All accounts',exact:true}).click();
    await page.getByRole('button',{name:/Business profile/}).click();
    await page.getByRole('button',{name:'Layout 2',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.pane-status').length===2&&
      [...document.querySelectorAll('.pane-status')].every(item=>item.textContent==='127.0.0.1'));
    const initial=await desktop.evaluate(async ({webContents},args)=>{
      const contents=webContents.getAllWebContents().filter(item=>item.getURL().startsWith(args.origin));
      const [a,b]=contents;
      if(!a||!b)throw new Error('Split did not open two browser views');
      if(a.session===b.session)throw new Error('Views share a session');
      for(const item of contents){
        const path=item.session.storagePath;
        const id=args.ids.find(id=>path?.includes(id));
        if(!id)throw new Error('Wrong partition');
        await item.executeJavaScript('localStorage.setItem("profile",'+JSON.stringify(id)+')');
        await item.session.cookies.set({url:args.origin,name:'session_test',value:id,expirationDate:Date.now()/1000+86400});
        await item.session.cookies.flushStore();
      }
      return contents.length;
    },{origin,ids:[first.id,second.id]});
    assert.equal(initial,2);
    await desktop.close();
    desktop=await launch();
    page=await desktop.firstWindow();
    await page.getByRole('button',{name:/Personal profile/}).click();
    await page.getByRole('button',{name:'All accounts',exact:true}).click();
    await page.getByRole('button',{name:/Business profile/}).click();
    await page.getByRole('button',{name:'Layout 2',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.pane-status').length===2&&
      [...document.querySelectorAll('.pane-status')].every(item=>item.textContent==='127.0.0.1'));
    const persisted=await desktop.evaluate(async ({webContents},url)=>{
      const contents=webContents.getAllWebContents().filter(item=>item.getURL().startsWith(url));
      return Promise.all(contents.map(async item=>[
        (await item.session.cookies.get({url,name:'session_test'}))[0]?.value,
        await item.executeJavaScript('localStorage.getItem("profile")')
      ]));
    },origin);
    assert.deepEqual(persisted.sort(),[[first.id,first.id],[second.id,second.id]].sort());
    const remaining=await page.evaluate(id=>window.hub.remove(id),first.id);
    assert.deepEqual(remaining.accounts.map(item=>item.id),[second.id]);
    assert.equal(await desktop.evaluate(async ({session},args)=>{
      return (await session.fromPartition('persist:social-hub-'+args.id).cookies.get({url:args.origin,name:'session_test'})).length;
    },{id:first.id,origin}),0);
    console.log('Electron account tabs, split view, cookie and storage isolation, restart persistence and deletion passed.');

  }
  await waitFor('http://127.0.0.1:4191/');
  browser=await chromium.launch({channel:'msedge',headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page=await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>console.error(error));
  page.on('console',message=>{if(message.type()==='error')console.error(message.text());});
  page.on('requestfailed',request=>console.error(request.url(),request.failure()?.errorText));
  await page.goto('http://127.0.0.1:4191/');
  await page.getByRole('button',{name:'Add account',exact:true}).click();
  await page.getByLabel('Account name').fill('Mobile test');
  await page.getByRole('button',{name:'Save account'}).click();
  await page.getByRole('button',{name:/Mobile test/}).waitFor();
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByLabel('Language').selectOption('ar');
  await page.waitForFunction(()=>document.documentElement.dir==='rtl');
  console.log('Mobile profile and language saved. Waiting for offline shell.');
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),{},{timeout:15000});

  await context.setOffline(true);
  await page.reload();
  await page.getByRole('heading',{name:'نظرة عامة على مساحة العمل'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  console.log('Mobile account creation, Arabic RTL, responsive width and offline shell passed.');
} finally {
  await browser?.close();
  await desktop?.close().catch(()=>{});
  dev?.kill();
  preview.kill();
  fixture.close();
}
