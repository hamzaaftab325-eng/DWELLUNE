import "server-only";
import {createHmac,timingSafeEqual} from "node:crypto";
function secret(){const value=process.env.DWELLUNE_RECOVERY_SECRET?.trim();return value&&value.length>=32?value:null;}
export function recoveryOrigin(){
  if(!secret())return null;
  try{const u=new URL(process.env.DWELLUNE_AUTH_REDIRECT_ORIGIN||"");const local=["localhost","127.0.0.1"].includes(u.hostname);return (u.protocol==="https:"||local&&u.protocol==="http:")&&!u.username&&!u.password&&u.pathname==="/"&&!u.search&&!u.hash?u.origin:null;}catch{return null;}
}
function sessionId(token:string){
  try{const data=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString());return typeof data.session_id==="string"&&/^[a-f0-9-]{36}$/i.test(data.session_id)?data.session_id:null;}catch{return null;}
}
export function makeRecoveryProof(token:string,userId:string){
  const key=secret(),session=sessionId(token);
  if(!key||!session)return null;
  const body=Buffer.from(JSON.stringify({userId,session,exp:Math.floor(Date.now()/1000)+900})).toString("base64url");
  return body+"."+createHmac("sha256",key).update(body).digest("base64url");
}
export function validRecoveryProof(proof:string|undefined,token:string,userId:string){
  const key=secret(),session=sessionId(token);
  if(!key||!session||!proof||proof.length>1024)return false;
  try{
    const [body,signature,...rest]=proof.split(".");
    if(rest.length||!body||!signature)return false;
    const expected=createHmac("sha256",key).update(body).digest(),received=Buffer.from(signature,"base64url");
    if(received.length!==expected.length||!timingSafeEqual(received,expected))return false;
    const data=JSON.parse(Buffer.from(body,"base64url").toString());
    return data.userId===userId&&data.session===session&&Number.isSafeInteger(data.exp)&&data.exp>=Math.floor(Date.now()/1000);
  }catch{return false;}
}
