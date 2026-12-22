const width=720;
const height=1280;
const fps=24;
const formats=['video/mp4','video/webm;codecs=vp8,opus','video/webm'];

export function reelFormat(){
  if(typeof MediaRecorder==='undefined'||typeof HTMLCanvasElement.prototype.captureStream!=='function')return undefined;
  return formats.find(format=>MediaRecorder.isTypeSupported(format));
}

function captionLines(context:CanvasRenderingContext2D,caption:string){
  const lines:string[]=[];
  let line='';
  for(const word of caption.trim().split(/\s+/).filter(Boolean)){
    const next=line?line+' '+word:word;
    if(line&&context.measureText(next).width>width-124){
      lines.push(line);
      line=word;
    }else line=next;
  }
  if(line)lines.push(line);
  if(lines.length>3)return [...lines.slice(0,2),lines[2]+'…'];
  return lines;
}

function loadImage(file:File,url:string,signal:AbortSignal){
  return new Promise<HTMLImageElement>((resolve,reject)=>{
    if(signal.aborted){reject(new DOMException('Aborted','AbortError'));return;}
    const image=new Image();
    const abort=()=>{image.src='';finish(new DOMException('Aborted','AbortError'));};
    function finish(error?:Error){
      signal.removeEventListener('abort',abort);
      if(error)reject(error);
      else resolve(image);
    }
    image.onload=()=>finish();
    image.onerror=()=>finish(new Error('invalid_image'));
    image.alt=file.name;
    signal.addEventListener('abort',abort,{once:true});
    image.src=url;
  });
}

export async function renderBrowserReel({image,caption,seconds,audio,signal}:{
  image:File;caption:string;seconds:number;audio:File|null;signal:AbortSignal;
}){
  const format=reelFormat();
  if(!format)throw new Error('unsupported');
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d');
  if(!context)throw new Error('unsupported');
  const imageUrl=URL.createObjectURL(image);
  let audioContext:AudioContext|undefined;
  let stream:MediaStream|undefined;
  let source:AudioBufferSourceNode|undefined;
  try{
    if(audio){
      audioContext=new AudioContext();
      await audioContext.resume();
    }
    const photo=await loadImage(image,imageUrl,signal);
    if(!photo.naturalWidth||!photo.naturalHeight||photo.naturalWidth*photo.naturalHeight>40_000_000)throw new Error('invalid_image');
    const font='700 54px "Cairo Variable", sans-serif';
    await document.fonts.load(font,caption).catch(()=>[]);
    context.font=font;
    const lines=captionLines(context,caption);
    const crop=Math.max(width/photo.naturalWidth,height/photo.naturalHeight);
    function paint(fraction:number){
      const scale=crop*(1+fraction*.12);
      const w=photo.naturalWidth*scale,h=photo.naturalHeight*scale;
      const layer=context!;
      layer.drawImage(photo,(width-w)/2,(height-h)/2,w,h);
      if(!lines.length)return;
      const shade=layer.createLinearGradient(0,height*.47,0,height);
      shade.addColorStop(0,'#170c2300');shade.addColorStop(1,'#170c23ec');
      layer.fillStyle=shade;layer.fillRect(0,height*.47,width,height*.53);
      layer.direction=/[\u0590-\u08ff]/.test(caption)?'rtl':'ltr';
      layer.textAlign='center';layer.textBaseline='bottom';layer.fillStyle='#fff';layer.font=font;
      lines.forEach((line,index)=>layer.fillText(line,width/2,height-165-(lines.length-1-index)*76,width-108));
    }
    paint(0);
    stream=canvas.captureStream(fps);
    if(audio&&audioContext){
      const decoded=await audioContext.decodeAudioData(await audio.arrayBuffer());
      const destination=audioContext.createMediaStreamDestination();
      source=audioContext.createBufferSource();
      source.buffer=decoded;
      source.connect(destination);
      for(const track of destination.stream.getAudioTracks())stream.addTrack(track);
    }
    if(signal.aborted)throw new DOMException('Aborted','AbortError');
    const recorder=new MediaRecorder(stream,{mimeType:format,videoBitsPerSecond:2_600_000});
    const chunks:Blob[]=[];
    const blob=await new Promise<Blob>((resolve,reject)=>{
      let animation=0;
      let started=0;
      let cancelled=false;
      function cleanup(){
        cancelAnimationFrame(animation);
        signal.removeEventListener('abort',abort);
        document.removeEventListener('visibilitychange',visibility);
      }
      function abort(){
        cancelled=true;
        cleanup();
        if(recorder.state!=='inactive')recorder.stop();
        else reject(new DOMException('Aborted','AbortError'));
      }
      function visibility(){if(document.hidden)abort();}
      recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
      recorder.onerror=()=>{
        cleanup();
        reject(new Error('recording_failed'));
      };
      recorder.onstop=()=>{
        cleanup();
        if(cancelled){reject(new DOMException('Aborted','AbortError'));return;}
        const type=(recorder.mimeType||format).split(';')[0];
        const result=new Blob(chunks,{type});
        if(result.size===0)reject(new Error('recording_failed'));
        else resolve(result);
      };
      const frame=(time:number)=>{
        const fraction=Math.min((time-started)/(seconds*1000),1);
        paint(fraction);
        if(fraction>=1){recorder.stop();return;}
        animation=requestAnimationFrame(frame);
      };
      try{
        recorder.start(500);
        source?.start();
        started=performance.now();
        signal.addEventListener('abort',abort,{once:true});
        document.addEventListener('visibilitychange',visibility);
        animation=requestAnimationFrame(frame);
      }catch(error){cleanup();reject(error);}
    });
    return new File([blob],blob.type==='video/mp4'?'social-hub-reel.mp4':'social-hub-reel.webm',{type:blob.type});
  }finally{
    URL.revokeObjectURL(imageUrl);
    for(const track of stream?.getTracks()??[])track.stop();
    await audioContext?.close().catch(()=>{});
  }
}
