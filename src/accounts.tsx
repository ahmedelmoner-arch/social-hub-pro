import {useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {ArrowDown,ArrowRight,ArrowUp,Ellipsis,ExternalLink,GripVertical,Layers3,Plus,Star,Trash2} from 'lucide-react';
import {accountSchema,externalOnly,platforms} from '../shared/model.mjs';
import type {Account} from './types';
import {Badge,IconButton,Modal} from './ui';
import type {Text} from './ui';

export function newAccount(platform=platforms[0]):Account {
  return {id:crypto.randomUUID(),name:'',group:'',url:platform.url,platform:platform.name,color:platform.color,icon:platform.icon,favorite:false,muted:false};
}

export function AccountEditor({initial,existing,groups,disabled,save,remove,close,t,allowed}:{
  initial:Account;existing:boolean;groups:string[];disabled:boolean;
  save:(account:Account)=>Promise<void>;remove:()=>Promise<void>;close:()=>void;t:Text;
  allowed?:string[];
}){
  const [account,setAccount]=useState(initial);
  const [error,setError]=useState('');
  function field<K extends keyof Account>(key:K,value:Account[K]){setAccount(current=>({...current,[key]:value}));}
  function submit(event:FormEvent){
    event.preventDefault();
    const result=accountSchema.safeParse(account);
    if(result.success) void save(result.data);
    else setError(t('Enter a name and a valid HTTP or HTTPS URL.','أدخل اسمًا ورابط HTTP أو HTTPS صالحًا.'));
  }
  return <Modal title={existing?t('Edit account','تعديل الحساب'):t('Add account','إضافة حساب')} close={close}>
    <form className="form" onSubmit={submit}>
      <label>{t('Platform','المنصة')}<select value={account.platform} onChange={event=>{
        const platform=platforms.find(item=>item.name===event.target.value)!;
        setAccount({...account,platform:platform.name,url:platform.url,color:platform.color,icon:platform.icon});
      }}>{platforms.filter(item=>!allowed||allowed.includes(item.name)||item.name===account.platform)
          .map(item=><option key={item.name} disabled={Boolean(allowed&&!allowed.includes(item.name))}>{item.name}</option>)}</select></label>
      <label>{t('Account name','اسم الحساب')}<input required autoFocus maxLength={100} value={account.name} onChange={event=>field('name',event.target.value)}/></label>
      <label>{t('Website URL','رابط الموقع')}<input type="url" required readOnly={Boolean(allowed&&account.platform!=='Custom')} value={account.url} onChange={event=>field('url',event.target.value)}/></label>
      {externalOnly(account.url)&&<p className="hint"><ExternalLink size={15}/>{t('Opens in your system browser.','تُفتح في متصفح النظام.')}</p>}
      <label>{t('Group','المجموعة')}<input list="groups" maxLength={100} value={account.group} onChange={event=>field('group',event.target.value)}/>
        <datalist id="groups">{groups.map(item=><option key={item} value={item}/>)}</datalist></label>
      <label>{t('Default publishing mode','طريقة النشر الافتراضية')}<select value={account.publishPreference??'manual'} onChange={event=>field('publishPreference',event.target.value==='automatic-requested'?'automatic-requested':undefined)}>
        <option value="manual">{t('Manual','يدوي')}</option>
        <option value="automatic-requested">{t('Automatic · connection required','تلقائي · يحتاج ربط')}</option>
      </select></label>
      {account.publishPreference==='automatic-requested'&&<p className="hint">{t('This preference does not connect a platform account.','ده تفضيل للنشر. يلزم ربط الحساب رسميًا لتشغيل النشر التلقائي.')}</p>}
      <div className="form-pair"><label>{t('Color','اللون')}<input type="color" value={account.color} onChange={event=>field('color',event.target.value)}/></label>
        <label>{t('Icon','الأيقونة')}<input maxLength={8} value={account.icon} onChange={event=>field('icon',event.target.value)}/></label></div>
      <div className="form-pair"><label className="check"><input type="checkbox" checked={account.favorite} onChange={event=>field('favorite',event.target.checked)}/>{t('Favorite','المفضلة')}</label>
        {window.hub&&<label className="check"><input type="checkbox" checked={account.muted} onChange={event=>field('muted',event.target.checked)}/>{t('Mute notifications','كتم الإشعارات')}</label>}</div>
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="dialog-actions">{existing&&<button className="danger" type="button" disabled={disabled} onClick={()=>void remove()}><Trash2 size={16}/>{t('Delete','حذف')}</button>}
        <button className="primary" disabled={disabled}>{t('Save account','حفظ الحساب')}</button></div>
    </form>
  </Modal>;
}

export function Accounts({all,visible,query,overview,favorites,ready,disabled,open,edit,add,move,pin,viewAll,t,openable}:{
  all:Account[];visible:Account[];query:string;overview:boolean;favorites:boolean;ready:boolean;disabled:boolean;
  open:(account:Account)=>void;edit:(account:Account)=>void;add:()=>void;move:(id:string,target:string)=>void;
  pin:(account:Account)=>void;viewAll:()=>void;t:Text;
  openable?:ReadonlySet<string>;
}){
  const drag=useRef('');
  return <section><div className="section-head"><div><h2>{query?t('Search results','نتائج البحث'):t('Your accounts','حساباتك')}</h2>
    <p>{t('Open, organize and manage your saved profiles.','افتح ملفات حساباتك المحفوظة ونظّمها.')}</p></div>
    {overview&&all.length>0&&<button className="text-button" onClick={viewAll}>{t('View all','عرض الكل')}<ArrowRight size={16}/></button>}</div>
    {!visible.length?<div className="empty"><span className="stat-icon violet"><Layers3 size={22}/></span>
      <strong>{!ready?t('Loading workspace…','جارٍ تحميل مساحة العمل…'):t('No accounts here yet','لا توجد حسابات هنا بعد')}</strong>
      {!query&&!favorites&&<button className="text-button" disabled={disabled} onClick={add}><Plus size={16}/>{t('Add an account','أضف حسابًا')}</button>}
    </div>:<div className="account-list">{visible.map(item=>{
      const index=all.indexOf(item);
      const locked=Boolean(openable&&!openable.has(item.id));
      return <div className="account-row" key={item.id} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();move(drag.current,item.id);drag.current='';}}>
        <span className="drag" draggable onDragStart={event=>{drag.current=item.id;event.dataTransfer.setData('text/plain',item.id);}} onDragEnd={()=>{drag.current='';}} title={t('Drag to reorder','اسحب لتغيير الترتيب')}><GripVertical size={17}/></span>
        <button className="account-open" disabled={locked} onClick={()=>open(item)}><Badge {...item}/><span><strong>{item.name}</strong><small>{item.platform}{item.group?' · '+item.group:''}{locked?' · '+t('Outside this plan','خارج حدود الخطة الحالية'):''}</small></span>
          {(!window.hub||externalOnly(item.url))&&<ExternalLink size={14}/>}</button>
        <div className="row-actions">
          {index>0&&<IconButton label={t('Move up','نقل لأعلى')} click={()=>move(item.id,all[index-1].id)}><ArrowUp size={15}/></IconButton>}
          {index<all.length-1&&<IconButton label={t('Move down','نقل لأسفل')} click={()=>move(item.id,all[index+1].id)}><ArrowDown size={15}/></IconButton>}
          <IconButton label={t('Favorite','المفضلة')} pressed={item.favorite} click={()=>pin(item)}><Star size={17} fill={item.favorite?'currentColor':'none'}/></IconButton>
          <IconButton label={t('Edit account','تعديل الحساب')} click={()=>edit(item)}><Ellipsis size={20}/></IconButton>
        </div>
      </div>;
    })}</div>}
  </section>;
}
