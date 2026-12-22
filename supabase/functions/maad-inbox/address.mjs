const label='[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const worker=new RegExp('^'+label+'\\.'+label+'\\.workers\\.dev$');
const pages=new RegExp('^'+label+'\\.pages\\.dev$');
const shortName=new RegExp('^'+label+'$');

export function resolveInboxAddress(value){
  if(typeof value!=='string'||value.length>500)return null;
  const address=value.trim().toLowerCase();
  if(shortName.test(address)){
    return 'https://'+address+'.clorox-sales.workers.dev';
  }
  if(!/^(?:https:\/\/)?[a-z0-9.-]+(?:\/(?:pair|read|v1\/inbox)?\/?)?$/.test(address))return null;
  const url=new URL(address.startsWith('https://')?address:'https://'+address);
  if(url.username||url.password||url.port||url.search||url.hash)return null;
  if(!worker.test(url.hostname)&&!pages.test(url.hostname))return null;
  return url.origin;
}
