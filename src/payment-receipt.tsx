import {useEffect,useState} from 'react';
import {cloud} from './cloud';

export const receiptTypes=['image/jpeg','image/png','image/webp'];
export const receiptMaxBytes=5*1024*1024;

export function PaymentReceipt({path}:{path:string}){
  const [url,setUrl]=useState('');
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let active=true;
    let objectUrl='';
    setUrl('');setFailed(false);
    void cloud.storage.from('hub-payment-receipts').download(path).then(({data,error})=>{
      if(!active)return;
      if(error||!data||!receiptTypes.includes(data.type)){setFailed(true);return;}
      objectUrl=URL.createObjectURL(data);
      setUrl(objectUrl);
    }).catch(()=>{if(active)setFailed(true);});
    return ()=>{
      active=false;
      if(objectUrl)URL.revokeObjectURL(objectUrl);
    };
  },[path]);
  if(failed)return <p className="error" role="alert">تعذّر فتح صورة الإيصال.</p>;
  if(!url)return <p className="hint" role="status">جارٍ تحميل الإيصال…</p>;
  return <img className="payment-receipt-image" src={url} alt="صورة إيصال التحويل" onError={()=>setFailed(true)}/>;
}
