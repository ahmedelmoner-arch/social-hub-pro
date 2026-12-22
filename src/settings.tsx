import {ArrowDownToLine, Monitor, Database, Palette, ArrowUpFromLine} from 'lucide-react';
import {stateSchema} from '../shared/model.mjs';
import type {State} from './types';
import type {Text} from './ui';
import {PasskeySettings} from './passkeys';
export function Settings({state,change,disabled,t,report,managed}:{
  state:State;change:(state:State)=>Promise<boolean>;disabled:boolean;t:Text;report:(message:string)=>void;
  managed?:boolean;
}){
  const {settings}=state;
  const hub=window.hub;
  function setting<K extends keyof State['settings']>(key:K,value:State['settings'][K]){
    void change({...state,settings:{...settings,[key]:value}});
  }
  function exportData(){
    const url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;link.download='social-hub-backup.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function importData(file?:File){
    if(!file)return;
    try {
      if(file.size>20_000_000)throw new Error('Backup too large');
      const imported=stateSchema.parse(JSON.parse(await file.text()));
      const accounts=new Map(state.accounts.map(item=>[item.id,item]));
      imported.accounts.forEach(item=>{if(!accounts.has(item.id))accounts.set(item.id,item);});
      const content=new Map(state.content.map(item=>[item.id,item]));
      imported.content.forEach(item=>content.set(item.id,item));
      if(await change({accounts:[...accounts.values()],content:[...content.values()],settings:{...imported.settings,startup:settings.startup,tray:settings.tray}})){
        report(t('Backup imported.','تم استيراد النسخة الاحتياطية.'));
      }
    } catch {report(t('This file is not a valid Social Hub backup.','الملف ليس نسخة احتياطية صالحة.'));}
  }
  return <>
    <div className="heading"><div><h1>{t('Settings','الإعدادات')}</h1><p>{t('Manage appearance, notifications and local data.','أدر المظهر والإشعارات والبيانات المحلية.')}</p></div></div>
    <div className="workspace-settings-grid">
    {managed&&<PasskeySettings t={t}/>}
    <section className="settings-card"><h2 className="card-title"><Palette size={20}/>{t('Appearance','المظهر')}</h2>
      <label className="setting">{t('Language','اللغة')}<select disabled={disabled} value={settings.language} onChange={event=>setting('language',event.target.value as 'en'|'ar')}><option value="en">English</option><option value="ar">العربية</option></select></label>
      <label className="setting">{t('Theme','المظهر')}<select disabled={disabled} value={settings.theme} onChange={event=>setting('theme',event.target.value as State['settings']['theme'])}><option value="light">{t('Light','فاتح')}</option><option value="dark">{t('Dark','داكن')}</option><option value="system">{t('System','النظام')}</option></select></label>
      <label className="setting">{t('Compact mode','الوضع المضغوط')}<input type="checkbox" disabled={disabled} checked={settings.compact} onChange={event=>setting('compact',event.target.checked)}/></label>
    </section>
    {hub&&<section className="settings-card"><h2 className="card-title"><Monitor size={20}/>{t('Desktop','سطح المكتب')}</h2>
      {([['notifications','Allow supported notifications','السماح بالإشعارات المدعومة'],['focus','Focus mode','وضع التركيز'],['suspend','Suspend inactive views','تعليق تبويبات الخلفية'],['startup','Start with Windows','التشغيل مع ويندوز'],['tray','Minimize to system tray','التصغير إلى شريط النظام']] as const).map(([key,en,ar])=>
        <label className="setting" key={key}>{t(en,ar)}<input type="checkbox" disabled={disabled} checked={settings[key]} onChange={event=>setting(key,event.target.checked)}/></label>)}
      {([['downloads','Download folder','مجلد التنزيلات'],['cache','Clear cache','مسح التخزين المؤقت'],['metrics','View resource usage','عرض استخدام الموارد'],['updates','Check for updates','التحقق من التحديثات']] as const).map(([key,en,ar])=>
        <button className="secondary settings-action" key={key} disabled={disabled} onClick={()=>void hub.maintenance(key).then(report).catch(reason=>report(String(reason)))}>{t(en,ar)}</button>)}
    </section>}
    <section className="settings-card"><h2 className="card-title"><Database size={20}/>{t('Local data','البيانات المحلية')}</h2><p>{t('Backups include account profiles and text content.','تتضمن النسخ الاحتياطية ملفات الحسابات والمحتوى النصي.')}</p>
      <button className="secondary settings-action" onClick={exportData} disabled={disabled}><ArrowDownToLine size={16}/>{t('Export backup','تصدير نسخة')}</button>
      <label className="secondary settings-action file-label"><ArrowUpFromLine size={16}/>{t('Import backup','استيراد نسخة')}<input type="file" accept=".json,application/json" disabled={disabled} onChange={event=>{void importData(event.target.files?.[0]);event.target.value='';}}/></label>
    </section>
    </div>
  </>;
}
