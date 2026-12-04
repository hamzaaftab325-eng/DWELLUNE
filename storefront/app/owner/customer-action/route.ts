import {NextRequest,NextResponse} from "next/server";
import {isSameOriginPost} from "@/lib/request-origin";
import {sessionCookie} from "../owner-session";
import {ownerRpc,ownerPrivateHeaders as headers} from "../workspace-server";
function redirect(result:string){return new NextResponse(null,{status:303,headers:{...headers,Location:"/owner?section=customers&result="+result}});}
export async function POST(request:NextRequest){
 if(!isSameOriginPost(request))return new Response(null,{status:403,headers});
 const token=request.cookies.get(sessionCookie)?.value;
 if(!token)return new Response(null,{status:403,headers});
 if(request.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded"||!request.body)return redirect("contact_conflict");
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let bytes=0,body="";
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>32000){await reader.cancel();return redirect("contact_conflict");}body+=decoder.decode(value,{stream:true});}
 const form=new URLSearchParams(body+decoder.decode());
 const val=(name:string)=>{const entries=form.getAll(name);if(entries.length!==1)throw Error("Invalid field");return entries[0];};
 const phone=val("phone"),revision=val("revision"),email=val("email").trim(),note=val("note").trim();
 if(!/^\+92[1-9]\d{9}$/.test(phone)||!/^\d{1,15}$/.test(revision)||!Number.isSafeInteger(Number(revision))||email.length>254||email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||note.length>2000)return redirect("contact_conflict");
 const outcome=await ownerRpc(token,"owner_customer_contact_save",{p_phone:phone,p_revision:Number(revision),p_email:email,p_note:note});
 return redirect(outcome.kind==="loaded"?"saved":outcome.kind==="invalid"?"contact_conflict":outcome.kind);
 }catch{return redirect("contact_conflict");}finally{reader.releaseLock();}
}
