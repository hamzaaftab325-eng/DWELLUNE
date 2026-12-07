import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import Link from "next/link";
import {sessionCookie} from "../owner-session";
import {ownerRpc} from "../workspace-server";
import {integrationHealth} from "@/lib/integration-health";
import {DashboardShell} from "@/components/dashboard/shell";
import {Panel} from "@/components/dashboard/primitives";
import "../owner.css";
import "../workspace.css";
import "../dashboard.css";
import "../settings.css";
export const dynamic="force-dynamic";
export const metadata={title:"Integration health",robots:{index:false,follow:false}};
export default async function IntegrationPage(){
  const token=(await cookies()).get(sessionCookie)?.value;
  const db=await ownerRpc(token,"owner_settings_read",{});
  if(db.kind==="denied")redirect("/owner");
  const states=db.kind==="loaded"?await integrationHealth():[];
  const checked=new Date().toISOString();
  return <DashboardShell section="settings"><main id="main"><header className="ow-heading"><div><p className="ow-eyebrow">Settings / Integrations</p><h1>Integration health</h1><p>Read-only checks against the configured providers.</p></div></header>
    <Panel title="Provider reachability"><dl className="st-facts"><div><dt>Supabase</dt><dd>{db.kind==="loaded"?"Reachable":"Unavailable"}<br/><small>{checked}</small></dd></div>{states.map(state=><div key={state.name}><dt>{state.name}</dt><dd>{state.state.replace("_"," ")}<br/><small>{state.checkedAt}</small><br/>{state.detail}</dd></div>)}</dl>
    <p className="st-note">No assets were modified and no email was sent. A reachable endpoint does not prove a verified sender or successful delivery.</p><Link href="/owner/integrations" className="ow-secondary">Refresh checks</Link></Panel>
    <Panel title="Backup and recovery"><p>Production restore evidence is not available in this application. Verify the provider's backup coverage and restore into a separate project or local database before declaring recovery verified. Never restore over production.</p></Panel>
    <Link href="/owner?section=settings">Back to settings</Link></main></DashboardShell>;
}
