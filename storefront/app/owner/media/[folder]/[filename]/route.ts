import { NextRequest } from "next/server";
import { parseMediaDelivery, deliverCloudinaryImage } from "@/lib/cloudinary-media";
import { sessionCookie } from "../../../owner-session";
import { checkOwner, ownerConnection, ownerRpc, ownerPrivateHeaders as headers, mediaPathPattern } from "../../../workspace-server";

export async function GET(request: NextRequest,{params}:{params:Promise<{folder:string;filename:string}>}) {
  const {folder,filename}=await params;
  const path=folder+"/"+filename;
  if(!mediaPathPattern.test(path))return new Response(null,{status:404,headers});
  const token=request.cookies.get(sessionCookie)?.value;
  const auth=await checkOwner(token);
  const connection=ownerConnection(token);
  if(auth.kind!=="loaded"||!connection)return new Response(null,{status:auth.kind==="denied"?403:503,headers});
  const reference=await ownerRpc(token,"get_catalog_media_delivery",{p_path:path});
  if(reference.kind!=="loaded")return new Response(null,{status:reference.kind==="denied"?403:503,headers});
  const delivery=parseMediaDelivery(reference.data,path);
  if(!delivery)return new Response(null,{status:404,headers});
  if(delivery.provider==="cloudinary"){
    const response=await deliverCloudinaryImage(delivery);
    response.headers.set("X-Robots-Tag","noindex, nofollow");
    return response;
  }
  try {
    const response=await fetch(new URL("/storage/v1/object/authenticated/catalog-media/"+path,connection.origin),{
      headers:connection.headers,cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(12000),
    });
    const type=response.headers.get("content-type")?.split(";")[0]??"";
    if(!response.ok||!["image/jpeg","image/png","image/webp"].includes(type)){await response.body?.cancel();return new Response(null,{status:404,headers});}
    return new Response(response.body,{headers:{...headers,"Content-Type":type,"X-Content-Type-Options":"nosniff"}});
  } catch {return new Response(null,{status:503,headers});}
}
