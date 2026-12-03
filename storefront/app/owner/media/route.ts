import { randomUUID } from "node:crypto";
import { getCloudinaryConfig, mediaUploadProvider, uploadCloudinaryImage, deleteCloudinaryImage, parseMediaDelivery, parseCloudinaryImport, deliverCloudinaryImage } from "@/lib/cloudinary-media";
import { NextRequest, NextResponse } from "next/server";
import { isSameOriginPost } from "@/lib/request-origin";
import { sessionCookie } from "../owner-session";
import { checkOwner, ownerConnection, ownerRpc, ownerPrivateHeaders as headers, uuidPattern, mediaPathPattern } from "../workspace-server";

const limit = 3_500_000;
const extensions: Record<string,string> = {"image/webp":"webp","image/png":"png","image/jpeg":"jpg"};


async function readMultipart(request: Request) {
  const contentType = request.headers.get("content-type");
  if (!request.body || !contentType?.startsWith("multipart/form-data;")) return null;
  if (Number(request.headers.get("content-length")) > limit + 16000) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit + 16000) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const buffer = new Uint8Array(size);
    let offset=0;
    for (const chunk of chunks) {buffer.set(chunk,offset);offset+=chunk.byteLength;}
    return await new Response(buffer,{headers:{"Content-Type":contentType}}).formData();
  } catch { return null; }
  finally { reader.releaseLock(); }
}
function signatureMatches(bytes: Uint8Array,type: string) {
  if(type==="image/png")return [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
  if(type==="image/jpeg")return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(type==="image/webp")return String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP";
  return false;
}
export async function POST(request: NextRequest) {
  const redirect=(result:string)=>request.headers.get("accept")==="application/json"?NextResponse.json({result},{headers,status:result==="saved"?200:result==="media_unlinked"||result==="media_pending"?202:422}):new NextResponse(null,{status:303,headers:{...headers,Location:"/owner?section=products&result="+result}});
  if (!isSameOriginPost(request)) return new Response(null,{status:403,headers});
  const token = request.cookies.get(sessionCookie)?.value;
  const access = await checkOwner(token);
  if (access.kind !== "loaded") return new Response(null,{status:access.kind==="denied"?403:503,headers});
  const connection = ownerConnection(token);
  if (!connection) return redirect("unavailable");
  const form = await readMultipart(request);
  if (!form) return redirect("invalid");
  const action = form.get("action");
  if (action === "remove") {
    const id = form.get("id");
    if (typeof id!=="string" || !uuidPattern.test(id)) return redirect("invalid");
    const removed = await ownerRpc(token,"owner_media_detach",{p_media:id});
    if (removed.kind!=="loaded") return redirect(removed.kind);
    if (!removed.data || typeof removed.data !== "object" || Array.isArray(removed.data)) return redirect("unavailable");
    const record=removed.data as Record<string,unknown>;
    if(typeof record.path!=="string"||!mediaPathPattern.test(record.path))return redirect("unavailable");
    const delivery=parseMediaDelivery(record,record.path);
    if(!delivery)return redirect("media_unlinked");
    if(delivery.provider==="cloudinary"){
      const config=getCloudinaryConfig();
      if(!config)return redirect("media_unlinked");
      try{return redirect(await deleteCloudinaryImage(config,record.path,delivery)?"saved":"media_unlinked");}
      catch{return redirect("media_unlinked");}
    }
    try {
      const response = await fetch(new URL("/storage/v1/object/catalog-media",connection.origin),{
        method:"DELETE",headers:{...connection.headers,"Content-Type":"application/json"},
        body:JSON.stringify({prefixes:[record.path]}),redirect:"manual",signal:AbortSignal.timeout(12000),
      });
      await response.body?.cancel();
      return redirect(response.ok?"saved":"media_unlinked");
    } catch {return redirect("media_unlinked");}
  }
  const product = form.get("product");
  const alt = form.get("alt");
  if(action==="import"){
    const assetId=form.get("asset_id"),publicId=form.get("public_id"),version=form.get("version"),url=form.get("signed_url");
    if(typeof product!=="string"||!uuidPattern.test(product)||typeof alt!=="string"||!alt.trim()||alt.trim().length>250||typeof assetId!=="string"||typeof publicId!=="string"||typeof version!=="string"||typeof url!=="string")return redirect("invalid");
    const imported=parseCloudinaryImport(product,assetId,publicId,version,url);
    if(!imported)return redirect("invalid");
    const check=await deliverCloudinaryImage(imported.media);
    if(!check.ok){await check.body?.cancel();return redirect("upload_failed");}
    await check.body?.cancel();
    const attached=await ownerRpc(token,"owner_cloudinary_attach",{p_product:product,p_path:imported.path,p_alt:alt.trim(),p_asset_id:imported.media.asset_id,p_public_id:imported.media.public_id,p_version:imported.media.version,p_signed_url:imported.media.signed_url});
    return redirect(attached.kind==="loaded"?"saved":attached.kind);
  }
  const file = form.get("file");
  if(action!=="upload" || typeof product!=="string" || !uuidPattern.test(product) ||
    typeof alt!=="string" || !alt.trim() || alt.trim().length>250 || !(file instanceof File) ||
    !Object.hasOwn(extensions,file.type) || file.size<16 || file.size>limit) return redirect("invalid");
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(!signatureMatches(bytes,file.type))return redirect("invalid");
  if(mediaUploadProvider()==="cloudinary"){
    const config=getCloudinaryConfig();
    if(!config)return redirect("media_config");
    const path=product.toLowerCase()+"/"+randomUUID()+".webp";
    try{
      const image=await uploadCloudinaryImage(config,path,file);
      const attached=await ownerRpc(token,"owner_cloudinary_attach",{p_product:product,p_path:path,p_alt:alt.trim(),p_asset_id:image.asset_id,p_public_id:image.public_id,p_version:image.version});
      // Keep the object for reconciliation if attachment status is ambiguous.
      return redirect(attached.kind==="loaded"?"saved":"media_pending");
    }catch{return redirect("upload_failed");}
  }
  const path=product.toLowerCase()+"/"+randomUUID()+"."+extensions[file.type];
  try {
    const response=await fetch(new URL("/storage/v1/object/catalog-media/"+path,connection.origin),{
      method:"POST",headers:{...connection.headers,"Content-Type":file.type,"x-upsert":"false"},
      body:bytes,cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(25000),
    });
    await response.body?.cancel();
    if(!response.ok)return redirect("upload_failed");
    const attached=await ownerRpc(token,"owner_media_attach",{p_product:product,p_path:path,p_alt:alt.trim()});
    // Never delete an uploaded object after an ambiguous RPC timeout: the link may have committed.
    return redirect(attached.kind==="loaded"?"saved":"media_pending");
  } catch {return redirect("upload_failed");}
}
