import "server-only";
import {gmailTransport,smtpConfig} from "./notification-provider";
import {getCloudinaryConfig} from "./cloudinary-media";
type Health={name:string;state:"reachable"|"not_configured"|"unavailable";checkedAt:string;detail:string};
async function probe(name:string,url:string|undefined,headers:HeadersInit,detail:string):Promise<Health>{
  const checkedAt=new Date().toISOString();
  if(!url)return {name,state:"not_configured",checkedAt,detail:"Server configuration is missing."};
  try{
    const r=await fetch(url,{headers,cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(5000)});
    await r.body?.cancel();
    return {name,state:r.ok?"reachable":"unavailable",checkedAt,detail:r.ok?detail:"Provider did not confirm access."};
  }catch{return {name,state:"unavailable",checkedAt,detail:"Provider request failed or timed out."};}
}
async function gmailHealth():Promise<Health>{
  const name="Gmail SMTP",checkedAt=new Date().toISOString(),config=smtpConfig();
  if(!config)return {name,state:"not_configured",checkedAt,detail:"QA-only sender or inbox configuration missing; production sending remains disabled."};
  const transport=gmailTransport(config);
  try{await transport.verify();return {name,state:"reachable",checkedAt,detail:"STARTTLS and SMTP authentication succeeded; inbox delivery is a separate check."};}
  catch{return {name,state:"unavailable",checkedAt,detail:"SMTP connection or authentication was not confirmed."};}
  finally{transport.close();}
}
export async function integrationHealth(){
  const cloud=getCloudinaryConfig();
  return Promise.all([
    probe("Cloudinary",cloud?"https://api.cloudinary.com/v1_1/"+encodeURIComponent(cloud.cloud)+"/ping":undefined,cloud?{Authorization:"Basic "+Buffer.from(cloud.key+":"+cloud.secret).toString("base64")}:{},"Admin API ping accepted; asset operations are not implied."),
    gmailHealth()
  ]);
}
