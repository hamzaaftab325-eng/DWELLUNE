import "server-only";
import {createHash} from "node:crypto";
import nodemailer from "nodemailer";
import type {SendMailOptions} from "nodemailer";
import {notificationTemplate,isNotificationEvent,validOrderSummary,type OrderSummary} from "./notification-template";
export type MailInput={id:string;event:string;recipient:string;sender_name:string;sender_email:string;reply_to:string;footer:string;order_reference:string;total_minor:number;order_summary?:OrderSummary};
const emailPattern=/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;
export function validMail(mail:MailInput){
  if(!mail||["id","event","recipient","sender_name","sender_email","reply_to","footer","order_reference"].some(key=>typeof mail[key as keyof MailInput]!=="string"))return false;
  return /^[a-zA-Z0-9_/-]{1,240}$/.test(mail.id)&&isNotificationEvent(mail.event)&&emailPattern.test(mail.recipient)&&mail.recipient.length<=254&&
    emailPattern.test(mail.sender_email)&&mail.sender_email.length<=254&&(!mail.reply_to||emailPattern.test(mail.reply_to)&&mail.reply_to.length<=254)&&
    mail.sender_name.length>0&&mail.sender_name.length<=100&&!([...mail.sender_name].some(char=>char.charCodeAt(0)<32||char.charCodeAt(0)===127)||/[<>]/.test(mail.sender_name))&&
    mail.footer.length<=500&&mail.order_reference.length>0&&mail.order_reference.length<=100&&!/[\r\n]/.test(mail.order_reference)&&Number.isSafeInteger(mail.total_minor)&&mail.total_minor>=0&&(mail.order_summary===undefined||validOrderSummary(mail.order_summary,mail.total_minor));
}

export type SmtpConfig={user:string;password:string;recipient:string};
export function smtpConfig(env:NodeJS.ProcessEnv=process.env):SmtpConfig|null{
  const user=env.DWELLUNE_GMAIL_USER?.trim()||"",password=(env.DWELLUNE_GMAIL_APP_PASSWORD||"").replace(/\s/g,""),recipient=env.DWELLUNE_EMAIL_TEST_TO?.trim()||"";
  // QA only: never dispatch from the production Vercel deployment or production Supabase project.
  if(env.DWELLUNE_EMAIL_MODE!=="qa"||env.VERCEL_ENV==="production"||env.VERCEL_TARGET_ENV==="production")return null;
  try{const actual=new URL(env.SUPABASE_URL||""),qa=new URL(env.DWELLUNE_QA_SUPABASE_ORIGIN||"");
    if(actual.origin!==qa.origin||actual.hostname==="ozszcecoqftlvdkatane.supabase.co")return null;
  }catch{return null;}
  if(!emailPattern.test(user)||!/@gmail\.com$/i.test(user)||!emailPattern.test(recipient)||user.length>254||recipient.length>254||!(/^[a-zA-Z0-9]{16}$/).test(password))return null;
  return {user,password,recipient};
}
export function gmailTransport(config:SmtpConfig){
  return nodemailer.createTransport({host:"smtp.gmail.com",port:587,secure:false,requireTLS:true,
    auth:{user:config.user,pass:config.password},tls:{minVersion:"TLSv1.2",rejectUnauthorized:true},
    connectionTimeout:8000,greetingTimeout:8000,socketTimeout:15000,logger:false,debug:false,
    disableFileAccess:true,disableUrlAccess:true});
}
type Transport={sendMail:(options:SendMailOptions)=>Promise<{accepted?:unknown[];rejected?:unknown[]}>};
export function notificationMessageId(id:string){return createHash("sha256").update("dwellune/"+id).digest("hex");}
export async function sendNotification(mail:MailInput,config:SmtpConfig,transport?:Transport):Promise<{accepted:string|null;retry:boolean}>{
  if(!validMail(mail)||!isNotificationEvent(mail.event)||!config||mail.recipient.toLowerCase()!==config.recipient.toLowerCase()||mail.sender_email.toLowerCase()!==config.user.toLowerCase())return {accepted:null,retry:false};
  const template=notificationTemplate(mail.event,mail.order_reference,mail.total_minor,mail.footer,mail.sender_name,mail.order_summary,mail.reply_to);
  const id=notificationMessageId(mail.id);
  const smtp=transport??gmailTransport(config);
  try{
    const result=await smtp.sendMail({from:{name:mail.sender_name,address:config.user},to:config.recipient,
      ...(mail.reply_to?{replyTo:mail.reply_to}:{}),messageId:"<"+id+"@dwellune.notifications>",...template,
      disableFileAccess:true,disableUrlAccess:true});
    return Array.isArray(result.accepted)&&result.accepted.some(x=>String(x).toLowerCase()===config.recipient.toLowerCase())?{accepted:id,retry:false}:{accepted:null,retry:false};
  }catch(error){
    const e=error&&typeof error==="object"?error as {responseCode?:number;command?:string;code?:string}:{};
    // SMTP does not support a provider idempotency key. Retry only definite rejection,
    // or a connection failure before DATA. Unknown acceptance must be reviewed manually.
    const rejected=typeof e.responseCode==="number"&&e.responseCode>=400&&e.responseCode<500;
    const beforeData=typeof e.command==="string"&&/^(CONN|EHLO|HELO|STARTTLS|AUTH(?:\s.*)?|MAIL FROM|RCPT TO)$/i.test(e.command);
    const safeConnectionFailure=beforeData&&["ECONNECTION","ETIMEDOUT","ESOCKET","EDNS"].includes(e.code||"");
    return {accepted:null,retry:rejected||safeConnectionFailure};
  }finally{if(!transport)(smtp as ReturnType<typeof gmailTransport>).close();}
}
