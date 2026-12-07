import "server-only";
import {createHash} from "node:crypto";
import {ownerRpc} from "./workspace-server";
import {asText,type Row} from "./workspace-contract";
import {isNotificationEvent,sampleNotificationSummary} from "@/lib/notification-template";
import {sendNotification,smtpConfig} from "@/lib/notification-provider";
export async function testNotification(token:string|undefined,revision:number,event:unknown){
  if(!isNotificationEvent(event))return "invalid";
  const result=await ownerRpc(token,"owner_settings_read",{});
  if(result.kind!=="loaded")return result.kind;
  if(!result.data||typeof result.data!=="object")return "unavailable";
  const data=result.data as Row;
  if(data.revision!==revision)return "settings_conflict";
  if(process.env.DWELLUNE_EMAIL_TEST_ENABLED!=="true")return "email_test_config";
  const config=smtpConfig();
  if(!config)return "email_test_config";
  const recipient=config.recipient;
  const settings=data.notification_settings as Row|undefined;
  if(!settings||asText(settings.sender_email).toLowerCase()!==config.user.toLowerCase())return "email_test_config";
  // At most one identical test per event, saved revision and UTC day.
  const id=createHash("sha256").update([event,revision,recipient,new Date().toISOString().slice(0,10)].join("|")).digest("hex");
  const reservation=await ownerRpc(token,"owner_email_test_reserve",{p_key:id,p_revision:revision});
  if(reservation.kind!=="loaded")return reservation.kind;
  if(reservation.data!==true)return "email_test_already";
  const sent=await sendNotification({id:"test/"+id,event,recipient,sender_name:asText(settings.sender_name),sender_email:asText(settings.sender_email),reply_to:asText(settings.reply_to),footer:("QA TEST — synthetic order. No payment or delivery required. "+asText(settings.email_footer)).slice(0,500),order_reference:"TEST-ONLY",total_minor:125000,order_summary:sampleNotificationSummary},config);
  return sent.accepted?"email_test_accepted":"email_test_failed";
}
