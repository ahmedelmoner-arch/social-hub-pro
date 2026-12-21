export type Media = {id:string;file:File};
async function transaction<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest<T>,scope?:string):Promise<T>{
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(scope?'social-hub-media-'+scope:'social-hub-media',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('files',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('files',mode);
      const request=run(tx.objectStore('files'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  } finally {db.close();}
}
export const readMedia=(scope?:string)=>transaction<Media[]>('readonly',store=>store.getAll(),scope);
export const addMedia=(file:File,scope?:string)=>transaction('readwrite',store=>store.put({id:crypto.randomUUID(),file}),scope);
export const removeMedia=(id:string,scope?:string)=>transaction('readwrite',store=>store.delete(id),scope);
