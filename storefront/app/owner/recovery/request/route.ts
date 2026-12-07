import {NextRequest,NextResponse} from "next/server";
import {randomBytes,createHash} from "node:crypto";
import {isSameOriginPost} from "@/lib/request-origin";
import {ownerPrivateHeaders as headers} from "../../workspace-server";
import {supabaseOwnerRequest} from "../../owner-session";
import {recoveryOrigin} from "../../recovery-server";
function redirect(status:string){return new NextResponse(null,{status:303,headers:{...headers,Location:"/owner/recovery?result="+status}});}
export async function POST(request:NextRequest){
 if(!isSameOriginPost(request))return new Response(null,{status:403,headers});
 if(!request.body||request.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded")return redirect("unavailable");
 const reader=request.body.getReader();let body="",size=0;const decoder=new TextDecoder("utf-8",{fatal:true});
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){await reader.cancel();return redirect("unavailable");}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}catch{return redirect("unavailable");}finally{reader.releaseLock();}
 const params=new URLSearchParams(body),email=params.get("email")?.trim(),origin=recoveryOrigin();
 if(!origin||!email||email.length>254||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email)||[...params.keys()].length!==1)return redirect("unavailable");
 const verifier=randomBytes(48).toString("base64url"),challenge=createHash("sha256").update(verifier).digest("base64url");
 try{
  const r=await supabaseOwnerRequest("/auth/v1/recover?redirect_to="+encodeURIComponent(origin+"/owner/recovery/callback"),{email,code_challenge:challenge,code_challenge_method:"s256"});
  if(!r){return redirect("unavailable");}
  await r.body?.cancel();
  // Deliberately do not expose whether an account exists.
  if(r.status>=500)return redirect("unavailable");
  const result=redirect("requested");
  result.cookies.set("dwellune-recovery-verifier",verifier,{httpOnly:true,secure:new URL(origin).protocol==="https:",sameSite:"lax",path:"/owner/recovery",maxAge:900});
  return result;
 }catch{return redirect("unavailable");}
}
