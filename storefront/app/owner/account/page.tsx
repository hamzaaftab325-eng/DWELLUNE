import Link from "next/link";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {sessionCookie} from "../owner-session";
import {accountUser} from "../account-server";
import {validRecoveryProof} from "../recovery-server";
import {AccountForms} from "./account-forms";
import {Container} from "@/components/ui/ui";
import "../owner.css";
import "../workspace.css";
import "../dashboard.css";
import "../settings.css";
export const dynamic="force-dynamic";
export const metadata={title:"Owner account security",robots:{index:false,follow:false}};
export default async function AccountPage(){
 const jar=await cookies(),token=jar.get(sessionCookie)?.value;
 if(!token)redirect("/owner");
 const user=await accountUser(token);if(!user)return <main id="main"><Container><h1>Account unavailable</h1><p>Sign in again or retry later.</p><Link href="/owner">Return to sign-in</Link></Container></main>;
 return <main id="main"><Container className="owner-orders-main"><header className="ow-heading"><div><p className="ow-eyebrow">Settings / Account</p><h1>Owner account & security</h1></div></header>
 <AccountForms email={user.email} name={user.name} factors={user.factors} needsMfa={user.needsMfa} recovering={validRecoveryProof(jar.get("dwellune-recovery-proof")?.value,token,user.id)}/>
 {!user.needsMfa&&<Link href="/owner?section=settings">Back to settings</Link>}
 <form action="/owner/session" method="post"><input type="hidden" name="action" value="sign-out"/><button type="submit" className="ow-secondary">Sign out</button></form>
 </Container></main>;
}
