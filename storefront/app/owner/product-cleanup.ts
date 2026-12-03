import "server-only";
import {deleteCloudinaryImage,getCloudinaryConfig,parseMediaDelivery} from "@/lib/cloudinary-media";
import {ownerConnection,ownerRpc,mediaPathPattern,uuidPattern} from "./workspace-server";

function record(value:unknown){return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;}
export async function cleanProductMedia(token:string|undefined):Promise<number|null>{
 const connection=ownerConnection(token);
 if(!connection)return null;
 const result=await ownerRpc(token,"owner_product_cleanup",{p_done:[]});
 if(result.kind!=="loaded")return null;
 const batch=record(result.data);
 if(!batch||typeof batch.pending!=="number"||!Array.isArray(batch.items))return null;
 if(batch.pending===0)return 0;
 const done=await Promise.all(batch.items.slice(0,3).map(async (value:unknown)=>{
  const item=record(value);
  if(!item||typeof item.id!=="string"||!uuidPattern.test(item.id)||typeof item.path!=="string"||!mediaPathPattern.test(item.path))return null;
  const path=item.path,delivery=parseMediaDelivery(item,path);
  if(!delivery)return null;
  try{
   if(delivery.provider==="cloudinary"){
    const config=getCloudinaryConfig();
    return config&&await deleteCloudinaryImage(config,path,delivery)?item.id:null;
   }
   const response=await fetch(new URL("/storage/v1/object/catalog-media",connection.origin),{method:"DELETE",headers:{...connection.headers,"Content-Type":"application/json"},body:JSON.stringify({prefixes:[path]}),redirect:"manual",signal:AbortSignal.timeout(12000)});
   await response.body?.cancel();
   return response.ok?item.id:null;
  }catch{return null;}
 }));
 const ids=done.filter((id):id is string=>id!==null);
 if(!ids.length)return batch.pending;
 const ack=await ownerRpc(token,"owner_product_cleanup",{p_done:ids});
 const next=ack.kind==="loaded"?record(ack.data):null;
 return typeof next?.pending==="number"?next.pending:null;
}
