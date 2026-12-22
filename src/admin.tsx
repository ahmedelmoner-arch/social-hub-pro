import {useCallback,useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {ArrowUpLeft,CalendarClock,CreditCard,Layers3,Users,ClipboardList,Link,Inbox,ShieldCheck,Search,UserPlus} from 'lucide-react';
import {platforms} from '../shared/model.mjs';
import {planPricing} from '../shared/plan-pricing.mjs';
import {checked,cloud} from './cloud';
import type {Lead,Member,Payment,Plan,Upgrade} from './cloud';
import {OwnerSecurity} from './owner-security';
import {PaymentReceipt} from './payment-receipt';
import {Modal} from './ui';

type Tab='members'|'plans'|'payments'|'requests'|'leads'|'security';
type RenewalFilter='all'|'expiring'|'expired';
const tabs=[['members','العملاء',Users],['plans','الخطط والأسعار',Layers3],['payments','طرق الدفع',CreditCard],['requests','مراجعة التحويلات',ClipboardList],['leads','طلبات الانضمام',Inbox],['security','الأمان',ShieldCheck]] as const;
const nextSevenDays=7*24*60*60*1000;
const expiryDate=new Intl.DateTimeFormat('ar-EG',{dateStyle:'medium',timeZone:'UTC'});

function renewalState(member:Member,now:number):Exclude<RenewalFilter,'all'>|null{
  if(!member.enabled||member.plan_id==='free'||!member.expires_at)return null;
  const remaining=Date.parse(member.expires_at)-now;
  if(remaining<=0)return 'expired';
  return remaining<=nextSevenDays?'expiring':null;
}
export function Admin(){
  const [tab,setTab]=useState<Tab>('members');
  const [members,setMembers]=useState<Member[]>([]);
  const [plans,setPlans]=useState<Plan[]>([]);
  const [planError,setPlanError]=useState<{id:string;field:string;message:string}|null>(null);
  const [payments,setPayments]=useState<Payment[]>([]);
  const [requests,setRequests]=useState<Upgrade[]>([]);
  const [leads,setLeads]=useState<Lead[]>([]);
  const [resetMember,setResetMember]=useState('');
  const [busy,setBusy]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [search,setSearch]=useState('');
  const [renewal,setRenewal]=useState<RenewalFilter>('all');
  const [status,setStatus]=useState('');
  const [share,setShare]=useState<{username:string;url:string}|null>(null);
  const [inviteLead,setInviteLead]=useState<Lead|null>(null);
  const [inviteLink,setInviteLink]=useState<{username:string;url:string}|null>(null);
  const [reviewTarget,setReviewTarget]=useState<{request:Upgrade;status:'approved'|'rejected'}|null>(null);
  const [visibleReceipt,setVisibleReceipt]=useState<string|null>(null);
  const load=useCallback(async()=>{
    const result=await Promise.all([
      cloud.from('hub_members').select('*').order('username'),
      cloud.from('hub_plans').select('*'),
      cloud.from('hub_payment_methods').select('*').order('name'),
      cloud.from('hub_upgrade_requests').select('*').order('created_at',{ascending:false}),
      cloud.from('hub_subscription_leads').select('*').order('created_at',{ascending:false}).limit(100)
    ]);
    setMembers(checked(result[0])??[]);setPlans(checked(result[1])??[]);
    setPayments(checked(result[2])??[]);setRequests(checked(result[3])??[]);
    setLeads(checked(result[4])??[]);
    setLoaded(true);
  },[]);
  useEffect(()=>{
    void load().catch(error=>setStatus(error.message));
  },[load]);
  async function copyLogin(username:string){
    const url=new URL('./',location.href);
    url.searchParams.set('username',username);
    setShare({username,url:url.href});
    try{await navigator.clipboard.writeText(url.href);setStatus('تم نسخ رابط دخول العميل');}
    catch{setStatus('رابط دخول العميل جاهز للنسخ');}
  }
  async function mutate(run:()=>Promise<void>,success='تم الحفظ'){
    if(busy)return;
    setBusy(true);setStatus('');
    try {await run();await load();setStatus(success);}
    catch(reason){setStatus(reason instanceof Error?reason.message:String(reason));}
    finally {setBusy(false);}
  }
  function create(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    const values=new FormData(form);
    void mutate(async()=>{
      const {error}=await cloud.functions.invoke('create-member',{body:{username:values.get('username'),password:values.get('password')}});
      if(error){
        const response=error.context;
        const detail=response instanceof Response?await response.json().catch(()=>null):null;
        throw new Error(detail?.error??'تعذّر إنشاء المستخدم');
      }
      form.reset();
    },'تم إنشاء المستخدم بالخطة المجانية');
  }
  function invite(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!inviteLead)return;
    const username=new FormData(event.currentTarget).get('username');
    void mutate(async()=>{
      const response=await cloud.functions.invoke<{username:string;url:string}>('member-invite',{
        body:{leadId:inviteLead.id,username}
      });
      if(response.error||!response.data){
        const context=response.error?.context;
        const detail=context instanceof Response?await context.json().catch(()=>null):null;
        const errors:Record<string,string>={
          invalid_username:'اكتب اسم مستخدم من 3 إلى 32 حرفًا بالإنجليزي أو أرقام.',
          username_unavailable:'اسم المستخدم غير متاح. اختار اسم تاني.',
          lead_unavailable:'الطلب اتغيّر. حدّث القائمة وراجع حالته.',
          link_failed:'الحساب جاهز، لكن تجهيز الرابط تعذّر. جرّب توليد الرابط تاني.'
        };
        throw new Error(errors[detail?.error]??'تعذّر تجهيز رابط الدعوة.');
      }
      setInviteLink(response.data);
    },'رابط دعوة العميل جاهز');
  }
  function updateMember(event:FormEvent<HTMLFormElement>,member:Member){
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    const planId=String(values.get('plan'));
    const date=String(values.get('expires'));
    if(planId!=='free'&&!date){setStatus('حدّد تاريخ انتهاء للخطة المدفوعة.');return;}
    void mutate(async()=>{checked(await cloud.from('hub_members').update({
      plan_id:planId,expires_at:planId==='free'?null:date+'T23:59:59.999Z',enabled:values.has('enabled')
    }).eq('user_id',member.user_id).select('user_id').single());});
  }
  function resetPassword(event:FormEvent<HTMLFormElement>,member:Member){
    event.preventDefault();
    const password=new FormData(event.currentTarget).get('password');
    void mutate(async()=>{
      const result=await cloud.functions.invoke('create-member',{body:{action:'reset',userId:member.user_id,password}});
      if(result.error)throw new Error('تعذّر إتمام إعادة تعيين كلمة المرور.');
      setResetMember('');
    },'تم تغيير كلمة المرور وإلغاء جلسات العميل السابقة');
  }
  function updatePlan(event:FormEvent<HTMLFormElement>,plan:Plan){
    event.preventDefault();
    const form=event.currentTarget;
    const values=new FormData(form);
    const free=plan.id==='free';
    const available=free||values.has('available');
    const localaiEnabled=!free&&values.has('localai');
    const pricing=planPricing({free,available,price:String(values.get('price')??''),currency:String(values.get('currency')??'')});
    if(pricing.error){
      setStatus('');
      setPlanError({id:plan.id,field:pricing.error,message:pricing.message});
      (form.elements.namedItem(pricing.error) as HTMLInputElement|null)?.focus();
      return;
    }
    if(localaiEnabled&&!(Number(pricing.price)>0)){
      setPlanError({id:plan.id,field:'price',message:'إتاحة LocalAI تتطلب سعرًا أكبر من صفر.'});
      return;
    }
    setPlanError(null);
    void mutate(async()=>{
      const result=await cloud.from('hub_plans').update({
        name:String(values.get('name')).trim(),account_limit:Number(values.get('limit')),
        platforms:values.getAll('platform').map(String),days:Number(values.get('days')),
        price:pricing.price,currency:pricing.currency,available,localai_enabled:localaiEnabled
      }).eq('id',plan.id).select('id').single();
      if(result.error?.code==='23514'&&result.error.message.includes('"hub_plans_check"')){
        throw new Error('حفظ الخطة للشراء يتطلب السعر ورمز العملة. راجع الحقلين وحاول تاني.');
      }
      checked(result);
    },free?'تم حفظ الخطة المجانية':available?'تم حفظ الخطة وهي متاحة للشراء':'تم حفظ الخطة كمسودة');
  }
  function payment(event:FormEvent<HTMLFormElement>,existing?:Payment){
    event.preventDefault();
    const form=event.currentTarget;
    const values=new FormData(form);
    const row={name:String(values.get('name')).trim(),instructions:String(values.get('instructions')).trim(),enabled:values.has('enabled')};
    void mutate(async()=>{
      if(existing)checked(await cloud.from('hub_payment_methods').update(row).eq('id',existing.id).select('id').single());
      else {checked(await cloud.from('hub_payment_methods').insert(row));form.reset();}
    });
  }
  function review(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!reviewTarget||busy)return;
    const {request,status}=reviewTarget;
    const values=new FormData(event.currentTarget);
    const verified=status==='approved'&&values.has('paymentVerified');
    if(status==='approved'&&(!verified||!request.receipt_path))return;
    const review_note=String(values.get('reviewNote')??'').trim()||null;
    if(status==='rejected'&&!review_note)return;
    void mutate(async()=>{
      const result=await cloud.from('hub_upgrade_requests').update({status,payment_verified:verified,review_note})
        .eq('id',request.id).eq('status','pending').select('id').single();
      if(result.error?.code==='23505')throw new Error('رقم التحويل ده تم اعتماده قبل كده لنفس طريقة الدفع.');
      checked(result);
      setReviewTarget(null);
    });
  }
  const metrics=[
    {tab:'members',label:'العملاء النشطون',value:members.filter(item=>item.enabled).length,Icon:Users,tone:'violet'},
    {tab:'leads',label:'طلبات انضمام جديدة',value:leads.filter(item=>item.status==='new').length,Icon:Inbox,tone:'teal'},
    {tab:'requests',label:'تحويلات قيد المراجعة',value:requests.filter(item=>item.status==='pending').length,Icon:ClipboardList,tone:'amber'},
    {tab:'plans',label:'الخطط المدفوعة المتاحة',value:plans.filter(item=>item.id!=='free'&&item.available).length,Icon:Layers3,tone:'blue'}
  ] as const;
  const now=Date.now();
  const renewals=members.map(member=>({member,state:renewalState(member,now)}));
  const expiring=renewals.filter(item=>item.state==='expiring').length;
  const expired=renewals.filter(item=>item.state==='expired').length;
  const visibleMembers=renewals.filter(item=>(renewal==='all'||item.state===renewal)&&item.member.username.includes(search.trim().toLowerCase()));
  if(renewal!=='all')visibleMembers.sort((a,b)=>Date.parse(a.member.expires_at!)-Date.parse(b.member.expires_at!));
  function showRenewals(filter:RenewalFilter){
    setSearch('');
    setRenewal(filter);
    setTab('members');
  }
  return <section className="admin-workspace">
    <div className="admin-masthead"><div><h1>لوحة الإدارة</h1><p>العملاء، الاشتراكات وطرق الدفع</p></div>
      <span className="stat-icon" aria-hidden="true"><ShieldCheck size={23}/></span>
    </div>
    {loaded&&<div className="admin-metrics">{metrics.map(({tab:target,label,value,Icon,tone})=><button className="stat admin-metric" key={target} onClick={()=>setTab(target)}>
      <span className={'stat-icon '+tone}><Icon size={20}/></span><span><strong>{value}</strong><small>{label}</small></span><ArrowUpLeft size={16} className="metric-arrow"/>
    </button>)}</div>}
    {loaded&&(expiring>0||expired>0)&&<div className="renewal-summary">
      <div className="card-title"><CalendarClock size={19}/><strong>متابعة التجديد</strong></div>
      {expiring>0&&<button className="secondary" onClick={()=>showRenewals('expiring')}>{expiring} ينتهي خلال ٧ أيام<ArrowUpLeft size={15}/></button>}
      {expired>0&&<button className="secondary" onClick={()=>showRenewals('expired')}>{expired} اشتراك منتهي<ArrowUpLeft size={15}/></button>}
    </div>}
    {loaded&&(!plans.some(plan=>plan.id!=='free'&&plan.available)||!payments.some(method=>method.enabled))&&<div className="admin-status admin-readiness">
      {!plans.some(plan=>plan.id!=='free'&&plan.available)&&<p>لتبدأ البيع، حدّد سعر خطة مدفوعة وفعّل إتاحتها من الخطط والأسعار.</p>}
      {!payments.some(method=>method.enabled)&&<p>أضف طريقة دفع فعّالة عشان العميل يقدر يرسل طلب ترقية.</p>}
    </div>}
    <div className="segmented admin-tabs" role="group" aria-label="أقسام لوحة الإدارة">{tabs.map(([key,label,Icon])=><button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}><Icon size={17}/>{label}</button>)}</div>
    {status&&<p className="admin-status" role="status">{status}</p>}
    <div key={tab} className="admin-panel">
    {tab==='members'&&<>
      <section className="settings-card"><h2 className="card-title"><UserPlus size={20}/>إضافة عميل</h2><form className="form" onSubmit={create}>
        <div className="form-pair"><label>اسم المستخدم<input dir="ltr" name="username" required minLength={3} maxLength={32} pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,31}" autoComplete="off"/></label>
          <label>كلمة مرور العميل<input dir="ltr" name="password" type="password" minLength={12} maxLength={72} required autoComplete="new-password"/></label></div>
        <button className="primary" disabled={busy}>إنشاء المستخدم</button></form></section>
      {members.length>0&&<div className="heading member-list-heading"><h2>العملاء</h2>
        <label className="search"><Search size={16}/><input type="search" aria-label="البحث عن عميل" placeholder="ابحث عن عميل" value={search} onChange={event=>setSearch(event.target.value)}/></label>
      </div>}
      {members.length>0&&<div className="segmented renewal-filters" role="group" aria-label="تصفية الاشتراكات">
        {([
          ['all','الكل',members.length],
          ['expiring','ينتهي خلال ٧ أيام',expiring],
          ['expired','منتهي',expired]
        ] as const).map(([value,label,count])=><button key={value} aria-pressed={renewal===value} onClick={()=>setRenewal(value)}>{label}<span>{count}</span></button>)}
      </div>}
      {(search.trim()||renewal!=='all')&&visibleMembers.length===0&&<p className="empty">مفيش عملاء مطابقين للتصفية.</p>}
      {visibleMembers.map(({member:item,state})=><section className="settings-card" key={item.user_id+item.plan_id+item.expires_at+item.enabled}>
        <div className="section-head member-card-heading"><div><h2><bdi>{item.username}</bdi></h2>
          <span className={'member-state '+(state??(item.enabled?'active':'inactive'))}>
            {state==='expired'?'اشتراك منتهي':state==='expiring'?'قرب ينتهي':item.enabled?'نشط':'موقوف'}
          </span>
          {state&&item.expires_at&&<small><time dateTime={item.expires_at}>{expiryDate.format(new Date(item.expires_at))}</time></small>}
        </div><button className="secondary" disabled={!item.enabled} onClick={()=>void copyLogin(item.username)}><Link size={16}/>نسخ رابط الدخول</button></div>
        {share?.username===item.username&&<div className="form"><label>رابط دخول العميل<input type="url" dir="ltr" value={share.url} readOnly onFocus={event=>event.currentTarget.select()}/></label></div>}
        <form className="form" onSubmit={event=>updateMember(event,item)}><div className="form-pair">
          <label>الخطة<select name="plan" defaultValue={item.plan_id}>{plans.map(plan=><option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label>
          <label>تاريخ الانتهاء (UTC)<input type="date" name="expires" defaultValue={item.expires_at?.slice(0,10)??''}/></label></div>
          <label className="check"><input name="enabled" type="checkbox" defaultChecked={item.enabled}/>الحساب نشط</label>
          <button className="secondary" disabled={busy}>حفظ الحساب</button></form>
        {resetMember===item.user_id?<form className="form settings-action" onSubmit={event=>resetPassword(event,item)}>
          <label>كلمة مرور العميل الجديدة<input name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" dir="ltr"/></label>
          <div className="dialog-actions"><button className="primary" disabled={busy}>تأكيد التغيير</button>
            <button type="button" className="secondary" onClick={()=>setResetMember('')}>إلغاء</button></div>
        </form>:<button className="secondary settings-action" onClick={()=>setResetMember(item.user_id)}>إعادة تعيين كلمة المرور</button>}
      </section>)}
    </>}
    {tab==='plans'&&<div className="admin-grid">{[...plans].sort((a,b)=>['free','bronze','silver','gold'].indexOf(a.id)-['free','bronze','silver','gold'].indexOf(b.id)).map(plan=><section className="settings-card" key={plan.id}>
      <h2>{plan.name}</h2><form className="form" onSubmit={event=>updatePlan(event,plan)}>
        <div className="form-pair"><label>اسم الخطة<input name="name" maxLength={80} required defaultValue={plan.name}/></label>
          <label>الحد الأقصى للحسابات<input name="limit" type="number" required min={0} max={1000} defaultValue={plan.account_limit}/></label></div>
        {plan.id!=='free'&&<>
          <div className="form-pair"><label>السعر<input name="price" type="text" inputMode="decimal" dir="ltr" defaultValue={plan.price??''}
            aria-invalid={planError?.id===plan.id&&planError.field==='price'}/></label>
            <label>رمز العملة<input name="currency" dir="ltr" placeholder="EGP" list="plan-currencies" maxLength={3} defaultValue={plan.currency??''}
              aria-invalid={planError?.id===plan.id&&planError.field==='currency'}/></label></div>
          <label>مدة الاشتراك بالأيام<input name="days" type="number" required min={1} max={3650} defaultValue={plan.days}/></label>
          <label className="check"><input name="available" type="checkbox" defaultChecked={plan.available}/>إتاحة الخطة للشراء</label>
          <label className="check"><input name="localai" type="checkbox" defaultChecked={plan.localai_enabled}/>إتاحة LocalAI للمشتركين في الخطة</label>
          <p className="hint">لإتاحة الخطة، أدخل السعر ورمز العملة. لو لسه بتجهّزها، احفظها من غير تفعيل الإتاحة.</p>
        </>}
        {planError?.id===plan.id&&<p className="error" role="alert">{planError.message}</p>}
        <fieldset className="platform-checks"><legend>المنصات المسموحة</legend>{platforms.map(platform=><label key={platform.name} className="check">
          <input name="platform" value={platform.name} type="checkbox" defaultChecked={plan.platforms.includes(platform.name)}/>{platform.name}</label>)}</fieldset>
        <button className="primary" disabled={busy}>حفظ الخطة</button>
    </form></section>)}<datalist id="plan-currencies"><option value="EGP">جنيه مصري</option><option value="USD">دولار أمريكي</option><option value="EUR">يورو</option><option value="SAR">ريال سعودي</option><option value="AED">درهم إماراتي</option></datalist></div>}
    {tab==='payments'&&<>
      <section className="settings-card"><h2>إضافة طريقة دفع</h2><PaymentForm busy={busy} submit={payment}/></section>
      {payments.map(item=><section className="settings-card" key={item.id}><h2>{item.name}</h2><PaymentForm item={item} busy={busy} submit={payment}/></section>)}
    </>}
    {tab==='requests'&&<section className="settings-card"><h2>طلبات الاشتراك</h2>
      {!requests.length&&<p>لسه مفيش طلبات.</p>}
      {requests.map(item=><div className="notice" key={item.id}><strong>{members.find(member=>member.user_id===item.user_id)?.username} · {plans.find(plan=>plan.id===item.plan_id)?.name}</strong>
        <p>{item.price} {item.currency} · {item.days} يوم · {payments.find(method=>method.id===item.method_id)?.name}</p>
        <p>مرجع العملية: {item.reference}</p>
        {item.receipt_path&&<button className="text-button" type="button" onClick={()=>setVisibleReceipt(visibleReceipt===item.id?null:item.id)}>
          {visibleReceipt===item.id?'إخفاء الإيصال':'عرض الإيصال'}
        </button>}
        {item.receipt_path&&visibleReceipt===item.id&&<PaymentReceipt path={item.receipt_path}/>}
        {item.review_note&&<p>{item.review_note}</p>}
        {item.status==='pending'?<div className="dialog-actions">
          <button className="primary" disabled={busy||!item.receipt_path} onClick={()=>{setStatus('');setReviewTarget({request:item,status:'approved'});}}>مراجعة وتأكيد الدفع</button>
          <button className="danger" disabled={busy} onClick={()=>{setStatus('');setReviewTarget({request:item,status:'rejected'});}}>رفض</button>
          {!item.receipt_path&&<small>الطلب القديم محتاج إعادة تقديمه بصورة إيصال.</small>}
        </div>:<small>{item.status==='approved'?'تم التفعيل':'مرفوض'}{item.payment_verified?' · تم تأكيد وصول الدفع':''}{item.reviewed_at?' · '+new Date(item.reviewed_at).toLocaleString('ar-EG'):''}</small>}
      </div>)}</section>}
    {tab==='leads'&&<section className="settings-card"><h2>طلبات الانضمام</h2>
      {!leads.length&&<p>لسه مفيش طلبات انضمام.</p>}
      {leads.map(item=><div className="notice" key={item.id}><strong>{item.name} · {plans.find(plan=>plan.id===item.plan_id)?.name}</strong>
        <p><bdi>{item.email}</bdi></p>
        <small>{new Date(item.created_at).toLocaleString('ar-EG')} · {item.status==='new'?'جديد':item.status==='contacted'?'تم التواصل':'مغلق'}</small>
        {item.invited_user_id&&<small>اسم المستخدم · <bdi>{members.find(member=>member.user_id===item.invited_user_id)?.username??'—'}</bdi> · {item.invite_accepted_at?'فعّل حسابه':'بانتظار اختيار كلمة المرور'}</small>}
        {item.status!=='closed'&&<div className="dialog-actions">
          {!item.invite_accepted_at&&<button className="primary" disabled={busy} onClick={()=>{
            setInviteLink(null);setInviteLead(item);setStatus('');
          }}><Link size={16}/>{item.invited_user_id?'جهّز رابط دعوة جديد':'أنشئ الحساب ورابط الدعوة'}</button>}
          {item.invite_accepted_at&&members.filter(member=>member.user_id===item.invited_user_id).map(member=>
            <button className="secondary" disabled={busy} key={member.user_id} onClick={()=>void copyLogin(member.username)}>انسخ رابط الدخول</button>)}
          {item.status==='new'&&<button className="secondary" disabled={busy} onClick={()=>void mutate(async()=>{
            checked(await cloud.from('hub_subscription_leads').update({status:'contacted'}).eq('id',item.id).select('id').single());
          })}>تم التواصل</button>}
          {!item.invited_user_id&&<button className="secondary" disabled={busy} onClick={()=>void mutate(async()=>{
            checked(await cloud.from('hub_subscription_leads').update({status:'closed'}).eq('id',item.id).select('id').single());
          })}>إغلاق الطلب</button>}
        </div>}
        {item.invite_accepted_at&&share&&share.username===members.find(member=>member.user_id===item.invited_user_id)?.username&&
          <label>رابط دخول العميل<input type="url" value={share.url} readOnly dir="ltr" onFocus={event=>event.currentTarget.select()}/></label>}
      </div>)}</section>}
    {tab==='security'&&<OwnerSecurity/>}
    </div>
    {inviteLead&&<Modal title="دعوة المشترك" close={()=>{if(!busy){setInviteLead(null);setInviteLink(null);}}}>
      <p>{inviteLead.name} · <bdi>{inviteLead.email}</bdi></p>
      {inviteLink?<div className="form">
        <label>اسم المستخدم<input readOnly dir="ltr" value={inviteLink.username} onFocus={event=>event.currentTarget.select()}/></label>
        <label>رابط الدعوة<input readOnly dir="ltr" value={inviteLink.url} onFocus={event=>event.currentTarget.select()}/></label>
        <p className="hint">ابعته للعميل على الخاص. الرابط صالح لمرة واحدة، والعميل بيختار كلمة مروره بنفسه.</p>
        <button className="primary" onClick={()=>void navigator.clipboard.writeText(inviteLink.url)
          .then(()=>setStatus('تم نسخ رابط الدعوة')).catch(()=>setStatus('انسخ الرابط من الخانة فوق.'))}>انسخ رابط الدعوة</button>
      </div>:<form className="form" onSubmit={invite}>
        {!inviteLead.invited_user_id&&<label>اسم المستخدم
          <input name="username" required dir="ltr" minLength={3} maxLength={32} pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,31}"
            defaultValue={inviteLead.email.split('@')[0].toLowerCase().replace(/[^a-z0-9_.-]/g,'').slice(0,32)}/>
        </label>}
        <p className="hint">حساب العميل يبدأ بالخطة المجانية. يقدر يرفع إيصال الدفع بعد الدخول.</p>
        <button className="primary" disabled={busy}>{busy?'جارٍ التجهيز…':'جهّز رابط الدعوة'}</button>
      </form>}
      {status&&<p className="hint" role="status">{status}</p>}
    </Modal>}
    {reviewTarget&&<Modal title={reviewTarget.status==='approved'?'تأكيد استلام التحويل':'رفض طلب الاشتراك'}
      close={()=>{if(!busy)setReviewTarget(null);}}>
      <p><strong>{reviewTarget.request.price} {reviewTarget.request.currency}</strong> · مرجع العملية <bdi>{reviewTarget.request.reference}</bdi></p>
      {reviewTarget.request.receipt_path&&<PaymentReceipt path={reviewTarget.request.receipt_path}/>}
      <form className="form" onSubmit={review}>
        {reviewTarget.status==='approved'&&<label className="check">
          <input name="paymentVerified" required type="checkbox" disabled={busy}/>
          راجعت حساب الاستلام وتأكدت من وصول المبلغ ومطابقة رقم العملية.
        </label>}
        <label>{reviewTarget.status==='rejected'?'سبب الرفض اللي هيظهر للمشترك':'ملاحظة تظهر للمشترك (اختياري)'}
          <textarea name="reviewNote" maxLength={500} required={reviewTarget.status==='rejected'} disabled={busy} rows={3}/>
        </label>
        {status&&<p role="alert" className="error">{status}</p>}
        <button className={reviewTarget.status==='approved'?'primary':'danger'} disabled={busy}>
          {reviewTarget.status==='approved'?'تأكيد الدفع وتفعيل الخطة':'تأكيد الرفض'}
        </button>
      </form>
    </Modal>}
  </section>;
}
function PaymentForm({item,busy,submit}:{item?:Payment;busy:boolean;submit:(event:FormEvent<HTMLFormElement>,item?:Payment)=>void}){
  return <form className="form" onSubmit={event=>submit(event,item)}>
    <label>الاسم<input name="name" required maxLength={80} defaultValue={item?.name}/></label>
    <label>تعليمات التحويل للعملاء<textarea name="instructions" required rows={3} maxLength={2000} defaultValue={item?.instructions}/></label>
    <label className="check"><input type="checkbox" name="enabled" defaultChecked={item?.enabled??true}/>طريقة الدفع متاحة</label>
    <button className="primary" disabled={busy}>حفظ طريقة الدفع</button>
  </form>;
}
