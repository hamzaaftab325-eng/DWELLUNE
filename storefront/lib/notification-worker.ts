import "server-only";
import {getSupabaseOrigin} from "./supabase-origin";
import {sendNotification,smtpConfig,type MailInput} from "./notification-provider";
import {validOrderSummary} from "./notification-template";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
async function rpc(name:"notification_claim"|"notification_finish",payload:object):Promise<{ok:boolean;data:unknown}>{
  const origin=getSupabaseOrigin(),key=process.env.SUPABASE_SECRET_KEY?.trim();
  if(!origin||!key||!/^sb_secret_[a-zA-Z0-9_-]+$/.test(key))return {ok:false,data:null};
  try{
    const r=await fetch(new URL("/rest/v1/rpc/"+name,origin),{method:"POST",headers:{apikey:key,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(payload),cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(8000)});
    if(!r.ok){await r.body?.cancel();return {ok:false,data:null};}
    return {ok:true,data:await r.json()};
  }catch{return {ok:false,data:null};}
}
export async function processNotifications(){
  if(process.env.DWELLUNE_EMAIL_ENABLED!=="true")return {status:"disabled",processed:0};
  const config=smtpConfig();
  if(!config)return {status:"not_configured",processed:0};
  let processed=0;
  // Each event has one durable lease; uncertain SMTP acceptance is never automatically resent.
  for(let i=0;i<3;i++){
    const claim=await rpc("notification_claim",{});
    if(!claim.ok)return {status:"unavailable",processed};
    if(claim.data===null)return {status:"complete",processed};
    if(!claim.data||typeof claim.data!=="object")return {status:"unavailable",processed};
    const row=claim.data as MailInput&{lease_id:string};
    if(typeof row.id!=="string"||!uuid.test(row.id)||typeof row.lease_id!=="string"||!uuid.test(row.lease_id))return {status:"unavailable",processed};
    const result=validOrderSummary(row.order_summary,row.total_minor)?await sendNotification(row,config):{accepted:null,retry:false};
    const ack=await rpc("notification_finish",{p_id:row.id,p_lease_id:row.lease_id,p_provider_id:result.accepted,p_retry:result.retry});
    if(!ack.ok||ack.data!==true)return {status:"unavailable",processed};
    processed++;
  }
  return {status:"complete",processed};
}
