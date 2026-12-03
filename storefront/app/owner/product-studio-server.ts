import "server-only";
import {ownerRpc,ownerConnection,mediaPathPattern,uuidPattern} from "./workspace-server";
import {parseMediaDelivery,deliverCloudinaryImage} from "@/lib/cloudinary-media";
import {rows,asText as str,type Workspace,type WorkspaceQuery,type Row} from "./workspace-contract";

export async function getProductStudio(token:string|undefined,params:WorkspaceQuery,id?:string) {
 if(id&&!uuidPattern.test(id))return {kind:"invalid"} as const;
 const r=await ownerRpc(token,"owner_product_studio",{p_query:params.query,p_filter:params.filter,p_sort:params.sort,p_offset:id?0:params.offset,p_id:id??null});
 if(r.kind!=="loaded")return r;
 if(!r.data||typeof r.data!=="object"||Array.isArray(r.data))return {kind:"unavailable"} as const;
 return {kind:"loaded",data:r.data as Workspace} as const;
}
export function publicationIssues(product:Row) {
 const variants=rows(product.variants).filter(v=>v.is_active===true);
 const issues:string[]=[];
 if(!str(product.name).trim()||!str(product.description).trim())issues.push("Complete the product title and description.");
 if(!str(product.seo_title).trim()||!str(product.seo_description).trim())issues.push("Complete the search engine title and description.");
 if(product.category_active!==true)issues.push("Select an active category.");
 if(rows(product.media).length>100)issues.push("Reduce the gallery to at most 100 images.");
 if(!rows(product.media).length)issues.push("Upload at least one verified product image.");
 if(rows(product.media).some(m=>m.storage_exists===false))issues.push("An attached image file is missing. Upload a replacement and remove the broken record.");
 if(!variants.length)issues.push("Add an active variant with a verified selling price.");
 else if(variants.some(v=>v.configured!==true))issues.push("Configure confirmed inventory for every active variant, including zero stock if applicable.");
 return issues;
}
async function checkImage(token:string|undefined,media:Row) {
 const path=str(media.path);
 if(!mediaPathPattern.test(path))return false;
 const reference=await ownerRpc(token,"get_catalog_media_delivery",{p_path:path});
 if(reference.kind!=="loaded")return false;
 const delivery=parseMediaDelivery(reference.data,path);
 if(!delivery)return false;
 try {
  const connection=ownerConnection(token);
  if(!connection)return false;
  const response=delivery.provider==="cloudinary"?await deliverCloudinaryImage(delivery):await fetch(new URL("/storage/v1/object/authenticated/catalog-media/"+path,connection.origin),{headers:connection.headers,cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(12000)});
  const valid=response.ok&&["image/jpeg","image/png","image/webp"].includes(response.headers.get("content-type")?.split(";")[0]??"");
  await response.body?.cancel();
  return valid;
 }catch{return false;}
}
export async function verifyPublication(token:string|undefined,product:Row){
 const issues=publicationIssues(product);
 if(issues.length)return issues;
 const media=rows(product.media);
 // Bounded batches prevent concurrent full-size image downloads exhausting memory.
 for(let offset=0;offset<media.length;offset+=3){
  const chunk=media.slice(offset,offset+3);
  const checks=await Promise.all(chunk.map(image=>checkImage(token,image)));
  checks.forEach((ok,i)=>{if(!ok)issues.push("Image "+(offset+i+1)+" cannot be delivered. Replace or remove it.");});
 }
 return issues;
}
