import {ArrowRight,Grid2X2,Layers3,Plus,Star} from 'lucide-react';
import {platforms} from '../shared/model.mjs';
import {Badge} from './ui';
import type {Text} from './ui';
import type {Account} from './types';
const shortcuts=platforms.filter(platform=>['Facebook','Instagram','TikTok','YouTube','LinkedIn','X (Twitter)','WhatsApp Web','Telegram Web'].includes(platform.name));
export function Overview({accounts,groups,disabled,add,t,allowed}:{
  accounts:Account[];groups:string[];disabled:boolean;add:(platform?:typeof platforms[number])=>void;t:Text;allowed?:string[];
}){
  const stats=[
    {Icon:Layers3,count:accounts.length,label:t('Total accounts','إجمالي الحسابات'),tone:'violet'},
    {Icon:Star,count:accounts.filter(item=>item.favorite).length,label:t('Favorites','المفضلة'),tone:'amber'},
    {Icon:Grid2X2,count:groups.length,label:t('Account groups','مجموعات الحسابات'),tone:'teal'}
  ];
  return <>
    <section className="hero">
      <div className="hero-content">
        <div className="hero-label"><Layers3 size={15}/>{t('YOUR SOCIAL WORKSPACE','مساحة عملك الاجتماعية')}</div>
        <h2>{t('All your accounts.','كل حساباتك.')}<br/>{t('One workspace.','في مساحة واحدة.')}</h2>
        <p>{window.hub?t('Open your accounts side by side with separate sessions.','افتح حساباتك جنبًا إلى جنب بجلسات مستقلة.'):t('Organize your profiles and open them in your browser.','نظّم ملفات حساباتك وافتحها في متصفحك.')}</p>
        <button className="hero-button" disabled={disabled} onClick={()=>add()}><Plus size={17}/>{t('Add an account','أضف حسابًا')}<ArrowRight size={16}/></button>
      </div>
      <div className="hero-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="orbit orbit-three"/>
        <span className="art-tile tile-main"><Layers3 size={55}/></span><span className="art-tile tile-f">f</span><span className="art-tile tile-i">◎</span>
        <span className="art-tile tile-y">▶</span><span className="art-tile tile-in">in</span></div>
    </section>
    <div className="stats">{stats.map(({Icon,count,label,tone})=><div className="stat" key={tone}><span className={'stat-icon '+tone}><Icon size={21}/></span><div><strong>{count}</strong><p>{label}</p></div></div>)}</div>
    <section className="platform-section"><div className="section-head"><div><h2>{t('Add a platform','أضف منصة')}</h2><p>{t('Choose a platform to create an account profile.','اختر منصة لإنشاء ملف حساب.')}</p></div>
      <button className="text-button" disabled={disabled} onClick={()=>add()}>{t('All platforms','كل المنصات')}<ArrowRight size={16}/></button></div>
      <div className="platform-grid">{shortcuts.filter(platform=>!allowed||allowed.includes(platform.name)).map(platform=><button className="platform" key={platform.name} disabled={disabled} onClick={()=>add(platform)}>
        <Badge {...platform}/><span>{platform.name.replace(' (Twitter)','').replace(' Web','')}</span></button>)}</div>
    </section>
  </>;
}
