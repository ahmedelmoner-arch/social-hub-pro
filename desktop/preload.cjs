const {contextBridge,ipcRenderer} = require('electron');

function subscribe(channel, callback) {
  const listener = (_event,value) => callback(value);
  ipcRenderer.on(channel,listener);
  return () => ipcRenderer.removeListener(channel,listener);
}

contextBridge.exposeInMainWorld('hub',{
  read:()=>ipcRenderer.invoke('hub:read'),
  save:state=>ipcRenderer.invoke('hub:save',state),
  remove:id=>ipcRenderer.invoke('hub:remove',id),
  panes:panes=>ipcRenderer.invoke('hub:panes',panes),
  action:(id,action)=>ipcRenderer.invoke('hub:action',id,action),
  maintenance:action=>ipcRenderer.invoke('hub:maintenance',action),
  onStatus:callback=>subscribe('hub:status',callback),
  onNotice:callback=>subscribe('hub:notice',callback)
});
