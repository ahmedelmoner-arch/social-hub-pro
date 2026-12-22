import {useEffect,useState} from 'react';
import {Fingerprint,Trash2} from 'lucide-react';
import {cloud} from './cloud';
import type {Text} from './ui';

type KeyList=NonNullable<Awaited<ReturnType<typeof cloud.auth.passkey.list>>['data']>;

export const browserPasskeys=window.isSecureContext&&typeof window.PublicKeyCredential==='function';

export function passkeyMessage(error:unknown,t:Text){
  const code=typeof error==='object'&&error&&'code' in error?error.code:undefined;
  if(code==='passkey_disabled')return t('Passkeys are not enabled on the sign-in server yet.','الدخول بمفتاح مرور لسه غير مفعّل على سيرفر الدخول.');
  return t('The passkey request could not be completed. Try again or use your password.',
    'عملية مفتاح المرور ما اكتملتش. جرّب تاني أو استخدم كلمة المرور.');
}

export function PasskeySettings({t}:{t:Text}){
  const [keys,setKeys]=useState<KeyList>([]);
  const [availability,setAvailability]=useState<'loading'|'ready'|'unavailable'>('loading');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);

  useEffect(()=>{
    let active=true;
    if(!browserPasskeys){setAvailability('unavailable');return;}
    void cloud.auth.passkey.list().then(({data,error})=>{
      if(!active)return;
      if(error){setAvailability('unavailable');setStatus(passkeyMessage(error,t));}
      else {setKeys(data??[]);setAvailability('ready');}
    }).catch(()=>{
      if(active){setAvailability('unavailable');setStatus(t('Could not load your passkeys.','تعذّر تحميل مفاتيح المرور.'));}
    });
    return ()=>{active=false;};
  },[]);

  async function update(passkeyId?:string){
    if(busy)return;
    if(passkeyId&&!window.confirm(t('Remove this passkey from your account?','تحذف مفتاح المرور ده من حسابك؟')))return;
    setBusy(true);setStatus('');
    try{
      const response=passkeyId?await cloud.auth.passkey.delete({passkeyId}):await cloud.auth.registerPasskey();
      if(response.error)throw response.error;
      const {data,error}=await cloud.auth.passkey.list();
      if(error)throw error;
      setKeys(data??[]);
      setStatus(passkeyId?t('Passkey removed.','تم حذف مفتاح المرور.'):t('Passkey added. You can use it next time you sign in.','تم إضافة مفتاح المرور. تقدر تستخدمه في الدخول المرة الجاية.'));
    }catch(error){setStatus(passkeyMessage(error,t));}
    finally{setBusy(false);}
  }

  return <section className="settings-card">
    <h2 className="card-title"><Fingerprint size={20}/>{t('Passkeys','مفاتيح المرور')}</h2>
    <p>{t('Sign in with your device’s fingerprint, face recognition or screen lock.','سجّل الدخول ببصمة الجهاز أو التعرّف على الوجه أو قفل الشاشة.')}</p>
    {!browserPasskeys&&<p className="hint">{t('Open Social Hub in a browser that supports passkeys.','افتح Social Hub في متصفح بيدعم مفاتيح المرور.')}</p>}
    {availability==='loading'&&<small role="status">{t('Loading passkeys…','جارٍ تحميل مفاتيح المرور…')}</small>}
    {availability==='ready'&&<>
      {keys.map((key,index)=><div className="setting" key={key.id}>
        <span>{key.friendly_name||t('Passkey '+(index+1),'مفتاح مرور '+(index+1))}</span>
        <button className="text-button" disabled={busy} onClick={()=>void update(key.id)}>
          <Trash2 size={15}/>{t('Remove','حذف')}
        </button>
      </div>)}
      <button className="secondary settings-action" disabled={busy} onClick={()=>void update()}><Fingerprint size={17}/>{t('Add a passkey','أضف مفتاح مرور')}</button>
    </>}
    {status&&<p className="hint" role="status">{status}</p>}
  </section>;
}
