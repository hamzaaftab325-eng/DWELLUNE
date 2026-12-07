import { NextRequest, NextResponse } from "next/server";
import { isSameOriginPost } from "@/lib/request-origin";
import { sessionCookie } from "../owner-session";
import { ownerRpc, ownerPrivateHeaders as headers } from "../workspace-server";
import { testNotification } from "../email-test-server";
import { settingsPayload } from "../settings-contract";

export async function POST(request: NextRequest) {
  if (!isSameOriginPost(request)) return new Response(null,{status:403,headers});
  if (!request.body || request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded")
    return new Response(null,{status:400,headers});
  const reader=request.body.getReader(), decoder=new TextDecoder("utf-8",{fatal:true});
  let size=0, body="";
  try {
    while(true) {
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>128000){await reader.cancel();return new Response(null,{status:413,headers});}
      body+=decoder.decode(value,{stream:true});
    }
    body+=decoder.decode();
  }catch{return new Response(null,{status:400,headers});}
  finally{reader.releaseLock();}
  const payload=settingsPayload(new URLSearchParams(body));
  const token=request.cookies.get(sessionCookie)?.value;
  if(payload?.p_group==="test_email"){
    const status=await testNotification(token,payload.p_revision,payload.p_values.event);
    return new NextResponse(null,{status:303,headers:{...headers,Location:"/owner?section=settings&result="+status}});
  }
  const result=payload ? await ownerRpc(token,"owner_settings_write",payload) : {kind:"invalid" as const};
  const status=result.kind==="loaded" ? result.data==="saved"?"saved":result.data==="conflict"?"settings_conflict":"unavailable" : result.kind;
  return new NextResponse(null,{status:303,headers:{...headers,Location:"/owner?section=settings&result="+status}});
}
