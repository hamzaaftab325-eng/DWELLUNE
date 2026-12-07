"use client";
import {useState,useId,type ComponentProps,type FormEvent,type ReactNode} from "react";
import {Panel} from "@/components/dashboard/primitives";
import {Input} from "@/components/ui/ui";
import type {Factor} from "../account-server";
function AccountInput(props:Omit<ComponentProps<typeof Input>,"id">){const id=useId();return <Input {...props} id={id}/>;}
type Result={ok:boolean;message:string;factor?:string;secret?:string;destination?:string};
export function AccountForms({email,name,factors,needsMfa,recovering}:{email:string;name:string;factors:Factor[];needsMfa:boolean;recovering:boolean}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<Result|null>(null),[setup,setSetup]=useState<{id:string;secret:string}|null>(null);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;const form=event.currentTarget;
  setBusy(true);setNotice(null);
  try{
   const body=new URLSearchParams();for(const [key,value] of new FormData(form))if(typeof value==="string")body.set(key,value);
   const response=await fetch("/owner/account-action",{method:"POST",body,credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(25000)});
   const result=await response.json() as Result;setNotice(result);
   if(result.ok){form.reset();if(result.secret&&result.factor)setSetup({id:result.factor,secret:result.secret});
    else if(result.destination)window.location.assign(result.destination);
    else if(body.get("action")==="verify"){setSetup(null);window.location.assign(recovering?"/owner/account":"/owner?section=settings");}
    else if(["password","recovery_password"].includes(body.get("action")||""))window.location.assign("/owner");
   }
  }catch{setNotice({ok:false,message:"Operation could not be confirmed. Refresh before retrying."});}finally{setBusy(false);}
 }
 const form=(action:string,label:string,children:ReactNode)=><form onSubmit={submit} className="ow-form"><input type="hidden" name="action" value={action}/>{children}<button className="ow-primary" type="submit" disabled={busy}>{busy?"Working…":label}</button></form>;
 const password=<AccountInput label="Current password" name="current_password" type="password" required maxLength={256} autoComplete="current-password"/>;
 const code=<AccountInput label="Six-digit authenticator code" name="code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6}/>;
 const newPassword=<><AccountInput name="password" type="password" label="New password" autoComplete="new-password" minLength={12} maxLength={256} required/><AccountInput name="confirm" type="password" label="Confirm new password" autoComplete="new-password" minLength={12} maxLength={256} required/><AccountInput name="nonce" label="Email verification code (if required)" autoComplete="one-time-code" maxLength={32}/></>;
 return <div className="st-panels">
 {notice&&<p className="ow-notice" role={notice.ok?"status":"alert"} data-success={notice.ok}>{notice.message}</p>}
 {needsMfa?<Panel title="Verify your authenticator" description="Your owner workspace requires the second factor. Use another verified device if your primary device is unavailable.">
 {factors.filter(f=>f.verified&&f.type==="totp").map(f=><div key={f.id}>{form("verify","Verify "+f.name,<><input type="hidden" name="factor" value={f.id}/>{code}</>)}</div>)}
 </Panel>:recovering?<Panel title="Reset recovered password" description="The email recovery link has been verified.">{form("recovery_password","Set new password",newPassword)}</Panel>:<>
 <Panel title="Owner profile" description="Account details are private and separate from the public store profile.">{form("profile","Save account details",<><AccountInput label="Display name" name="name" defaultValue={name} maxLength={100} required/><AccountInput label="Account email" type="email" name="email" defaultValue={email} maxLength={254} required/>{password}</>)}</Panel>
 <Panel title="Change password" description="Verify your current password. Supabase may require an additional email verification code.">{form("request_nonce","Request verification email",null)}{form("password","Update password",<>{password}{newPassword}</>)}</Panel>
 <Panel title="Authenticators" description="Enroll a primary and a backup authenticator. A verified factor is required for subsequent sign-ins.">
 {factors.filter(f=>f.type==="totp").map(f=><div key={f.id} className="ow-record"><p>{f.name} · {f.verified?"Verified":"Not verified"}</p>{!f.verified&&form("verify","Verify enrollment",<><input type="hidden" name="factor" value={f.id}/>{code}</>)}{form("remove","Remove authenticator",<><input type="hidden" name="factor" value={f.id}/>{password}</>)}</div>)}
 {form("enroll","Generate authenticator setup key",<><AccountInput name="factor_name" label="Authenticator name" maxLength={60} required/>{password}</>)}
 {setup&&<div className="st-note"><p>Enter this setup key in your authenticator app. It is shown only for this enrollment and is not stored by Dwellune.</p><p className="st-policy-copy"><code>{setup.secret}</code></p>{form("verify","Verify new authenticator",<><input type="hidden" name="factor" value={setup.id}/>{code}</>)}</div>}
 <p>For recovery, retain a second verified authenticator on a separate device. Lost access to every factor requires an identity-verified recovery process through your Supabase administrator; Dwellune does not bypass MFA.</p></Panel></>}
 </div>;
}
