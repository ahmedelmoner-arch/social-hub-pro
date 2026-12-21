import {useCallback,useEffect,useRef,useState} from 'react';
import type {FormEvent,ReactNode} from 'react';
import type {Session} from '@supabase/supabase-js';
import {Layers3} from 'lucide-react';
import {App} from './app';
import {Admin} from './admin';
import {cloud,checked} from './cloud';
import type {Member,Payment,Plan,Upgrade} from './cloud';
import {stateSchema} from '../shared/model.mjs';
import {Modal} from './ui';
import {PublicPlans} from './public-plans';
import {OwnerChallenge} from './owner-security';

const setupCode=new URLSearchParams(location.hash.slice(1)).get('admin-setup');
const requestedUsername=new URLSearchParams(location.search).get('username')??'';
const suggestedUsername=/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(requestedUsername)?requestedUsername:'';
const title='Social Hub Pro';
function Frame({children}:{children:ReactNode}){
  return <main className="portal"><div className="portal-brand"><span className="brand-mark"><Layers3 size={23}/></span><h1>{title}</h1></div>{children}<footer>تصميم أحمد منير</footer></main>;
}
export function Portal(){
  const [session,setSession]=useState<Session|null>(null);
  const [loaded,setLoaded]=useState(false);
  const [problem,setProblem]=useState('');
  useEffect(()=>{
    const {data:{subscription}}=cloud.auth.onAuthStateChange((_event,next)=>{
      setSession(next);setLoaded(true);
    });
    return ()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    if(!session){document.documentElement.lang='ar';document.documentElement.dir='rtl';}
  },[session]);
  if(!loaded)return <Frame><p>جارٍ تجهيز تسجيل الدخول…</p></Frame>;
  if(session)return <SignedIn key={session.user.id} userId={session.user.id} signOut={()=>void cloud.auth.signOut().then(({error})=>{if(error)setProblem(error.message);})} signOutError={problem}/>;
  return <Frame><Login/></Frame>;
}
function Login(){
  const [setup,setSetup]=useState(Boolean(setupCode));
  const [recovery,setRecovery]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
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
  return <><section className="settings-card auth-card"><h2>{setup?'إعداد حساب الأدمن':recovery?'استعادة كلمة مرور الأدمن':'تسجيل الدخول'}</h2>
    <form className="form" onSubmit={signIn}>
      {!setup&&!recovery&&<label>اسم المستخدم أو بريد الأدمن<input name="username" required defaultValue={suggestedUsername} autoComplete="username" dir="ltr"/></label>}
      {recovery&&<label>رمز استعادة الأدمن<input name="recovery" pattern="[a-fA-F0-9]{64}" required autoComplete="off" dir="ltr"/></label>}
      <label>{recovery?'كلمة المرور الجديدة':'كلمة المرور'}<input key={recovery?'recovery-password':'password'} name="password" type="password" minLength={setup||recovery?12:undefined} required autoComplete={setup||recovery?'new-password':'current-password'} dir="ltr"/></label>
      {setup&&<p className="hint">اختر كلمة مرور من 12 حرفًا على الأقل. رابط الإعداد صالح لمرة واحدة.</p>}
      {error&&<p role="alert" className="error">{error}</p>}
      {notice&&<p role="status">{notice}</p>}
      <button className="primary" disabled={busy}>{setup?'تفعيل حساب الأدمن':recovery?'تغيير كلمة المرور':'دخول'}</button>
      {!setup&&<button type="button" className="text-button" disabled={busy} onClick={()=>{setRecovery(value=>!value);setError('');setNotice('');}}>
        {recovery?'العودة إلى تسجيل الدخول':'استعادة كلمة مرور الأدمن'}
      </button>}
      {!setup&&!recovery&&!suggestedUsername&&<a href="#plans" className="text-button">شوف الخطط واطلب اشتراك</a>}
    </form>
  </section>{!setup&&!recovery&&!suggestedUsername&&<PublicPlans/>}</>;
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
  if(owner)return <App owner={{userId,panel:<Admin/>,controls:logout}}/>;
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
        const conflict='مساحة العمل اتعدّلت من جهاز أو تبويب تاني. احتفظ بتعديلك وحدّث الصفحة قبل المحاولة.';
        if(version.current===null){
          const result=await cloud.from('hub_workspaces').insert({user_id:userId,state}).select('version').single();
          if(result.error?.code==='23505')throw new Error(conflict);
          version.current=checked(result)!.version;
          return;
        }
        const row=checked(await cloud.from('hub_workspaces').update({state}).eq('user_id',userId).eq('version',version.current).select('version').maybeSingle());
        if(!row)throw new Error(conflict);
        version.current=row.version;
      },
      controls:<><button className="secondary" onClick={()=>setShowPlans(true)}>{plan.name} · الخطط</button>{logout}</>
    }}/>
    {showPlans&&<UpgradePlans plans={plans} member={member} close={()=>setShowPlans(false)}/>}
  </>;
}
function UpgradePlans({plans,member,close}:{plans:Plan[];member:Member;close:()=>void}){
  const [methods,setMethods]=useState<Payment[]>([]);
  const [requests,setRequests]=useState<Upgrade[]>([]);
  const [method,setMethod]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [ready,setReady]=useState(false);
  const reload=useCallback(async()=>{
    try {
      const [payments,history]=await Promise.all([
        cloud.from('hub_payment_methods').select('*').eq('enabled',true),
        cloud.from('hub_upgrade_requests').select('id,user_id,plan_id,method_id,reference,price,currency,days,status').eq('user_id',member.user_id).order('created_at',{ascending:false})
      ]);
      setMethods(checked(payments)??[]);setRequests(checked(history)??[]);
    }catch(reason){
      setError(reason instanceof Error&&reason.message.includes('Transfer was already used')?'رقم التحويل ده اتستخدم قبل كده.':reason instanceof Error?reason.message:String(reason));
    }
    finally{setReady(true);}
  },[member.user_id]);
  useEffect(()=>{void reload();},[reload]);
  const available=plans.filter(item=>item.available&&item.id!=='free');
  async function request(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');
    const form=event.currentTarget;
    const data=new FormData(form);
    try{
      checked(await cloud.from('hub_upgrade_requests').insert({
        plan_id:String(data.get('plan')),method_id:method,reference:String(data.get('reference')).trim()
      }));
      form.reset();setMethod('');await reload();
    }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  return <Modal title="الخطط والاشتراك" close={close}>
    <p className="hint">خطط الويب بتحدد عدد ملفات الحسابات المحفوظة. عزل جلسات تسجيل الدخول متاح في تطبيق ويندوز.</p>
    {available.map(plan=><div className="notice" key={plan.id}><strong>{plan.name} · {plan.price} {plan.currency}</strong>
      <p>{plan.account_limit} حساب · {plan.days} يوم</p><small>{plan.platforms.join('، ')}</small></div>)}
    {ready&&(!available.length||!methods.length)&&<p>الترقية مش متاحة حاليًا.</p>}
    {available.length>0&&methods.length>0&&!requests.some(item=>item.status==='pending')&&<form className="form" onSubmit={request}>
      <label>اختر الخطة<select name="plan" required>{available.map(plan=><option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label>
      <label>طريقة الدفع<select required value={method} onChange={event=>setMethod(event.target.value)}><option value="">اختر طريقة الدفع</option>{methods.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {method&&<p className="payment-instructions">{methods.find(item=>item.id===method)?.instructions}</p>}
      <label>رقم العملية بعد التحويل<input name="reference" required maxLength={180}/></label>
      <button className="primary" disabled={busy}>إرسال للمراجعة</button>
    </form>}
    {requests.map(item=><div className="notice" key={item.id}>{plans.find(plan=>plan.id===item.plan_id)?.name} · {item.price} {item.currency} · {item.status==='pending'?'قيد المراجعة':item.status==='approved'?'تم التفعيل':'مرفوض'}</div>)}
    {error&&<p className="error" role="alert">{error}</p>}
  </Modal>;
}
