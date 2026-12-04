import {randomUUID} from "node:crypto";
import Link from "next/link";
import {asText as str,asNumber as num,type Row,type Workspace,type WorkspaceQuery} from "@/app/owner/workspace-contract";
import {formatPkr} from "@/lib/price";
import {ActionDialog} from "./action-dialog";
import {SearchControls,workspaceHref} from "./register-controls";
import {PromotionEditor} from "./promotion-editor";
import {DashboardIcon} from "./icon";
const dt=new Intl.DateTimeFormat("en-PK",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Karachi"});
function date(v:unknown){const d=new Date(str(v));return Number.isNaN(d.getTime())?"—":dt.format(d);}
function value(o:Row){return o.kind==="percentage"?num(o.amount)+"% off":o.kind==="fixed"?formatPkr(num(o.amount))+" off":"Free shipping";}
function money(v:unknown){const s=str(v);if(!/^\d+$/.test(s))return "PKR 0";const n=BigInt(s);return "PKR "+(n/BigInt(100)).toLocaleString("en-PK")+(n%BigInt(100)?"."+String(n%BigInt(100)).padStart(2,"0"):"");}
export function Discounts({data,params}:{data:Workspace;params:WorkspaceQuery}){
 const summary=data.summary??{},products=data.promotion_products??[],categories=data.categories??[],offers=data.rows??[],initialStart=data.start_default??"";
 const create=<ActionDialog label="+ Create discount" title="Create discount" description="Set the offer, eligibility and schedule." primary drawer><PromotionEditor products={products} categories={categories} requestId={randomUUID()} initialStart={initialStart}/></ActionDialog>;
 return <>
 <dl className="ar-metrics promo-metrics">{[["Active",num(summary.active),"Currently enabled"],["Scheduled",num(summary.scheduled),"Upcoming offers"],["Expired",num(summary.expired),"Ended offers"],["Redemptions",num(summary.used),"Non-cancelled orders"]].map(([label,n,hint])=><div key={label}><dt>{label}</dt><dd><span>{n}</span><small>{hint}</small></dd></div>)}</dl>
 <section className="ow-panel ar-register promo-register">
  <div className="ar-register-head"><div><h2>Promotion register</h2><p>{data.total??0} matching offers</p></div>{create}</div>
  <nav className="ar-nav" aria-label="Discount status">{[["all","All"],["active","Active"],["scheduled","Scheduled"],["expired","Expired"],["exhausted","Used up"],["disabled","Disabled"]].map(([filter,label])=><Link key={filter} aria-current={params.filter===filter?"page":undefined} href={workspaceHref(params,{filter,offset:0})}>{label}</Link>)}</nav>
  <SearchControls params={params}/>
  {offers.length?<div className="ow-table ar-table ar-responsive" role="region" aria-label="Promotions register" tabIndex={0}><table role="table"><thead role="rowgroup"><tr role="row">{["Offer","Value","Status","Redemptions","Ends (PKT)","Action"].map(h=><th key={h} role="columnheader" scope="col">{h}</th>)}</tr></thead><tbody role="rowgroup">{offers.map(o=><tr role="row" key={str(o.id)}>
   <th scope="row" role="rowheader"><span className="ar-identity"><strong>{str(o.title)}</strong><small>{o.method==="code"?str(o.code):"Automatic"} · {o.scope==="all"?"All products":str(o.scope)}</small></span></th>
   <td role="cell" data-label="Value"><strong>{value(o)}</strong></td><td role="cell" data-label="Status"><span className="promo-status" data-status={str(o.status)}>{str(o.status)}</span>{o.max_uses!=null&&num(o.used)>=num(o.max_uses)&&<small className="crm-date">Limit reached</small>}</td>
   <td role="cell" data-label="Redemptions">{num(o.used)}{o.max_uses!=null?" / "+num(o.max_uses):""}<small className="crm-date">{money(o.savings_minor)} saved</small></td>
   <td role="cell" data-label="Ends">{o.ends_at?date(o.ends_at):"No end date"}</td>
   <td role="cell" className="ar-mobile-action"><ActionDialog label={"Edit "+str(o.title)} title={str(o.title)} description={"Starts "+date(o.starts_at)} drawer><PromotionEditor offer={o} products={products} categories={categories} requestId={str(o.id)} initialStart={initialStart}/></ActionDialog></td>
  </tr>)}</tbody></table></div>:<div className="ar-empty promo-empty"><span className="promo-empty-mark"><DashboardIcon name="discounts"/></span><h3>{params.query||params.filter!=="all"?"No matching discounts":"Create your first offer"}</h3><p>{params.query||params.filter!=="all"?"Try another search or reset filters.":"Coupons and automatic offers appear here once created."}</p>{(params.query||params.filter!=="all")&&<Link className="ow-secondary ar-button" href="/owner?section=discounts">Clear filters</Link>}</div>}
  <footer className="ar-register-footer"><span>One promotion per order · usage excludes cancelled orders</span><span>Schedule: Pakistan time</span></footer>
 </section>
 </>;
}
