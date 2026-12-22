import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {authStorage,cloud,checked} from './cloud';

type Enrollment={id:string;qr:string;secret:string};
const hex=(bytes:Uint8Array)=>Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');

export function OwnerSecurity(){
  const [enabled,setEnabled]=useState(false);
  const [enrollment,setEnrollment]=useState<Enrollment|null>(null);
  const [recovery,setRecovery]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    void cloud.auth.mfa.listFactors().then(({data,error})=>{
      if(error)setStatus('تعذّر تحميل إعدادات التحقق.');
      else setEnabled(Boolean(data?.totp.length));
    });
  },[]);
  async function run(action:()=>Promise<void>){
    if(busy)return;
    setBusy(true);setStatus('');
    try{await action();}
    catch(reason){setStatus(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  async function enroll(){
    const result=await cloud.auth.mfa.enroll({factorType:'totp',issuer:'Social Hub Pro'});
    if(result.error)throw result.error;
    const {id,totp}=result.data;
    setEnrollment({id,qr:totp.qr_code,secret:totp.secret});
  }
  function verify(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const code=String(new FormData(event.currentTarget).get('code'));
    void run(async()=>{
      const result=await cloud.auth.mfa.challengeAndVerify({factorId:enrollment!.id,code});
      if(result.error)throw new Error('رمز التحقق غير صحيح أو انتهت صلاحيته.');
      setEnabled(true);setEnrollment(null);setStatus('تم تفعيل التحقق بخطوتين.');
    });
  }
  async function generateRecovery(){
    if(!window.confirm('إنشاء رمز جديد يلغي رمز الاستعادة السابق. هل تريد المتابعة؟'))return;
    const code=hex(crypto.getRandomValues(new Uint8Array(32)));
    const digest=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))));
    checked(await cloud.rpc('hub_set_owner_recovery',{p_digest:digest}));
    setRecovery(code);
    setStatus('تم إنشاء رمز استعادة جديد. احتفظ به لاستخدامه مرة واحدة.');
  }
  return <section className="settings-card">
    <h2>أمان حساب الأدمن</h2>
    <p>{enabled?'التحقق بخطوتين مفعّل.':'اربط تطبيق Authenticator للتحقق بخطوتين عند تسجيل الدخول.'}</p>
    {!enabled&&!enrollment&&<button className="secondary settings-action" disabled={busy} onClick={()=>void run(enroll)}>إعداد التحقق بخطوتين</button>}
    {enrollment&&<form className="form settings-action" onSubmit={verify}>
      <p>امسح الرمز بتطبيق Authenticator أو أدخل المفتاح يدويًا.</p>
      <img width="180" height="180" src={enrollment.qr} alt="رمز ربط تطبيق التحقق"/>
      <code className="recovery-code" dir="ltr">{enrollment.secret}</code>
      <label>رمز التحقق<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required dir="ltr"/></label>
      <div className="dialog-actions"><button className="primary" disabled={busy}>تفعيل</button>
        <button type="button" className="secondary" disabled={busy} onClick={()=>void run(async()=>{
          const result=await cloud.auth.mfa.unenroll({factorId:enrollment.id});if(result.error)throw result.error;setEnrollment(null);
        })}>إلغاء</button></div>
    </form>}
    <p className="settings-action">رمز الاستعادة يتيح تغيير كلمة مرور الأدمن. تطبيق التحقق يظل مرتبطًا بحسابك.</p>
    <button className="secondary settings-action" disabled={busy} onClick={()=>void run(generateRecovery)}>إنشاء رمز استعادة كلمة المرور</button>
    {recovery&&<div className="form settings-action"><label>رمز الاستعادة<input className="recovery-code" value={recovery} readOnly dir="ltr" onFocus={event=>event.target.select()}/></label></div>}
    {status&&<p className="admin-status settings-action" role="status">{status}</p>}
  </section>;
}

export function OwnerChallenge({verified,signOut}:{verified:()=>void;signOut:()=>void}){
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    authStorage.beginTemporary();
  },[]);
  async function challenge(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;
    const form=new FormData(event.currentTarget);
    const code=String(form.get('code'));
    setBusy(true);setError('');
    try{
      const factors=await cloud.auth.mfa.listFactors();
      const factor=factors.data?.totp[0];
      if(!factor)throw new Error('تعذّر تحميل وسيلة التحقق.');
      const result=await cloud.auth.mfa.challengeAndVerify({factorId:factor.id,code});
      if(result.error)throw new Error('رمز التحقق غير صحيح أو انتهت صلاحيته.');
      if(form.has('remember'))authStorage.remember();
      verified();
    }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{setBusy(false);}
  }
  return <section className="settings-card auth-card"><h2>التحقق بخطوتين للأدمن</h2>
    <form className="form" onSubmit={challenge}>
      <label>رمز تطبيق Authenticator<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required dir="ltr"/></label>
      <label className="check"><input type="checkbox" name="remember" disabled={busy}/>احفظ تسجيل الدخول على الجهاز ده</label>
      {error&&<p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>تأكيد الدخول</button>
      <button type="button" className="secondary" onClick={signOut}>خروج</button>
    </form>
  </section>;
}
