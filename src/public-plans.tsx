import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {checked,cloud} from './cloud';
import type {Plan} from './cloud';

const order=['free','bronze','silver','gold'];

export function PublicPlans(){
  const [plans,setPlans]=useState<Plan[]>([]);
  const [choice,setChoice]=useState('');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  useEffect(()=>{
    void cloud.from('hub_plans').select('*').eq('available',true).then(result=>{
      if(result.error){setStatus('تعذّر تحميل الخطط. حاول تحديث الصفحة.');return;}
      setPlans((result.data??[]).sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id)));
    });
  },[]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const form=event.currentTarget;
    const values=new FormData(form);
    setBusy(true);
    setStatus('');
    try{
      const result=await cloud.from('hub_subscription_leads').insert({
        name:String(values.get('name')).trim(),email:String(values.get('email')).trim().toLowerCase(),plan_id:choice
      });
      if(result.error?.code!=='23505')checked(result);
      form.reset();
      setChoice('');
      setStatus('وصل طلبك. إدارة المنصة هتتواصل معك على البريد اللي أدخلته.');
    }catch{setStatus('تعذّر إرسال الطلب. تأكد من البيانات وحاول مرة تانية.');}
    finally{setBusy(false);}
  }
  return <section id="plans" className="public-plans" aria-labelledby="public-plans-title">
    <div className="hero public-plan-hero"><div className="hero-content"><h2 id="public-plans-title">خطط Social Hub Pro</h2>
      <p>اختار عدد ملفات الحسابات والمنصات اللي تناسب شغلك.</p></div></div>
    <p className="hint">على الويب والموبايل، فتح المنصات بيستخدم جلسة المتصفح الحالية. عزل جلسات الحسابات متاح في نسخة Electron لويندوز.</p>
    <div className="admin-grid">{plans.map(plan=><article className="settings-card" key={plan.id}>
      <h2>{plan.name}</h2><p className="plan-price">{plan.id==='free'?'مجاني':plan.price+' '+plan.currency+' / '+plan.days+' يوم'}</p>
      <p>{plan.account_limit} ملف حساب</p>
      <p className="plan-platforms">{plan.platforms.join('، ')||'المنصات تُحدد من الإدارة'}</p>
      <button className="secondary" onClick={()=>{setChoice(plan.id);setStatus('');}}>اطلب اشتراك</button>
    </article>)}</div>
    {choice&&<form className="settings-card form" onSubmit={submit}>
      <h2>طلب اشتراك · {plans.find(plan=>plan.id===choice)?.name}</h2>
      <div className="form-pair"><label>اسمك<input name="name" required minLength={2} maxLength={80} autoComplete="name"/></label>
        <label>بريد التواصل<input name="email" type="email" required maxLength={254} autoComplete="email" dir="ltr"/></label></div>
      <button className="primary" disabled={busy}>إرسال طلب الاشتراك</button>
    </form>}
    {status&&<p className="admin-status" role="status">{status}</p>}
  </section>;
}
