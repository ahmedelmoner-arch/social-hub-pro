import {useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {createInviteClient} from './cloud';

export function MemberInvite({token,username}:{token:string;username:string}){
  const client=useRef<ReturnType<typeof createInviteClient>|null>(null);
  const verified=useRef(false);
  const passwordSaved=useRef(false);
  const [busy,setBusy]=useState(false);
  const [complete,setComplete]=useState(false);
  const [error,setError]=useState('');
  const login=new URL('./',location.href);
  login.searchParams.set('username',username);
  async function accept(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    setError('');
    const form=new FormData(event.currentTarget);
    const password=String(form.get('password')??'');
    if(password!==form.get('confirm')||password.length<12||new TextEncoder().encode(password).length>72){
      setError('اكتب كلمة مرور من 12 حرفًا على الأقل وتأكد إن التأكيد مطابق.');
      return;
    }
    if(!username||!/^[A-Za-z0-9_-]{32,256}$/.test(token)){
      setError('رابط الدعوة غير صالح. اطلب رابط جديد من إدارة المنصة.');
      return;
    }
    setBusy(true);
    try{
      const auth=client.current??=createInviteClient();
      if(!verified.current){
        const result=await auth.auth.verifyOtp({token_hash:token,type:'recovery'});
        if(result.error||result.data.user?.email!==username+'@members.socialhub.invalid'){
          throw new Error('رابط الدعوة غير صالح أو اتستخدم قبل كده. اطلب رابط جديد من الإدارة.');
        }
        verified.current=true;
      }
      if(!passwordSaved.current){
        const update=await auth.auth.updateUser({password});
        if(update.error)throw new Error('تعذّر حفظ كلمة المرور. اختار كلمة مرور قوية وجرّب تاني.');
        passwordSaved.current=true;
      }
      const completed=await auth.rpc('hub_finish_member_invite');
      if(completed.error||completed.data!==true)throw new Error('تعذّر إنهاء تفعيل الدعوة. جرّب تاني.');
      await auth.auth.signOut({scope:'local'}).catch(()=>{});
      history.replaceState(null,'',login);
      setComplete(true);
    }catch(reason){setError(reason instanceof Error?reason.message:'تعذّر تفعيل الدعوة.');}
    finally{setBusy(false);}
  }
  return <section className="settings-card auth-card">
    <h2>{complete?'حسابك جاهز':'تفعيل حساب المشترك'}</h2>
    <p>اسم المستخدم · <bdi>{username}</bdi></p>
    {complete?<a className="primary" href={login.href}>ادخل بحسابك</a>:<form className="form" onSubmit={accept}>
      <label>كلمة المرور الجديدة<input name="password" type="password" required minLength={12} autoComplete="new-password" dir="ltr"/></label>
      <label>تأكيد كلمة المرور<input name="confirm" type="password" required minLength={12} autoComplete="new-password" dir="ltr"/></label>
      {error&&<p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy?'جارٍ تفعيل الحساب…':'فعّل حسابك'}</button>
    </form>}
  </section>;
}
