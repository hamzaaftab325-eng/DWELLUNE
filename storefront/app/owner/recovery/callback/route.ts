import {NextRequest,NextResponse} from "next/server";
import {ownerPrivateHeaders as headers} from "../../workspace-server";
import {supabaseOwnerRequest,parseSession,ownerAuthState,signOutOwner} from "../../owner-session";
import {setOwnerCookies} from "../../session-cookies";
import {recoveryOrigin,makeRecoveryProof} from "../../recovery-server";
export async function GET(request:NextRequest){
 const fail=()=>{const r=new NextResponse(null,{status:303,headers:{...headers,Location:"/owner/recovery?result=unavailable"}});r.cookies.set("dwellune-recovery-verifier","",{path:"/owner/recovery",maxAge:0});return r;};
 const verifier=request.cookies.get("dwellune-recovery-verifier")?.value,code=request.nextUrl.searchParams.get("code"),origin=recoveryOrigin();
 if(!origin||!verifier||!/^[A-Za-z0-9_-]{64}$/.test(verifier)||!code||code.length>256)return fail();
 try{
   const r=await supabaseOwnerRequest("/auth/v1/token?grant_type=pkce",{auth_code:code,code_verifier:verifier});
   if(!r?.ok){await r?.body?.cancel();return fail();}
   const session=parseSession(await r.json());if(!session)return fail();
   const state=await ownerAuthState(session.token);
   if(state.kind!=="loaded"){await signOutOwner(session.token);return fail();}
   const proof=makeRecoveryProof(session.token,state.userId);if(!proof){await signOutOwner(session.token);return fail();}
   const result=new NextResponse(null,{status:303,headers:{...headers,Location:"/owner/account"}});
   setOwnerCookies(result,request,session);
   result.cookies.set("dwellune-recovery-verifier","",{path:"/owner/recovery",maxAge:0});
   result.cookies.set("dwellune-recovery-proof",proof,{httpOnly:true,secure:new URL(origin).protocol==="https:",sameSite:"lax",path:"/owner",maxAge:900});
   return result;
 }catch{return fail();}
}
