import {app,BrowserWindow,Menu,Notification,Tray,WebContentsView,dialog,ipcMain,session,shell} from 'electron';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {accountDestination,externalOnly,initialState,partition,prefersSystemBrowser,stateSchema,webUrl} from '../shared/model.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const appPage = app.isPackaged ? pathToFileURL(join(root,'dist','index.html')).href : 'http://127.0.0.1:5173/';
const icon = process.platform==='win32'
  ? join(root,'desktop','assets','social-hub.ico')
  : join(root,'public','icon-192.png');
const views = new Map();
const configured = new Set();
let win, tray, database, state, quitting = false;
let queue = Promise.resolve();

function persist(next) {
  database.prepare('INSERT INTO workspace VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json=excluded.json').run(JSON.stringify(next));
  state = next;
}

function send(channel, data) {
  if(win && !win.isDestroyed()) win.webContents.send(channel,data);
}

function dispose(id) {
  const entry = views.get(id);
  if(!entry) return;
  if(win && !win.isDestroyed()) win.contentView.removeChildView(entry.view);
  entry.view.webContents.close();
  views.delete(id);
}

function accountSession(id) {
  const isolated = session.fromPartition(partition(id));
  if(configured.has(id)) return isolated;
  configured.add(id);
  const allow = (contents,permission,origin) => {
    const account=state.accounts.find(account=>account.id===id);
    return permission==='notifications' && account && !account.muted && state.settings.notifications && !state.settings.focus &&
      contents?.session===isolated && webUrl(origin)?.protocol==='https:' && webUrl(origin)?.origin===webUrl(account.url)?.origin;
  };
  isolated.setPermissionCheckHandler((contents,permission,origin)=>Boolean(allow(contents,permission,origin)));
  isolated.setPermissionRequestHandler((contents,permission,callback,details)=>
    callback(Boolean(details.isMainFrame && allow(contents,permission,details.requestingUrl))));
  isolated.on('will-download',(_event,item)=>{
    const folder=database.prepare("SELECT value FROM preferences WHERE key='downloads'").get()?.value;
    if(folder) item.setSaveDialogOptions({defaultPath:join(folder,item.getFilename().split(/[\\/]/).at(-1))});
    const name=item.getFilename();
    item.once('done',(_event,result)=>{
      if(result!=='completed') return;
      const account=state.accounts.find(account=>account.id===id);
      if(!account || account.muted || !state.settings.notifications || state.settings.focus) return;
      const notice={id:randomUUID(),account:account.name,title:'Download complete',body:name,at:Date.now()};
      send('hub:notice',notice);
      if(Notification.isSupported()) new Notification({title:notice.title,body:name}).show();
    });
  });
  return isolated;
}

function openView(account) {
  const home=accountDestination(account);
  if(!home)throw new Error('Correct the account link before opening it');
  const view = new WebContentsView({webPreferences:{
    session:accountSession(account.id),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:true
  }});
  const contents=view.webContents;
  const entry={view,home:account.url,status:{id:account.id,kind:'loading'},allowedExternal:null};
  views.set(account.id,entry);
  function status(kind,url) {
    entry.status={id:account.id,kind,url};
    send('hub:status',entry.status);
  }
  function permit(event,url) {
    if(canNavigate(url) && !externalOnly(url)) return;
    event.preventDefault();
    if(externalOnly(url)) {
      entry.allowedExternal = webUrl(url)?.origin;
      status('external',entry.allowedExternal);
    }
  }
  function canNavigate(value){
    const url=webUrl(value);
    return url&&(url.protocol==='https:'||url.origin===home.origin);
  }
  contents.on('will-navigate',(event,url)=>permit(event,url));
  contents.on('will-redirect',(event,url,_inPlace,isMainFrame)=>{ if(isMainFrame) permit(event,url); });
  contents.setWindowOpenHandler(({url})=>{
    if(externalOnly(url)) {
      entry.allowedExternal = webUrl(url)?.origin;
      status('external',entry.allowedExternal);
    } else if(canNavigate(url)) {
      contents.loadURL(url).catch(()=>{});
    }
    return {action:'deny'};
  });
  contents.on('did-start-loading',()=>{entry.allowedExternal=null; status('loading');});
  contents.on('did-finish-load',()=>status('loaded'));
  contents.on('did-fail-load',(_event,code,_description,_url,main)=>{if(main && code!==-3) status('failed');});
  contents.on('render-process-gone',()=>status('failed'));
  contents.on('context-menu',(_event,params)=>{
    const template=[
      ...(params.isEditable?[{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]:params.selectionText?[{role:'copy'}]:[]),
      {label:'Back',enabled:contents.navigationHistory.canGoBack(),click:()=>contents.navigationHistory.goBack()},
      {label:'Reload',click:()=>contents.reload()}
    ];
    Menu.buildFromTemplate(template).popup({window:win});
  });
  contents.loadURL(home.href).catch(()=>{ if(entry.status.kind==='loading') status('failed'); });
  return entry;
}

function register(channel,handler) {
  ipcMain.handle('hub:'+channel,(event,...args)=>{
    if(!win || event.sender!==win.webContents || event.senderFrame!==win.webContents.mainFrame ||
      event.senderFrame.url!==appPage) throw new Error('Untrusted workspace frame');
    const result=queue.then(()=>handler(...args));
    queue=result.catch(()=>{});
    return result;
  });
}
const paneSchema = z.object({id:z.uuid(),x:z.number().int().nonnegative(),y:z.number().int().nonnegative(),
  width:z.number().int().positive(),height:z.number().int().positive()});

function applySettings(previous) {
  if(process.platform==='win32' && previous?.startup!==state.settings.startup) {
    app.setLoginItemSettings({openAtLogin:state.settings.startup});
  }
  if(state.settings.tray && !tray) {
    tray=new Tray(icon);
    tray.setToolTip('Social Hub Pro');
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:'Open Social Hub Pro',click:()=>win?.show()},{label:'Quit',click:()=>app.quit()}
    ]));
    tray.on('double-click',()=>win?.show());
  } else if(!state.settings.tray && tray) {
    tray.destroy();
    tray=null;
  }
}

function createWindow() {
  win=new BrowserWindow({width:1400,height:930,minWidth:390,minHeight:570,autoHideMenuBar:true,icon,
    webPreferences:{preload:join(root,'desktop','preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false}
  });
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',event=>event.preventDefault());
  win.webContents.on('will-redirect',event=>event.preventDefault());
  win.on('close',event=>{
    if(!quitting && state.settings.tray) { event.preventDefault(); win.hide(); return; }
    for(const id of views.keys()) dispose(id);
  });
  win.on('closed',()=>{win=null;});
  win.loadURL(appPage);
}

if(!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(()=>{
  app.setAppUserModelId('com.maqaar.socialhub');
  database=new DatabaseSync(join(app.getPath('userData'),'workspace.sqlite'));
  database.exec('PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id=1), json TEXT NOT NULL); CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);');
  const row=database.prepare('SELECT json FROM workspace WHERE id=1').get();
  state=row ? stateSchema.parse(JSON.parse(row.json)) : initialState;

  register('read',()=>state);
  register('save',raw=>{
    const next=stateSchema.parse(raw);
    const previous=state;
    if(previous.accounts.some(account=>!next.accounts.some(candidate=>candidate.id===account.id))) throw new Error('Remove accounts individually');
    persist(next);
    for(const [id,entry] of views) {
      const account=next.accounts.find(account=>account.id===id);
      if(!account||account.url!==entry.home||prefersSystemBrowser(account)||!accountDestination(account))dispose(id);
    }
    applySettings(previous.settings);
  });
  register('remove',async raw=>{
    const id=z.uuid().parse(raw);
    if(!state.accounts.some(account=>account.id===id)) return state;
    dispose(id);
    const isolated=accountSession(id);
    await isolated.closeAllConnections();
    await isolated.clearData();
    await isolated.clearCache();
    await isolated.cookies.flushStore();
    persist({...state,accounts:state.accounts.filter(account=>account.id!==id)});
    return state;
  });
  register('panes',raw=>{
    const panes=z.array(paneSchema).max(4).parse(raw);
    const visible=new Set();
    const [width,height]=win.getContentSize();
    for(const pane of panes) {
      const account=state.accounts.find(account=>account.id===pane.id);
      if(!account || prefersSystemBrowser(account) || !accountDestination(account) || visible.has(account.id) || pane.x>=width || pane.y>=height) continue;
      visible.add(account.id);
      const entry=views.get(account.id) ?? openView(account);
      win.contentView.addChildView(entry.view);
      entry.view.setBounds({x:pane.x,y:pane.y,width:Math.min(pane.width,width-pane.x),height:Math.min(pane.height,height-pane.y)});
      send('hub:status',entry.status);
    }
    for(const [id,entry] of views) {
      if(visible.has(id)) continue;
      if(state.settings.suspend) dispose(id);
      else win.contentView.removeChildView(entry.view);
    }
  });
  register('action',async (rawId,rawAction)=>{
    const id=z.uuid().parse(rawId);
    const action=z.enum(['back','forward','reload','home','zoomIn','zoomOut','external','fullscreen']).parse(rawAction);
    const account=state.accounts.find(account=>account.id===id);
    if(!account) return;
    const entry=views.get(id);
    const contents=entry?.view.webContents;
    const home=accountDestination(account);
    if(!home)throw new Error('Correct the account link before opening it');
    if(action==='external') {
      const external=webUrl(entry?.allowedExternal);
      return shell.openExternal(external?.protocol==='https:'&&externalOnly(external.href)?external.href:home.href);
    }
    if(action==='fullscreen') return win.setFullScreen(!win.isFullScreen());
    if(!contents) return;
    if(action==='back' && contents.navigationHistory.canGoBack()) contents.navigationHistory.goBack();
    if(action==='forward' && contents.navigationHistory.canGoForward()) contents.navigationHistory.goForward();
    if(action==='reload') contents.reload();
    if(action==='home') await contents.loadURL(home.href);
    if(action==='zoomIn') contents.setZoomFactor(Math.min(2,contents.getZoomFactor()+0.1));
    if(action==='zoomOut') contents.setZoomFactor(Math.max(0.5,contents.getZoomFactor()-0.1));
  });
  register('maintenance',async raw=>{
    const action=z.enum(['cache','downloads','updates','metrics']).parse(raw);
    if(action==='cache') {
      await Promise.all(state.accounts.map(account=>accountSession(account.id).clearCache()));
      return 'Cache cleared';
    }
    if(action==='downloads') {
      const result=await dialog.showOpenDialog(win,{properties:['openDirectory']});
      if(!result.canceled) database.prepare("INSERT OR REPLACE INTO preferences VALUES ('downloads',?)").run(result.filePaths[0]);
      return database.prepare("SELECT value FROM preferences WHERE key='downloads'").get()?.value ?? app.getPath('downloads');
    }
    if(action==='metrics') {
      const metrics=app.getAppMetrics();
      const mb=Math.round(metrics.reduce((sum,metric)=>sum+metric.memory.workingSetSize,0)/1024);
      const cpu=metrics.reduce((sum,metric)=>sum+metric.cpu.percentCPUUsage,0).toFixed(1);
      return views.size+' loaded views · '+mb+' MB · '+cpu+'% CPU';
    }
    return 'v'+app.getVersion()+' · No update feed configured';
  });
  createWindow();
  applySettings();
  app.on('second-instance',()=>{win?.show();win?.focus();});
  app.on('activate',()=>{if(!win) createWindow();else win.show();});
});
app.on('before-quit',()=>{quitting=true;});
app.on('window-all-closed',()=>{if(process.platform!=='darwin') app.quit();});
