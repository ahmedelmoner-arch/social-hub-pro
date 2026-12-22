import {useEffect,useState} from 'react';
import {Content} from './content';
import cover from './assets/workspace-orbit.webp';
import type {Entry} from './types';

function examplePosts():Entry[]{
  const morning=new Date();
  morning.setHours(23,59,0,0);
  return [
    {id:'82261bde-a86d-473f-9458-75a558a582b8',kind:'draft',title:'خطة الأسبوع',body:'أفكار المنشورات والكابشنات الجاهزة للمراجعة.',date:''},
    {id:'bbad6662-38f9-41e1-89ed-dbd4e02bf4a6',kind:'draft',title:'كواليس التصوير',body:'لقطات من تجهيز الحملة قبل إطلاقها.',date:''},
    {id:'d14aa16f-bdd5-4440-8d15-4f1dbfe567b4',kind:'draft',title:'إطلاق الحملة',body:'المنشور الافتتاحي لحملة هذا الأسبوع.',date:'',
      scheduledAt:morning.toISOString(),reviewStatus:'approved',pinned:true}
  ];
}

export function StudioPreview(){
  const [entries]=useState(examplePosts);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    document.documentElement.lang='ar';
    document.documentElement.dir='rtl';
  },[]);
  return <main className="portal studio-preview">
    <header className="portal-header">
      <span dir="ltr">Social Hub Pro</span>
      <a className="secondary" href="./?studio=1#login">افتح مساحة عملك</a>
    </header>
    <p className="hint">معاينة تفاعلية ببيانات تجريبية. التعديلات والحفظ متاحان داخل مساحة عملك.</p>
    <Content entries={entries} save={async()=>false} disabled accounts={[]} canOpen={()=>false} open={()=>{}}
      t={(_en,ar)=>ar} language="ar" report={setMessage} requestedDraft={null} clearRequestedDraft={()=>{}}
      previewCovers={{'d14aa16f-bdd5-4440-8d15-4f1dbfe567b4':cover}}/>
    {message&&<p role="status">{message}</p>}
  </main>;
}
