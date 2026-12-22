import {ArrowRight,CalendarDays,Clock3,FolderOpen,UsersRound,Star} from 'lucide-react';
import {platforms} from '../shared/model.mjs';
import {Badge} from './ui';
import type {Text} from './ui';
import type {Account,Entry} from './types';
import {publicationStatus} from '../shared/publication.mjs';
import {formattedSchedule} from './scheduling';
const shortcuts=platforms.filter(platform=>['Facebook','Instagram','TikTok','YouTube','LinkedIn','X (Twitter)','WhatsApp Web','Telegram Web'].includes(platform.name));
export function Overview({accounts,groups,content,language,openStudio,openDraft,disabled,add,t,allowed}:{
  accounts:Account[];groups:string[];content:Entry[];language:string;openStudio:()=>void;openDraft:(id:string)=>void;
  disabled:boolean;add:(platform?:typeof platforms[number])=>void;t:Text;allowed?:string[];
}){
  const now=Date.now();
  const scheduled=content.filter(item=>item.kind==='draft'&&item.scheduledAt&&publicationStatus(item,now)==='scheduled')
    .sort((a,b)=>a.scheduledAt!.localeCompare(b.scheduledAt!));
  const stats=[
    {Icon:UsersRound,count:accounts.length,label:t('Total accounts','إجمالي الحسابات'),tone:'violet'},
    {Icon:Star,count:accounts.filter(item=>item.favorite).length,label:t('Favorites','المفضلة'),tone:'amber'},
    {Icon:FolderOpen,count:groups.length,label:t('Account groups','مجموعات الحسابات'),tone:'teal'},
    {Icon:CalendarDays,count:scheduled.length,label:t('Upcoming posts','منشورات قادمة'),tone:'blue'}
  ];
  return <>
    <div className="stats">{stats.map(({Icon,count,label,tone})=><div className="stat" key={tone}><span className={'stat-icon '+tone}><Icon size={21}/></span><div><strong>{count}</strong><p>{label}</p></div></div>)}</div>
    <section className="overview-planner" aria-labelledby="overview-schedule">
      <div className="section-head"><h2 id="overview-schedule"><CalendarDays size={21}/>{t('Coming up','النشر القادم')}</h2>
        <button type="button" className="text-button" onClick={openStudio}>{t('Open studio','افتح الاستوديو')}<ArrowRight size={16}/></button></div>
      {scheduled.length?<div className="overview-upcoming">{scheduled.slice(0,3).map(item=>
        <button type="button" key={item.id} className="overview-post" onClick={()=>openDraft(item.id)}>
          <Clock3 size={18}/><span><strong>{item.title}</strong><small>{formattedSchedule(item,language)}</small></span>
          <ArrowRight size={16}/>
        </button>)}</div>:<p>{t('No upcoming posts. Schedule a post from the studio.','مفيش منشورات قادمة. تقدر تحدد موعد نشر من الاستوديو.')}</p>}
    </section>
    <section className="platform-section"><div className="section-head"><div><h2>{t('Add a platform','أضف منصة')}</h2><p>{t('Choose a platform to create an account profile.','اختر منصة لإنشاء ملف حساب.')}</p></div>
      <button className="text-button" disabled={disabled} onClick={()=>add()}>{t('All platforms','كل المنصات')}<ArrowRight size={16}/></button></div>
      <div className="platform-grid">{shortcuts.filter(platform=>!allowed||allowed.includes(platform.name)).map(platform=><button className="platform" key={platform.name} disabled={disabled} onClick={()=>add(platform)}>
        <Badge {...platform} platform={platform.name}/><span>{platform.name.replace(' (Twitter)','').replace(' Web','')}</span></button>)}</div>
    </section>
  </>;
}
