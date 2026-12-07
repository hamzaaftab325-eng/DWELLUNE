import "server-only";
import {ownerAuthState,parseSession,signInOwner,signOutOwner,supabaseOwnerRequest} from "./owner-session";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function object(value:unknown):Record<string,unknown>|null{return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;}
export type Factor={id:string;name:string;verified:boolean;type:string};
export async function accountUser(token:string){
  const state=await ownerAuthState(token);
  if(state.kind!=="loaded")return null;
  try{
    const r=await supabaseOwnerRequest("/auth/v1/user",undefined,token,"GET");
    if(!r?.ok){await r?.body?.cancel();return null;}
    const user=object(await r.json());
    if(!user||user.id!==state.userId||typeof user.email!=="string")return null;
    const factors:Factor[]=[];
    for(const item of Array.isArray(user.factors)?user.factors:[]){
      const f=object(item);if(f&&typeof f.id==="string"&&uuid.test(f.id)&&typeof f.factor_type==="string")
        factors.push({id:f.id,name:typeof f.friendly_name==="string"?f.friendly_name:"Authenticator",verified:f.status==="verified",type:f.factor_type});
    }
    const metadata=object(user.user_metadata);
    return {id:state.userId,email:user.email,name:typeof metadata?.display_name==="string"?metadata.display_name:"",needsMfa:state.needsMfa,factors};
  }catch{return null;}
}
export async function confirmPassword(email:string,userId:string,password:string){
  if(!password||password.length>256)return false;
  const fresh=await signInOwner(email,password);
  if(fresh.kind!=="signed-in")return false;
  const state=await ownerAuthState(fresh.token);
  await signOutOwner(fresh.token);
  return state.kind==="loaded"&&state.userId===userId;
}
export async function verifyFactor(token:string,factorId:string,code:string){
  if(!uuid.test(factorId)||!/^\d{6}$/.test(code))return null;
  try{
    const challenge=await supabaseOwnerRequest("/auth/v1/factors/"+factorId+"/challenge",{},token);
    if(!challenge?.ok){await challenge?.body?.cancel();return null;}
    const data=object(await challenge.json());
    if(typeof data?.id!=="string"||!uuid.test(data.id))return null;
    const verified=await supabaseOwnerRequest("/auth/v1/factors/"+factorId+"/verify",{challenge_id:data.id,code},token);
    if(!verified?.ok){await verified?.body?.cancel();return null;}
    const session=parseSession(await verified.json());
    if(!session)return null;
    const state=await ownerAuthState(session.token);
    return state.kind==="loaded"&&!state.needsMfa?session:null;
  }catch{return null;}
}
