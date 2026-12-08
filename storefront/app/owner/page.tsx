import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import {redirect} from "next/navigation";
import { Alert, Button, Container, EmptyState, Input, Stack } from "@/components/ui/ui";
import { OwnerWorkspace } from "@/components/dashboard/workspace";
import { getProductStudio } from "./product-studio-server";
import { getWorkspace } from "./workspace-server";
import { getOrderDetail } from "./order-detail-server";
import { getSection, filterFor, sortFor, canonicalWorkspaceOffset, type WorkspaceQuery } from "./workspace-contract";
import { sessionCookie, ownerAuthState } from "./owner-session";
import "./owner.css";
import "./workspace.css";
import "./dashboard.css";
import "./product-studio.css";
import "./admin-registers.css";
import "./admin-motion.css";
import "./analytics.css";
import "./settings.css";
import {reportParams} from "./analytics-contract";
import {workspaceHref} from "@/components/dashboard/register-controls";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Owner workspace",
  robots: { index: false, follow: false },
};


function LoginForm({ notice }: { notice?: string }) {
  const error = notice === "denied"
    ? "Sign-in was unsuccessful. Check your owner account details and try again."
    : notice === "unavailable" ? "Sign-in could not be completed. Try again in a moment." : null;

  return (
    <form className="owner-login" action="/owner/session" method="post">
      <input type="hidden" name="action" value="sign-in" />
      <Stack>
        {error && <Alert tone="error" announce>{error}</Alert>}
        <Input id="owner-email" name="email" type="email" label="Email address" autoComplete="username" maxLength={254} required />
        <Input id="owner-password" name="password" type="password" label="Password" autoComplete="current-password" maxLength={256} required />
        <div><Button type="submit">Sign in</Button></div><Link href="/owner/recovery">Forgot password?</Link>
      </Stack>
    </form>
  );
}

function SignOutForm() {
  return (
    <form action="/owner/session" method="post">
      <input type="hidden" name="action" value="sign-out" />
      <Button type="submit" variant="secondary">Sign out</Button>
    </form>
  );
}

type PageProps = { searchParams: Promise<Record<string,string|string[]|undefined>> };
export default async function OwnerPage({searchParams}:PageProps) {
  const [query,jar]=await Promise.all([searchParams,cookies()]);
  const token=jar.get(sessionCookie)?.value;
  if(token){const auth=await ownerAuthState(token);if(auth.kind==="loaded"&&auth.needsMfa)redirect("/owner/account");}
  const section=getSection(query.section);
  const requested=Number(query.days);
  const offset=Number(query.offset);
  const params:WorkspaceQuery={section,tab:section==="inventory"&&query.tab==="movements"?"movements":section==="orders"&&query.tab==="reconciliation"?"reconciliation":undefined,days:[7,30,90].includes(requested)?requested:30,
    offset:canonicalWorkspaceOffset(offset),
    query:typeof query.q==="string"?query.q.trim().slice(0,100):"",
    filter:filterFor(section,query.filter),sort:sortFor(query.sort)};
  if(section==="analytics"||section==="overview")params.report=reportParams(query,section==="overview"?params.days:undefined);
  const productView=section==="products"&&typeof query.product==="string"?query.product:undefined;
  const orderView=section==="orders"&&typeof query.order==="string"?query.order:undefined;
  const result=orderView!==undefined?await getOrderDetail(token,orderView):section==="products"?await getProductStudio(token,params,productView==="new"?undefined:productView):await getWorkspace(token,params);
  // Filters, archiving and stale bookmarks can leave the requested page past
  // the end of the register. Redirect once to a valid page, preserving filters.
  if(result.kind==="loaded"&&productView===undefined&&orderView===undefined&&!params.tab&&"total" in result.data&&typeof result.data.total==="number"){
    const validOffset=canonicalWorkspaceOffset(params.offset,result.data.total);
    if(validOffset!==params.offset||(query.offset!==undefined&&String(validOffset)!==query.offset)){
      const href=workspaceHref(params,{offset:validOffset});
      redirect(typeof query.result==="string"?href+"&result="+encodeURIComponent(query.result):href);
    }
  }
  return <>
    {result.kind!=="loaded"&&<header className="owner-orders-header"><Container className="owner-orders-bar"><Link className="owner-orders-brand" href="/">Dwellune</Link>{token&&<SignOutForm/>}</Container></header>}
    <main id="main" tabIndex={-1}>
      {result.kind==="loaded"?<OwnerWorkspace data={result.data} params={params} productView={productView} orderView={orderView} documentMode={query.document==="invoice"||query.document==="packing"?query.document:undefined} result={typeof query.result==="string"?query.result:undefined}/>:
        <Container className="owner-orders-main"><h1 className="display-heading">{result.kind==="denied"?"Owner sign-in":"Workspace unavailable"}</h1>
          {result.kind==="denied"?<LoginForm notice={typeof query.notice==="string"?query.notice:undefined}/>:<EmptyState title="Workspace could not load" description="Refresh or sign in again."/>}
        </Container>}
    </main>
  </>;
}
