import {NextRequest,NextResponse} from "next/server";
import {isSameOriginPost} from "@/lib/request-origin";
import {ownerPrivateHeaders as headers} from "../workspace-server";
import {sessionCookie,supabaseOwnerRequest,ownerAuthState} from "../owner-session";
import {setOwnerCookies} from "../session-cookies";
import {accountUser,confirmPassword,verifyFactor} from "../account-server";
import {validRecoveryProof,makeRecoveryProof} from "../recovery-server";
const fail=(status:number,message:string)=>NextResponse.json({ok:false,message},{status,headers});
async function form(request:Request){
 if(!request.body||request.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded")return null;
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let bytes=0,body="";
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4096){await reader.cancel();return null;}body+=decoder.decode(value,{stream:true});}
 const params=new URLSearchParams(body+decoder.decode());return new Set(params.keys()).size===[...params.keys()].length?params:null;
 }catch{return null;}finally{reader.releaseLock();}
}
export async function POST(request:NextRequest){
 if(!isSameOriginPost(request))return fail(403,"Request origin denied.");
 const params=await form(request),token=request.cookies.get(sessionCookie)?.value;
 if(!params||!token)return fail(400,"Invalid request.");
 const user=await accountUser(token);
 if(!user)return fail(403,"Account access denied.");
 const action=params.get("action");
 const value=(key:string)=>params.get(key)||"";
 const success=(message:string)=>NextResponse.json({ok:true,message},{headers});
 if(action==="verify"){
   const factor=user.factors.find(f=>f.id===value("factor")&&f.type==="totp");
   if(!factor||user.needsMfa&&!factor.verified)return fail(403,"Factor unavailable.");
   const verified=await verifyFactor(token,factor.id,value("code"));
   if(!verified)return fail(400,"Verification failed. Try a current code.");
   const state=await ownerAuthState(verified.token);if(state.kind!=="loaded"||state.userId!==user.id||state.needsMfa)return fail(403,"Verification denied.");
   const result=success("Authenticator verified.");setOwnerCookies(result,request,verified);
   if(validRecoveryProof(request.cookies.get("dwellune-recovery-proof")?.value,token,user.id)){
     const proof=makeRecoveryProof(verified.token,user.id);
     if(proof)result.cookies.set("dwellune-recovery-proof",proof,{path:"/owner",httpOnly:true,sameSite:"lax",secure:request.nextUrl.protocol==="https:",maxAge:900});
   }
   return result;
 }
 if(user.needsMfa)return fail(403,"Complete MFA first.");
 if(action==="request_nonce"){
   try{const r=await supabaseOwnerRequest("/auth/v1/reauthenticate",undefined,token,"GET");if(!r?.ok){await r?.body?.cancel();return fail(503,"Verification email could not be requested.");}await r.body?.cancel();return success("Verification email requested. Check your inbox.");}catch{return fail(503,"Verification request unavailable.");}
 }
 const recovery=action==="recovery_password"&&validRecoveryProof(request.cookies.get("dwellune-recovery-proof")?.value,token,user.id);
 if(!recovery&&!await confirmPassword(user.email,user.id,value("current_password")))return fail(403,"Current password was not verified.");
 try{
   if(action==="enroll"){
     const name=value("factor_name").trim();
     if(!name||name.length>60)return fail(400,"Enter an authenticator name.");
     const r=await supabaseOwnerRequest("/auth/v1/factors",{factor_type:"totp",friendly_name:name,issuer:"Dwellune"},token);
     if(!r?.ok){await r?.body?.cancel();return fail(400,"Authenticator enrollment was rejected.");}
     const data=await r.json();
     if(typeof data?.id!=="string"||typeof data?.totp?.secret!=="string"||!/^[A-Z2-7]{16,128}$/i.test(data.totp.secret))return fail(503,"Enrollment response unavailable.");
     return NextResponse.json({ok:true,message:"Enter the setup key in your authenticator, then verify a code.",factor:data.id,secret:data.totp.secret},{headers});
   }
   if(action==="remove"){
     const factor=user.factors.find(f=>f.id===value("factor")&&f.type==="totp");
     if(!factor)return fail(400,"Factor not found.");
     if(factor.verified&&user.factors.filter(f=>f.verified&&f.type==="totp").length<2)return fail(400,"Enroll a second authenticator before removing the last verified one.");
     const r=await supabaseOwnerRequest("/auth/v1/factors/"+factor.id,undefined,token,"DELETE");
     if(!r?.ok){await r?.body?.cancel();return fail(400,"Removal was rejected.");}await r.body?.cancel();return success("Authenticator removed.");
   }
   if(action==="profile"){
     const name=value("name").trim(),email=value("email").trim();
     if(!name||name.length>100||email.length>254||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email))return fail(400,"Check the account details.");
     const r=await supabaseOwnerRequest("/auth/v1/user",{data:{display_name:name},...(email!==user.email?{email}:{})},token,"PUT");
     if(!r?.ok){await r?.body?.cancel();return fail(400,"Profile update rejected.");}await r.body?.cancel();return success(email!==user.email?"Profile updated; confirm the requested email change through Supabase Auth.":"Profile updated.");
   }
   if(action==="password"||action==="recovery_password"&&recovery){
     const password=value("password");
     if(password.length<12||password.length>256||password!==value("confirm"))return fail(400,"Use at least 12 characters and confirm the password.");
     const nonce=value("nonce");
     const r=await supabaseOwnerRequest("/auth/v1/user",{password,...(nonce?{nonce}:{})},token,"PUT");
     if(!r?.ok){await r?.body?.cancel();return fail(400,"Password change rejected. A verification code may be required.");}await r.body?.cancel();
     const logout=await supabaseOwnerRequest("/auth/v1/logout?scope=global",undefined,token);await logout?.body?.cancel();
     const result=success("Password updated. Sign in again.");setOwnerCookies(result,request);result.cookies.set("dwellune-recovery-proof","",{path:"/owner",maxAge:0});return result;
   }
   return fail(400,"Unknown action.");
 }catch{return fail(503,"Account operation unavailable.");}
}
