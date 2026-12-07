import Link from "next/link";
import {Container,Input,Button} from "@/components/ui/ui";
import "../owner.css";
export const dynamic="force-dynamic";
export const metadata={title:"Owner account recovery",robots:{index:false,follow:false}};
export default async function RecoveryPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const query=await searchParams;
 return <main id="main"><Container className="owner-orders-main"><h1 className="display-heading">Recover owner access</h1>
 <p>Request a Supabase password recovery email. Open the link in this same browser. If MFA is enabled, you must still verify a registered authenticator.</p>
 {query.result==="requested"&&<p role="status">If the address is eligible and the provider accepted the request, a recovery email will be sent.</p>}
 {query.result==="unavailable"&&<p role="alert">Recovery delivery is unavailable or not configured.</p>}
 <form action="/owner/recovery/request" method="post" className="owner-login"><Input id="recovery-email" name="email" label="Account email" type="email" autoComplete="email" required maxLength={254}/><Button type="submit">Request password recovery</Button></form>
 <Link href="/owner">Return to sign-in</Link></Container></main>;
}
