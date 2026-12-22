import {useCallback,useEffect,useRef,useState} from 'react';
import type {FormEvent,ReactNode} from 'react';
import type {Session} from '@supabase/supabase-js';
import {ArrowDown,Eye,EyeOff,Fingerprint,Network,LayoutGrid,LockKeyhole,LogIn,ShieldCheck} from 'lucide-react';
import {App} from './app';
import {Admin} from './admin';
import {authStorage,cloud,checked} from './cloud';
import type {Member,OwnerData,Payment,Plan,Upgrade} from './cloud';
import {accountSchema,contentSchema,mergeLegacyAccounts,stateSchema} from '../shared/model.mjs';
import {readDraftImage,uploadDraftImage} from './draft-images';
import {IconButton,Modal} from './ui';
import {PublicPlans} from './public-plans';
import {OwnerChallenge} from './owner-security';
import {browserPasskeys,passkeyMessage} from './passkeys';
import {PaymentReceipt,receiptMaxBytes,receiptTypes} from './payment-receipt';
import {MemberInvite} from './member-invite';

const setupCode=new URLSearchParams(location.hash.slice(1)).get('admin-setup');
const inviteToken=new URLSearchParams(location.hash.slice(1)).get('member-invite');
const requestedUsername=new URLSearchParams(location.search).get('username')??'';
const suggestedUsername=/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(requestedUsername)?requestedUsername:'';
const title='Social Hub Pro';
const workspaceConflict='مساحة العمل اتعدّلت من جهاز أو تبويب تاني. احتفظ بتعديلك وحدّث الصفحة قبل المحاولة.';
function Frame({children,loginLink=false}:{children:ReactNode;loginLink?:boolean}){
  return <main className="portal">
    <header className="portal-header"><div className="portal-brand" dir="ltr"><span className="brand-mark"><Network size={25} strokeWidth={2.1}/></span><h1>{title}</h1></div>
      {loginLink&&<nav className="portal-navigation" aria-label="التنقل في الموقع">
        <a href="#plans">الخطط</a>
        <a className="secondary portal-login-link" href="#login">تسجيل الدخول</a>
      </nav>}
    </header>
    {children}
    <footer><span>Social Hub Pro</span><span>تصميم أحمد منير</span></footer>
  </main>;
}
export function Portal(){
  const [session,setSession]=useState<Session|null>(null);
  const [loaded,setLoaded]=useState(false);
  const [problem,setProblem]=useState('');
  useEffect(()=>{
    const {data:{subscription}}=cloud.auth.onAuthStateChange((_event,next)=>{
      if(authStorage.observes(next))setSession(next);
      setLoaded(true);
    });
    return ()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    if(!session||inviteToken!==null){document.documentElement.lang='ar';document.documentElement.dir='rtl';}
  },[session]);
  if(inviteToken!==null)return <Frame><MemberInvite token={inviteToken} username={suggestedUsername}/></Frame>;
  if(!loaded)return <Frame><p>جارٍ تجهيز تسجيل الدخول…</p></Frame>;
  if(session)return <SignedIn key={session.user.id} userId={session.user.id} signOut={()=>void cloud.auth.signOut({scope:'local'}).then(({error})=>{if(error)setProblem(error.message);})} signOutError={problem}/>;
  return <Frame loginLink={!setupCode&&!suggestedUsername}><Login/></Frame>;
}
function Login(){
  const [setup,setSetup]=useState(Boolean(setupCode));
  const [recovery,setRecovery]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [showPassword,setShowPassword]=useState(false);
  const landing=!setup&&!recovery&&!suggestedUsername;
  async function signInWithPasskey(){
    if(busy)return;
    setBusy(true);setError('');setNotice('');
    try{
      const result=await cloud.auth.signInWithPasskey();
      if(result.error)throw result.error;
    }catch(reason){setError(passkeyMessage(reason,(_en,ar)=>ar));}
    finally{setBusy(false);}
  }
  async function signIn(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const data=new FormData(event.currentTarget);
    const name=String(data.get('username')??'').trim().toLowerCase();
    const password=String(data.get('password')??'');
    setBusy(true);setError('');setNotice('');
    try {
      if(recovery){
        const code=String(data.get('recovery')??'').trim().toLowerCase();
        const result=await cloud.functions.invoke('owner-setup',{body:{action:'recover',code,password}});
        if(result.error)throw new Error('تعذّرت الاستعادة. تأكد أن الرمز صحيح ولم يُستخدم.');
        setRecovery(false);
        setNotice('تم تغيير كلمة المرور. ادخل ببريد الأدمن وكلمة المرور الجديدة.');
      }else if(setup){
        const result=await cloud.functions.invoke<{email:string}>('owner-setup',{body:{code:setupCode,password}});
        if(result.error || !result.data)throw new Error('تعذّر إعداد الأدمن. الرابط صالح لمرة واحدة.');
        history.replaceState({},'',location.pathname+location.search);
        setSetup(false);
        const signIn=await cloud.auth.signInWithPassword({email:result.data.email,password});
        if(signIn.error)throw signIn.error;
      }else{
        const {error:loginError}=await cloud.auth.signInWithPassword({
          email:name.includes('@')?name:name+'@members.socialhub.invalid',password
        });
        if(loginError)throw new Error('تعذّر تسجيل الدخول. تأكد من اسم المستخدم وكلمة المرور.');
      }
    }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  const heading=setup?'إعداد حساب الأدمن':recovery?'استعادة كلمة مرور الأدمن':'تسجيل الدخول';
  return <>
    <div className={'login-layout'+(landing?'':' login-layout-single')}>
      {landing&&<section className="auth-feature" aria-labelledby="landing-title">
        <div className="auth-feature-copy">
          <h2 id="landing-title">من أول مسودة<br/><span>لحد موعد النشر.</span></h2>
          <p>نظّم حساباتك، جهّز الصور والريلز، وتابع النشر من تقويم واحد.</p>
          <div className="landing-actions">
            <a href="./?preview=studio" className="feature-link"><LayoutGrid size={17}/>جرّب الاستوديو</a>
            <a href="#plans" className="feature-link">استكشف الخطط<ArrowDown size={17}/></a>
          </div>
        </div>
        <div className="auth-sculpture" aria-hidden="true"/>
      </section>}
      <section id="login" className="settings-card auth-card" aria-labelledby="login-title">
    <div className="auth-card-head"><span className="stat-icon violet" aria-hidden="true">{setup||recovery?<LockKeyhole size={22}/>:<LogIn size={22}/>}</span>
      <h2 id="login-title">{heading}</h2>
      {!setup&&!recovery&&<p>ادخل ببيانات حسابك للوصول إلى مساحة العمل.</p>}
    </div>
    <form className="form" onSubmit={signIn}>
      {!setup&&!recovery&&<label>اسم المستخدم أو بريد الأدمن<input name="username" required defaultValue={suggestedUsername} autoComplete="username" dir="ltr"/></label>}
      {recovery&&<label>رمز استعادة الأدمن<input name="recovery" pattern="[a-fA-F0-9]{64}" required autoComplete="off" dir="ltr"/></label>}
      <div className="password-group">
        <label htmlFor="portal-password">{recovery?'كلمة المرور الجديدة':'كلمة المرور'}</label>
        <div className="password-field" dir="ltr">
          <input id="portal-password" key={recovery?'recovery-password':'password'} name="password" type={showPassword?'text':'password'} minLength={setup||recovery?12:undefined} required autoComplete={setup||recovery?'new-password':'current-password'}/>
          <IconButton label={showPassword?'إخفاء كلمة المرور':'إظهار كلمة المرور'} pressed={showPassword} click={()=>setShowPassword(value=>!value)}>
            {showPassword?<EyeOff size={18}/>:<Eye size={18}/>}
          </IconButton>
        </div>
      </div>
      {setup&&<p className="hint">اختر كلمة مرور من 12 حرفًا على الأقل. رابط الإعداد صالح لمرة واحدة.</p>}
      {error&&<p role="alert" className="error">{error}</p>}
      {notice&&<p role="status">{notice}</p>}
      <button className="primary auth-submit" disabled={busy}>{busy?<span className="spinner" aria-hidden="true"/>:<LogIn size={17}/>}
        {setup?'تفعيل حساب الأدمن':recovery?'تغيير كلمة المرور':'دخول'}
      </button>
      {!setup&&!recovery&&browserPasskeys&&<button type="button" className="secondary auth-submit" disabled={busy} onClick={()=>void signInWithPasskey()}>
        <Fingerprint size={18}/>الدخول بمفتاح مرور
      </button>}
      {!setup&&<button type="button" className="text-button auth-recovery" disabled={busy} onClick={()=>{setRecovery(value=>!value);setShowPassword(false);setError('');setNotice('');}}>
        {recovery?'العودة إلى تسجيل الدخول':'استعادة كلمة مرور الأدمن'}
      </button>}
    </form>
    {landing&&<p className="auth-footnote"><ShieldCheck size={16}/> سجّل الدخول بحساب Social Hub Pro، وبيانات دخول منصات السوشيال بتدخلها على المنصات نفسها.</p>}
      </section>
    </div>
    {landing&&<PublicPlans/>}
  </>;
}
function SignedIn({userId,signOut,signOutError}:{userId:string;signOut:()=>void;signOutError:string}){
  const [owner,setOwner]=useState(false);
  const [ownerIdentity,setOwnerIdentity]=useState(false);
  const [member,setMember]=useState<Member|null>(null);
  const [plans,setPlans]=useState<Plan[]>([]);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState('');
  const [showPlans,setShowPlans]=useState(false);
  const version=useRef<number|null>(null);
  const refresh=useCallback(async()=>{
    try{
      const [admin,identity,profile,catalog]=await Promise.all([
        cloud.rpc('hub_is_owner'),cloud.rpc('hub_owner_identity'),cloud.from('hub_members').select('*').eq('user_id',userId).maybeSingle(),
        cloud.from('hub_plans').select('*')
      ]);
      setOwner(checked(admin)===true);setOwnerIdentity(checked(identity)===true);setMember(checked(profile));setPlans(checked(catalog)??[]);setError('');
    }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setReady(true);}
  },[userId]);
  useEffect(()=>{
    void refresh();
    const handle=setInterval(()=>void refresh(),30000);
    const focus=()=>void refresh();
    window.addEventListener('focus',focus);
    return ()=>{clearInterval(handle);window.removeEventListener('focus',focus);};
  },[refresh]);
  const logout=<button className="secondary" onClick={signOut}>خروج</button>;
  const issue=error||signOutError;
  if(!ready||issue)return <Frame><p>{issue||'جارٍ تحميل حسابك…'}</p>{issue&&<button className="secondary" onClick={()=>void refresh()}>إعادة المحاولة</button>}{logout}</Frame>;
  if(ownerIdentity&&!owner)return <Frame><OwnerChallenge verified={()=>void refresh()} signOut={signOut}/></Frame>;
  if(owner){
    async function saveWorkspace(data:OwnerData){
      if(version.current===null){
        const result=await cloud.from('hub_owner_studio').insert({user_id:userId,...data}).select('version').single();
        if(result.error?.code==='23505')throw new Error(workspaceConflict);
        version.current=checked(result)!.version;
        return;
      }
      const row=checked(await cloud.from('hub_owner_studio').update(data).eq('user_id',userId).eq('version',version.current).select('version').maybeSingle());
      if(!row)throw new Error(workspaceConflict);
      version.current=row.version;
    }
    return <App owner={{
      userId,panel:<Admin/>,controls:logout,saveWorkspace,
      readWorkspace:async legacy=>{
        const row=checked(await cloud.from('hub_owner_studio').select('accounts,content,version').eq('user_id',userId).maybeSingle());
        version.current=row?.version??null;
        const synced=row?accountSchema.array().parse(row.accounts):[];
        const data={
          accounts:mergeLegacyAccounts(synced,legacy.accounts),
          content:row?contentSchema.array().parse(row.content):legacy.content
        };
        const images=new Map((row?[]:legacy.content).flatMap(entry=>entry.images??[]).map(image=>[image.id,image]));
        for(const image of images.values()){
          const blob=await readDraftImage(image,{localId:userId});
          if(blob&&!await readDraftImage(image,{memberId:userId}).catch(()=>null)){
            await uploadDraftImage(image,new File([blob],image.name,{type:blob.type}),{memberId:userId});
          }
        }
        if(data.accounts.length>synced.length||!row&&data.content.length)await saveWorkspace(data);
        return data;
      }
    }}/>;
  }
  if(!member?.enabled)return <Frame><section className="settings-card"><h2>الحساب غير متاح</h2><p>تواصل مع مسؤول المنصة لتفعيل حسابك.</p>{logout}</section></Frame>;
  const expired=member.expires_at!==null&&Date.parse(member.expires_at)<=Date.now();
  const plan=plans.find(item=>item.id===(expired?'free':member.plan_id));
  if(!plan)return <Frame><p>تعذّر تحميل خطتك.</p>{logout}</Frame>;
  return <>
    <App managed={{
      userId,plan,
      read:async()=>{
        const row=checked(await cloud.from('hub_workspaces').select('state,version').eq('user_id',userId).maybeSingle());
        version.current=row?.version??null;
        return row?stateSchema.parse(row.state):null;
      },
      save:async state=>{
        if(version.current===null){
          const result=await cloud.from('hub_workspaces').insert({user_id:userId,state}).select('version').single();
          if(result.error?.code==='23505')throw new Error(workspaceConflict);
          version.current=checked(result)!.version;
          return;
        }
        const row=checked(await cloud.from('hub_workspaces').update({state}).eq('user_id',userId).eq('version',version.current).select('version').maybeSingle());
        if(!row)throw new Error(workspaceConflict);
        version.current=row.version;
      },
      controls:<><button className="secondary plan-control" onClick={()=>setShowPlans(true)}><LayoutGrid size={15}/>{plan.name} · الخطط</button>{logout}</>
    }}/>
    {showPlans&&<UpgradePlans plans={plans} member={member} close={()=>setShowPlans(false)}/>}
  </>;
}
function UpgradePlans({plans,member,close}:{plans:Plan[];member:Member;close:()=>void}){
  const [methods,setMethods]=useState<Payment[]>([]);
  const [requests,setRequests]=useState<Upgrade[]>([]);
  const [method,setMethod]=useState('');
  const [selectedPlan,setSelectedPlan]=useState('');
  const [receipt,setReceipt]=useState<File|null>(null);
  const [preview,setPreview]=useState<string|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [ready,setReady]=useState(false);
  const reload=useCallback(async()=>{
    try {
      const [payments,history]=await Promise.all([
        cloud.from('hub_payment_methods').select('*').eq('enabled',true),
        cloud.from('hub_upgrade_requests').select('id,user_id,plan_id,method_id,reference,price,currency,days,status,receipt_path,payment_verified,review_note').eq('user_id',member.user_id).order('created_at',{ascending:false})
      ]);
      setMethods(checked(payments)??[]);setRequests(checked(history)??[]);
    }catch(reason){
      setError(reason instanceof Error&&reason.message.includes('Transfer was already used')?'رقم التحويل ده اتستخدم قبل كده.':reason instanceof Error?reason.message:String(reason));
    }
    finally{setReady(true);}
  },[member.user_id]);
  useEffect(()=>{void reload();},[reload]);
  const available=plans.filter(item=>item.available&&item.id!=='free');
  const plan=available.find(item=>item.id===selectedPlan)??available[0];
  async function request(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||!plan||!receipt)return;
    setBusy(true);setError('');
    const form=event.currentTarget;
    const data=new FormData(form);
    try{
      const payload=new FormData();
      payload.set('plan',plan.id);payload.set('method',method);payload.set('reference',String(data.get('reference')).trim());
      payload.set('price',String(plan.price));payload.set('currency',plan.currency??'');payload.set('receipt',receipt);
      const response=await cloud.functions.invoke('submit-payment',{body:payload});
      if(response.error){
        const context=response.error.context;
        const detail=context instanceof Response?await context.json().catch(()=>null):null;
        const messages:Record<string,string>={
          pending_request:'عندك طلب بالفعل قيد المراجعة. راجع حالة الطلب أسفل الصفحة.',
          reference_used:'رقم التحويل ده اتستخدم قبل كده لنفس طريقة الدفع.',
          quote_changed:'السعر أو العملة اتغيّروا. حدّث الصفحة قبل إعادة إرسال الطلب.',
          method_unavailable:'طريقة الدفع دي غير متاحة حاليًا.',
          invalid_receipt:'ارفع صورة إيصال صحيحة بصيغة PNG أو JPG أو WebP لحد ٥ ميجابايت.',
          invalid_payment:'راجع رقم التحويل والخطة وطريقة الدفع.',
          membership_required:'حساب المشترك غير متاح حاليًا. تواصل مع إدارة المنصة.'
        };
        throw new Error(messages[detail?.error]??'تعذّر إرسال الطلب. راجع سجل الطلبات قبل ما تعيد المحاولة.');
      }
      form.reset();setMethod('');setReceipt(null);await reload();
    }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  return <Modal title="الخطط والاشتراك" close={()=>{if(!busy)close();}}>
    <p className="hint">خطط الويب بتحدد عدد ملفات الحسابات المحفوظة. عزل جلسات تسجيل الدخول متاح في تطبيق ويندوز.</p>
    {available.map(plan=><div className="notice" key={plan.id}><strong>{plan.name} · {plan.price} {plan.currency}</strong>
      <p>{plan.account_limit} حساب · {plan.days} يوم</p><small>{plan.platforms.join('، ')}</small></div>)}
    {ready&&(!available.length||!methods.length)&&<p>الترقية مش متاحة حاليًا.</p>}
    {available.length>0&&methods.length>0&&!requests.some(item=>item.status==='pending')&&<form className="form" onSubmit={request}>
      <label>اختر الخطة<select name="plan" required disabled={busy} value={plan?.id??''}
        onChange={event=>setSelectedPlan(event.target.value)}>{available.map(plan=><option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label>
      <label>طريقة الدفع<select required value={method} disabled={busy} onChange={event=>setMethod(event.target.value)}><option value="">اختر طريقة الدفع</option>{methods.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {method&&plan&&<div className="payment-instructions"><strong>المبلغ المطلوب · <bdi>{plan.price} {plan.currency}</bdi></strong>
        <p>{methods.find(item=>item.id===method)?.instructions}</p></div>}
      <label>رقم العملية بعد التحويل<input name="reference" required maxLength={180} disabled={busy}/></label>
      <label>صورة إيصال التحويل<input type="file" accept={receiptTypes.join(',')} required disabled={busy} onChange={event=>{
        const file=event.target.files?.[0]??null;
        if(file&&(!receiptTypes.includes(file.type)||file.size<1||file.size>receiptMaxBytes)){
          event.target.value='';setReceipt(null);setError('ارفع صورة PNG أو JPG أو WebP حجمها لحد ٥ ميجابايت.');
          return;
        }
        setReceipt(file);setError('');
      }}/></label>
      <p className="hint">خلّي رقم العملية والمبلغ ظاهرين في الإيصال، وغطّي أي بيانات حساسة تانية. الطلب يتفعّل بعد مراجعة الإدارة.</p>
      <button className="primary" disabled={busy||!receipt}>{busy?'جارٍ رفع الإيصال…':'إرسال الإيصال للمراجعة'}</button>
    </form>}
    {requests.map(item=><div className="notice" key={item.id}>
      <strong>{plans.find(plan=>plan.id===item.plan_id)?.name} · {item.price} {item.currency} · {item.status==='pending'?'قيد المراجعة':item.status==='approved'?'تم التفعيل':'مرفوض'}</strong>
      <small>رقم العملية · <bdi>{item.reference}</bdi></small>
      {item.review_note&&<p>{item.review_note}</p>}
      {item.receipt_path&&<button className="text-button" type="button" onClick={()=>setPreview(preview===item.id?null:item.id)}>
        {preview===item.id?'إخفاء الإيصال':'عرض الإيصال'}
      </button>}
      {item.receipt_path&&preview===item.id&&<PaymentReceipt path={item.receipt_path}/>}
    </div>)}
    {error&&<p className="error" role="alert">{error}</p>}
  </Modal>;
}
