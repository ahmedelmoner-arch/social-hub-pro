export function createAuthSessionStorage(persistent,tab,key){
  const tabMode=key+'-tab-only';
  const isTemporary=()=>tab.getItem(tabMode)==='1';
  const active=()=>isTemporary()?tab:persistent;
  return {
    getItem(name){return active().getItem(name);},
    setItem(name,value){active().setItem(name,value);},
    removeItem(name){active().removeItem(name);},
    beginTemporary(){
      if(isTemporary())return;
      const session=persistent.getItem(key);
      if(session)tab.setItem(key,session);
      tab.setItem(tabMode,'1');
      persistent.removeItem(key);
    },
    remember(){
      if(!isTemporary())return;
      const session=tab.getItem(key);
      if(!session)throw new Error('No session to save');
      persistent.setItem(key,session);
      tab.removeItem(key);
      tab.removeItem(tabMode);
    },
    observes(session){
      const raw=active().getItem(key);
      if(!session)return !raw;
      try{return JSON.parse(raw??'null')?.access_token===session.access_token;}
      catch{return false;}
    }
  };
}
