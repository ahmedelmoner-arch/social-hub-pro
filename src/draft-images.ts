import {cloud,checked} from './cloud';
import {addMedia,getMedia,removeMedia} from './media';
import type {Entry} from './types';

export type DraftImage=NonNullable<Entry['images']>[number];
export type ImageScope={memberId?:string;localId?:string};
export const draftImageTypes=['image/jpeg','image/png','image/webp','image/gif'];
export const draftVideoTypes=['video/mp4','video/quicktime','video/webm'];
export const maxDraftImages=12;
const maxImageBytes=8*1024*1024;
export const maxVideoBytes=25*1024*1024;
const bucket=cloud.storage.from('hub-draft-images');
const localName=(scope:ImageScope)=>'draft-images'+(scope.localId?'-'+scope.localId:'');
const objectName=(id:string,member:string)=>member+'/'+id;

export function imageAccepted(file:File){
  return draftImageTypes.includes(file.type)&&file.size>0&&file.size<=maxImageBytes;
}
export function videoAccepted(file:File){
  return draftVideoTypes.includes(file.type)&&file.size>0&&file.size<=maxVideoBytes;
}

export async function uploadDraftImage(image:DraftImage,file:File,scope:ImageScope){
  if(scope.memberId){
    checked(await bucket.upload(objectName(image.id,scope.memberId),file,{contentType:file.type}));
  }else await addMedia(file,localName(scope),image.id);
}

export async function readDraftImage(image:DraftImage,scope:ImageScope){
  if(scope.memberId)return checked(await bucket.download(objectName(image.id,scope.memberId)));
  return (await getMedia(image.id,localName(scope)))?.file??null;
}

export async function deleteDraftImages(images:DraftImage[],scope:ImageScope){
  if(!images.length)return;
  if(scope.memberId){
    const member=scope.memberId;
    checked(await bucket.remove(images.map(image=>objectName(image.id,member))));
  }else await Promise.all(images.map(image=>removeMedia(image.id,localName(scope))));
}
