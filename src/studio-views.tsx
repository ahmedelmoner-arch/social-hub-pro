import {useEffect,useRef,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,FileText,Pin,Play} from 'lucide-react';
import {publicationStatus} from '../shared/publication.mjs';
import {readDraftImage} from './draft-images';
import type {DraftImage,ImageScope} from './draft-images';
import {draftDate,formattedSchedule,localDateTime} from './scheduling';
import type {Account,Entry} from './types';
import type {Text} from './ui';

function Cover({image,memberId,localId,preview}:{image?:DraftImage;preview?:string}&ImageScope){
  const ref=useRef<HTMLDivElement>(null);
  const [url,setUrl]=useState('');
  const [video,setVideo]=useState(false);
  useEffect(()=>{
    setUrl('');
    setVideo(Boolean(image?.mime?.startsWith('video/')));
    if(!image)return;
    let current=true;
    let objectUrl='';
    const load=()=>void readDraftImage(image,{memberId,localId}).then(blob=>{
      if(!current||!blob)return;
      objectUrl=URL.createObjectURL(blob);
      setVideo(blob.type.startsWith('video/')||Boolean(image.mime?.startsWith('video/')));
      setUrl(objectUrl);
    }).catch(()=>{});
    const observer=typeof IntersectionObserver!=='undefined'&&ref.current?
      new IntersectionObserver(records=>{if(records.some(record=>record.isIntersecting)){observer&&observer.disconnect();load();}},{rootMargin:'160px'}):null;
    if(observer&&ref.current)observer.observe(ref.current);
    else load();
    return ()=>{
      current=false;
      observer?.disconnect();
      if(objectUrl)URL.revokeObjectURL(objectUrl);
    };
  },[image,memberId,localId]);
  return <div ref={ref} className="studio-cover" aria-hidden="true">
    {preview?<img src={preview} alt=""/>:url?(video?<video src={url+'#t=0.1'} preload="metadata" muted playsInline/>:<img src={url} alt=""/>):<FileText size={36}/>}
    {video&&<span className="studio-play"><Play size={20} fill="currentColor"/></span>}
  </div>;
}

type ViewProps={entries:Entry[];accounts:Account[];now:number;language:string;t:Text;open:(entry:Entry)=>void;statuses:Record<string,string>};

export function StudioGallery({entries,accounts,now,language,t,open,statuses,scope,previewCovers}:ViewProps&
  {scope:ImageScope;previewCovers?:Record<string,string>}){
  return <div className="studio-gallery">{[...entries].reverse().sort((a,b)=>Number(Boolean(b.pinned))-Number(Boolean(a.pinned))).map(item=>{
    const destination=accounts.find(account=>item.targets?.some(target=>target.accountId===account.id));
    const status=publicationStatus(item,now);
    return <button key={item.id} className="studio-card" onClick={()=>open(item)}>
      <Cover image={item.images?.[0]} preview={previewCovers?.[item.id]} {...scope}/>
      <span className="studio-card-copy">
        <span className="studio-card-title"><strong>{item.title}</strong>{item.pinned&&<Pin size={16}/>}</span>
        {item.body&&<span className="studio-card-caption">{item.body}</span>}
        <span className="studio-card-footer">
          <span>{item.kind==='draft'&&<small className={'publication-state publication-'+status}>{statuses[status]}</small>}
            {destination&&<small>{destination.platform}</small>}</span>
          {(item.scheduledAt||item.date)&&<small><CalendarDays size={14}/>{formattedSchedule(item,language)}</small>}
        </span>
      </span>
    </button>;
  })}</div>;
}

export function weekDates(anchor:Date){
  const start=new Date(anchor);
  start.setHours(12,0,0,0);
  start.setDate(start.getDate()-((start.getDay()+6)%7));
  return Array.from({length:7},(_,index)=>{
    const day=new Date(start);
    day.setDate(day.getDate()+index);
    return day;
  });
}

export function StudioWeek({entries,accounts,now,language,t,open,statuses,anchor,changeWeek}:ViewProps&
  {anchor:Date;changeWeek:(date:Date)=>void}){
  const days=weekDates(anchor);
  const today=localDateTime(new Date(now)).date;
  const dateFormat=new Intl.DateTimeFormat(language,{day:'numeric',month:'short',year:'numeric'});
  const dayFormat=new Intl.DateTimeFormat(language,{weekday:'long',day:'numeric'});
  const timeFormat=new Intl.DateTimeFormat(language,{timeStyle:'short'});
  const postsByDay=new Map<string,Entry[]>();
  for(const item of entries){
    const date=draftDate(item);
    if(date)postsByDay.set(date,[...(postsByDay.get(date)??[]),item]);
  }
  function shift(days:number){
    const date=new Date(anchor);
    date.setDate(date.getDate()+days);
    changeWeek(date);
  }
  return <div className="studio-week">
    <div className="studio-week-toolbar">
      <strong>{dateFormat.formatRange(days[0],days[6])}</strong>
      <div className="segmented">
        <button type="button" aria-label={t('Previous week','الأسبوع السابق')} onClick={()=>shift(-7)}><ChevronLeft size={17}/></button>
        <button type="button" onClick={()=>changeWeek(new Date(now))}>{t('This week','الأسبوع الحالي')}</button>
        <button type="button" aria-label={t('Next week','الأسبوع التالي')} onClick={()=>shift(7)}><ChevronRight size={17}/></button>
      </div>
    </div>
    <div className="studio-week-grid">{days.map(day=>{
      const date=localDateTime(day).date;
      const posts=(postsByDay.get(date)??[]).sort((a,b)=>(a.scheduledAt??'').localeCompare(b.scheduledAt??''));
      return <section key={date} className="studio-week-day" aria-label={dayFormat.format(day)}>
        <h3 aria-current={date===today?'date':undefined}>{dayFormat.format(day)}</h3>
        {posts.length===0&&<p>{t('No posts','لا منشورات')}</p>}
        {posts.map(post=>{
          const status=publicationStatus(post,now);
          const account=accounts.find(item=>post.targets?.some(target=>target.accountId===item.id));
          return <button key={post.id} className={'studio-week-post publication-'+status} onClick={()=>open(post)}>
            <small>{post.scheduledAt?timeFormat.format(new Date(post.scheduledAt)):t('No time','بدون وقت')}</small>
            <strong>{post.title}</strong>
            <small>{account?.platform}{account&&post.kind==='draft'?' · ':''}{post.kind==='draft'&&statuses[status]}</small>
          </button>;
        })}
      </section>;
    })}</div>
  </div>;
}
