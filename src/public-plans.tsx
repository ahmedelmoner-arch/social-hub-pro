import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {ArrowUpLeft,Check,CircleHelp,Layers3,LayoutGrid} from 'lucide-react';
import {checked,cloud} from './cloud';
import type {Plan} from './cloud';
import {Modal} from './ui';

const order=['free','bronze','silver','gold'];

export function PublicPlans(){
  const [plans,setPlans]=useState<Plan[]>([]);
  const [choice,setChoice]=useState('');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [formError,setFormError]=useState('');
  const [loading,setLoading]=useState(true);
  const section=useRef<HTMLElement>(null);
  useEffect(()=>{
    void cloud.from('hub_plans').select('*').eq('available',true).then(result=>{
      setLoading(false);
      if(result.error){setStatus('تعذّر تحميل الخطط. حاول تحديث الصفحة.');return;}
      setPlans((result.data??[]).sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id)));
    });
  },[]);
  useEffect(()=>{
    if(!loading&&location.hash==='#plans')section.current?.scrollIntoView();
  },[loading]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const form=event.currentTarget;
    const values=new FormData(form);
    setBusy(true);
    setStatus('');setFormError('');
    try{
      const result=await cloud.from('hub_subscription_leads').insert({
        name:String(values.get('name')).trim(),email:String(values.get('email')).trim().toLowerCase(),plan_id:choice
      });
      if(result.error?.code!=='23505')checked(result);
      form.reset();
      setChoice('');
      setStatus('وصل طلبك. إدارة المنصة هتتواصل معك على البريد اللي أدخلته.');
    }catch{setFormError('تعذّر إرسال الطلب. تأكد من البيانات وحاول مرة تانية.');}
    finally{setBusy(false);}
  }
  return <section ref={section} id="plans" className="public-plans" aria-labelledby="public-plans-title">
    <div className="heading plan-heading"><div><h2 id="public-plans-title">خطط Social Hub Pro</h2>
      <p>اختار عدد ملفات الحسابات والمنصات اللي تناسب شغلك.</p></div></div>
    {loading&&<p className="admin-status" role="status"><span className="spinner" aria-hidden="true"/> جارٍ تحميل الخطط…</p>}
    <div className="pricing-grid">{plans.map(plan=><article className="settings-card pricing-card" data-tier={plan.id} key={plan.id}>
      <div className="pricing-card-head"><span className="stat-icon tier-icon"><Layers3 size={20}/></span><h3>{plan.name}</h3></div>
      <p className="plan-price">{plan.id==='free'?'مجاني':<><bdi>{plan.price} {plan.currency}</bdi><small>لكل {plan.days} يوم</small></>}</p>
      <ul className="pricing-features">
        <li><Check size={17}/>{plan.account_limit} ملف حساب</li>
        <li className="pricing-platforms"><span className="pricing-platform-heading"><LayoutGrid size={17}/>المنصات المتاحة</span>
          {plan.platforms.length?<ul className="pricing-platform-list">{plan.platforms.map(platform=>
            <li key={platform}><Check size={14} aria-hidden="true"/><bdi>{platform}</bdi></li>)}</ul>:
            <small>المنصات تُحدد من الإدارة</small>}
        </li>
        {plan.localai_enabled&&<li><Check size={17}/>LocalAI</li>}
      </ul>
      <button className="primary" onClick={()=>{setChoice(plan.id);setStatus('');setFormError('');}}>اطلب اشتراك<ArrowUpLeft size={16}/></button>
    </article>)}</div>
    <p className="plan-hint"><CircleHelp size={18}/>على الويب والموبايل، فتح المنصات بيستخدم جلسة المتصفح الحالية. عزل جلسات الحسابات متاح في تطبيق ويندوز.</p>
    {choice&&<Modal title={'طلب اشتراك · '+plans.find(plan=>plan.id===choice)?.name} close={()=>!busy&&setChoice('')}>
      <form className="form" onSubmit={submit}>
      <p className="hint">هنستخدم البريد ده للتواصل معك بخصوص الخطة. بعد تجهيز حسابك، هتلاقي طريقة الدفع ورفع الإيصال من جوّه المنصة.</p>
      <div className="form-pair"><label>اسمك<input name="name" required minLength={2} maxLength={80} autoComplete="name"/></label>
        <label>بريد التواصل<input name="email" type="email" required maxLength={254} autoComplete="email" dir="ltr"/></label></div>
      {formError&&<p className="error" role="alert">{formError}</p>}
      <button className="primary" disabled={busy}>إرسال طلب الاشتراك</button>
    </form></Modal>}
    {status&&<p className="admin-status plan-result" role="status">{status}</p>}
  </section>;
}
