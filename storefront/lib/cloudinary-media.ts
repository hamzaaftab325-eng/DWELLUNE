import "server-only";
import { createHash } from "node:crypto";

export const mediaPathPattern = /^[a-z0-9][a-z0-9_-]{0,79}\/[a-z0-9][a-z0-9_-]{0,119}\.(webp|png|jpe?g)$/;
const cloudinaryPath = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\/[a-z0-9-]+\.webp$/;
const maxBytes = 8 * 1024 * 1024;
type Config = { cloud: string; key: string; secret: string };
export type CloudinaryMedia = { provider:"cloudinary"; asset_id:string; public_id:string; version:number; signed_url?:string };
export type MediaDelivery = CloudinaryMedia | {provider:"supabase"};
type Params = Record<string,string>;
export function cloudinaryCloudName(){
  const cloud=process.env.CLOUDINARY_CLOUD_NAME?.trim();
  return cloud&&/^[a-zA-Z0-9_-]+$/.test(cloud)?cloud:null;
}
export function getCloudinaryConfig(): Config | null {
  const cloud=cloudinaryCloudName();
  const key=process.env.CLOUDINARY_API_KEY?.trim();
  const secret=process.env.CLOUDINARY_API_SECRET?.trim();
  if(!cloud||!key||!secret||!/^[a-zA-Z0-9_-]+$/.test(cloud)||!/^\d+$/.test(key))return null;
  return {cloud,key,secret};
}
export function mediaUploadProvider() {
  // Do not silently fall back to Supabase when the selected provider lacks credentials.
  return process.env.DWELLUNE_MEDIA_PROVIDER==="supabase"?"supabase":"cloudinary";
}
function publicId(path:string) {
  if(!cloudinaryPath.test(path))throw new Error("Invalid Cloudinary path");
  return "dwellune/products/"+path.slice(0,-5);
}
export function parseMediaDelivery(value:unknown,path:string):MediaDelivery|null {
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const media=value as Record<string,unknown>;
  if(media.provider==="supabase")return {provider:"supabase"};
  if(media.provider!=="cloudinary"||!cloudinaryPath.test(path)||media.public_id!==publicId(path)||
    typeof media.asset_id!=="string"||!/^[a-f0-9]{32}$/.test(media.asset_id)||
    typeof media.version!=="number"||!Number.isSafeInteger(media.version)||media.version<1)return null;
  const result:CloudinaryMedia={provider:"cloudinary",asset_id:media.asset_id,public_id:media.public_id as string,version:media.version};
  if(typeof media.signed_url==="string"&&verifiedOriginalUrl(media.signed_url,result))result.signed_url=media.signed_url;
  return result;
}
export function verifiedOriginalUrl(value:string,media:CloudinaryMedia){
  const cloud=cloudinaryCloudName();
  if(!cloud||value.length>600)return false;
  try {
    const url=new URL(value);
    const prefix="/"+cloud+"/image/authenticated/";
    if(url.origin!=="https://res.cloudinary.com"||url.username||url.password||url.search||url.hash||!url.pathname.startsWith(prefix))return false;
    const relative=url.pathname.slice(prefix.length);
    const parts=relative.split("/");
    return /^s--[a-zA-Z0-9_-]{8,64}--$/.test(parts[0]??"")&&parts.slice(1).join("/")===`v${media.version}/${media.public_id}.webp`;
  }catch{return false;}
}
export function parseCloudinaryImport(product:string,assetId:string,id:string,version:string,url:string){
  if(!id.startsWith("dwellune/products/"+product.toLowerCase()+"/"))return null;
  const path=id.slice("dwellune/products/".length)+".webp";
  const result=parseMediaDelivery({provider:"cloudinary",asset_id:assetId,public_id:id,version:Number(version),signed_url:url},path);
  return result?.provider==="cloudinary"&&result.signed_url?{path,media:result}:null;
}
function signature(params:Params,secret:string) {
  return createHash("sha256").update(Object.keys(params).sort().map(key=>key+"="+params[key]).join("&")+secret).digest("hex");
}
function signedForm(config:Config,params:Params) {
  const form=new FormData();
  for(const [key,value] of Object.entries(params))form.set(key,value);
  form.set("api_key",config.key);form.set("signature",signature(params,config.secret));
  return form;
}
async function callCloudinary(config:Config,action:"upload"|"destroy",body:FormData) {
  const response=await fetch(`https://api.cloudinary.com/v1_1/${config.cloud}/image/${action}`,{
    method:"POST",body,redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(25000),
  });
  if(!response.ok){await response.body?.cancel();throw new Error("Cloudinary operation failed");}
  return await response.json() as Record<string,unknown>;
}
export async function uploadCloudinaryImage(config:Config,path:string,file:File):Promise<CloudinaryMedia> {
  const id=publicId(path);
  const params={format:"webp",overwrite:"false",public_id:id,timestamp:String(Math.floor(Date.now()/1000)),type:"authenticated"};
  const form=signedForm(config,params);
  form.set("file",file,file.name);
  const data=await callCloudinary(config,"upload",form);
  const result=parseMediaDelivery({provider:"cloudinary",asset_id:data.asset_id,public_id:data.public_id,version:data.version},path);
  if(!result||result.provider!=="cloudinary"||data.resource_type!=="image"||data.type!=="authenticated"||data.format!=="webp")throw new Error("Unexpected Cloudinary response");
  return result;
}
export async function deleteCloudinaryImage(config:Config,path:string,media:CloudinaryMedia) {
  if(media.public_id!==publicId(path))throw new Error("Invalid Cloudinary reference");
  const params={invalidate:"true",public_id:media.public_id,timestamp:String(Math.floor(Date.now()/1000)),type:"authenticated"};
  const data=await callCloudinary(config,"destroy",signedForm(config,params));
  return data.result==="ok"||data.result==="not found";
}
export function signedCloudinaryUrl(config:Config,media:CloudinaryMedia) {
  // A single bounded responsive-friendly derivative avoids unbounded transform variants.
  const payload=`c_limit,w_1600/f_webp,q_auto/v${media.version}/${media.public_id}.webp`;
  const hash=createHash("sha256").update(payload+config.secret).digest("base64url").slice(0,8);
  return `https://res.cloudinary.com/${config.cloud}/image/authenticated/s--${hash}--/${payload}`;
}
export async function deliverCloudinaryImage(media:CloudinaryMedia) {
  const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
  const config=getCloudinaryConfig();
  const url=config?signedCloudinaryUrl(config,media):media.signed_url;
  if(!url)return new Response(null,{status:503,headers});
  try{
    // Signed originals are accepted only from the configured Cloudinary environment.
    // The server holds the capability and never redirects the browser to it.
    const response=await fetch(url,{headers:{Accept:"image/webp"},redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(12000)});
    const length=response.headers.get("Content-Length");
    if(response.status!==200||!response.body||response.headers.get("Content-Type")?.split(";")[0]!=="image/webp"||(length!==null&&(!/^\d+$/.test(length)||Number(length)>maxBytes||Number(length)<1))){
      await response.body?.cancel();
      return new Response(null,{status:response.status===404?404:502,headers});
    }
    const reader=response.body.getReader(),chunks:Uint8Array[]=[];
    let size=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();return new Response(null,{status:502,headers});}chunks.push(value);}}
    finally{reader.releaseLock();}
    if(!size)return new Response(null,{status:502,headers});
    const bytes=new Uint8Array(size);let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    return new Response(bytes,{headers:{...headers,"Content-Type":"image/webp"}});
  }catch{return new Response(null,{status:502,headers});}
}
