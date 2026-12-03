import Link from "next/link";
import { formatPkr } from "@/lib/price";
import { asNumber as num, filters, sections, type Workspace, type WorkspaceQuery, type Section } from "@/app/owner/workspace-contract";
import { Products, Inventory } from "./catalog-panels";
import { Orders, Customers, Delivery, Settings } from "./operations-panels";
import { WorkspaceCharts } from "./charts";
import { ExportCsv } from "./export";
import { WorkspaceMotion } from "./motion";
import { Panel } from "./primitives";

const labels:Record<Section,string>={overview:"Overview",products:"Products",inventory:"Inventory",orders:"Orders",customers:"Customers",delivery:"Delivery",settings:"Settings"};
const descriptions:Record<Section,string>={overview:"Your store at a glance.",products:"Curate and manage the product collection.",inventory:"Manage confirmed stock and pricing.",orders:"From order placement to fulfillment.",customers:"Build a clear picture of actual customer activity.",delivery:"Manage service areas and delivery fees.",settings:"Control your private operational preferences."};

function href(params:WorkspaceQuery,overrides:Partial<WorkspaceQuery>={}) {
  const query={...params,...overrides};
  const url=new URLSearchParams({section:query.section});
  if(query.days!==30)url.set("days",String(query.days));
  if(query.offset)url.set("offset",String(query.offset));
  if(query.query)url.set("q",query.query);
  if(query.filter!=="all")url.set("filter",query.filter);
  if(query.sort!=="default")url.set("sort",query.sort);
  return "/owner?"+url;
}
function Overview({data,params}:{data:Workspace;params:WorkspaceQuery}) {
  const daily=data.daily??[];
  return <>
    <div className="ow-metrics">
      <article className="ow-metric ow-featured" data-ow-enter><p className="ow-eyebrow">Paid order totals</p><strong>{formatPkr(num(data.paid))}</strong><small>Orders placed in the last {params.days} days · non-cancelled</small></article>
      {[
        ["Orders",num(data.orders),"In selected period"],
        ["Pending fulfillment",num(data.pending),"All active orders"],
        ["Low-stock variants",num(data.low_stock),"At or below threshold"],
        ["Products",num(data.products),"All catalog statuses"],
        ["Ordering customers",num(data.customers),"Unique order phone numbers"],
      ].map(([title,value,detail])=><article className="ow-metric" data-ow-enter key={title}><span>{title}</span><strong>{value}</strong><small>{detail}</small></article>)}
    </div>
    <div className="ow-toolbar"><nav className="ow-period" aria-label="Reporting period">{[7,30,90].map(days=><Link key={days} href={href(params,{days})} aria-current={days===params.days?"page":undefined}>{days} days</Link>)}</nav><ExportCsv daily={daily}/></div>
    <WorkspaceCharts daily={daily}/>
    <details className="ow-panel"><summary>Accessible chart data</summary><div className="ow-table"><table><caption>Daily order totals</caption><thead><tr><th scope="col">Date</th><th scope="col">Orders</th><th scope="col">Paid total</th></tr></thead><tbody>{daily.map(day=><tr key={day.day}><td>{day.day}</td><td>{day.orders}</td><td>{formatPkr(day.paid)}</td></tr>)}</tbody></table></div></details>
    <Panel title="Operational shortcuts"><div className="ow-shortcuts"><Link href="/owner?section=products">Create a product</Link><Link href="/owner?section=inventory&filter=low">Review low stock</Link><Link href="/owner?section=orders&filter=placed">Review new orders</Link><Link href="/owner?section=delivery">Manage delivery</Link></div></Panel>
  </>;
}
function SearchControls({params}:{params:WorkspaceQuery}) {
  if(params.section==="overview"||params.section==="settings")return null;
  return <form className="ow-search" action="/owner" method="get">
    <input type="hidden" name="section" value={params.section}/>
    <label className="ow-field"><span>Search records</span><input type="search" name="q" defaultValue={params.query} maxLength={100} placeholder="Search this section"/></label>
    {filters[params.section].length>1&&<label className="ow-field"><span>Status</span><select name="filter" defaultValue={params.filter}>{filters[params.section].map(value=><option key={value} value={value}>{value==="all"?"All statuses":value}</option>)}</select></label>}
    <label className="ow-field"><span>Sort</span><select name="sort" defaultValue={params.sort}><option value="default">Default</option><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
    <button className="ow-primary" type="submit">Apply</button><Link href={"/owner?section="+params.section}>Clear</Link>
  </form>;
}
const messages:Record<string,string>={saved:"Changes saved.",invalid:"Update rejected. Check the fields and publication requirements.",denied:"Your owner session expired or access was denied. Sign in again.",unavailable:"The update could not be confirmed. Refresh the workspace before retrying.",upload_failed:"Image upload failed. Check the file and retry.",media_config:"Cloudinary is not configured on this deployment. Ask the owner to configure its server credentials.",media_pending:"The image upload may have succeeded, but attachment could not be confirmed. Check the gallery before retrying.",media_unlinked:"The image was unlinked, but storage cleanup could not be confirmed."};
export function OwnerWorkspace({data,params,result}:{data:Workspace;params:WorkspaceQuery;result?:string}) {
  const {section,offset}=params;
  return <div className="ow-shell"><aside className="ow-sidebar"><div className="ow-sidebar-brand"><span className="ow-monogram" aria-hidden="true">D</span><div><strong>DWELLUNE</strong><small>Owner workspace</small></div></div><nav aria-label="Owner workspace">{sections.map(value=><Link key={value} href={"/owner?section="+value} aria-current={section===value?"page":undefined}><span>{labels[value]}</span><span aria-hidden="true">›</span></Link>)}</nav><Link className="ow-store-link" href="/">View storefront <span aria-hidden="true">↗</span></Link><div className="ow-sidebar-foot">The Details That Make a Home</div></aside>
    <WorkspaceMotion view={section}><header className="ow-heading"><div><p className="ow-eyebrow">Commerce workspace / {labels[section]}</p><h1>{labels[section]}</h1><p>{descriptions[section]}</p></div><span className="ow-market">Pakistan · PKR</span></header>
      {result&&Object.hasOwn(messages,result)&&<p role="status" className="ow-notice" data-success={result==="saved"}>{messages[result]}</p>}
      <SearchControls params={params}/>
      {section==="overview"?<Overview data={data} params={params}/>:section==="products"?<Products data={data}/>:section==="inventory"?<Inventory data={data}/>:section==="orders"?<Orders data={data}/>:section==="customers"?<Customers data={data}/>:section==="delivery"?<Delivery data={data}/>:<Settings data={data}/>}
      {typeof data.total==="number"&&<nav className="ow-pagination" aria-label="Pagination"><span>{data.total} records{data.total>0?` · ${offset+1}–${Math.min(offset+50,data.total)}`:""}</span>{offset>0&&<Link href={href(params,{offset:Math.max(0,offset-50)})}>Previous</Link>}{offset+50<data.total&&<Link href={href(params,{offset:offset+50})}>Next</Link>}</nav>}
    </WorkspaceMotion></div>;
}
