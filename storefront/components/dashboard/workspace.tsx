import Link from "next/link";
import { filters, type Workspace, type WorkspaceQuery, type Section } from "@/app/owner/workspace-contract";
import { Inventory } from "./catalog-panels";
import { ProductStudio } from "./product-studio";
import { Customers, Delivery, Settings } from "./operations-panels";
import { Orders, OrderDetail } from "./orders";
import { DashboardShell } from "./shell";
import { Overview } from "./overview";

const labels:Record<Section,string>={overview:"Overview",products:"Products",inventory:"Inventory",orders:"Orders",customers:"Customers",delivery:"Delivery",settings:"Settings"};
const descriptions:Record<Section,string>={overview:"Your sales, catalog and daily store operations.",products:"Curate and manage the product collection.",inventory:"Track available stock, commitments, replenishment and verified costs.",orders:"From order placement to fulfillment.",customers:"Build a clear picture of actual customer activity.",delivery:"Manage service areas and delivery fees.",settings:"Control your private operational preferences."};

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
function SearchControls({params}:{params:WorkspaceQuery}) {
  if(params.section==="overview"||params.section==="settings")return null;
  return <form className="ow-search" action="/owner" method="get">
    <input type="hidden" name="section" value={params.section}/>
    {params.section==="orders"&&<input type="hidden" name="days" value={params.days}/>}
    <label className="ow-field"><span>Search records</span><input type="search" name="q" defaultValue={params.query} maxLength={100} placeholder="Search this section"/></label>
    {filters[params.section].length>1&&<label className="ow-field"><span>Status</span><select name="filter" defaultValue={params.filter}>{filters[params.section].map(value=><option key={value} value={value}>{value==="all"?"All statuses":value.replaceAll("_"," ")}</option>)}</select></label>}
    <label className="ow-field"><span>Sort</span><select name="sort" defaultValue={params.sort}><option value="default">Default</option><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
    <button className="ow-primary" type="submit">Apply</button><Link href={"/owner?section="+params.section}>Clear</Link>
  </form>;
}
const messages:Record<string,string>={deleted:"Product and associated images deleted.",deleted_pending:"Product deleted. Storage cleanup remains pending. Open Storage maintenance to retry.",saved:"Changes saved.",invalid:"Update rejected. Check the fields and publication requirements.",denied:"Your owner session expired or access was denied. Sign in again.",unavailable:"The update could not be confirmed. Refresh the workspace before retrying.",upload_failed:"Image upload failed. Check the file and retry.",media_config:"Cloudinary is not configured on this deployment. Ask the owner to configure its server credentials.",media_pending:"The image upload may have succeeded, but attachment could not be confirmed. Check the gallery before retrying.",media_unlinked:"The image was unlinked, but storage cleanup could not be confirmed."};
export function OwnerWorkspace({data,params,result,productView,orderView,documentMode}:{data:Workspace;params:WorkspaceQuery;result?:string;productView?:string;orderView?:string;documentMode?:"invoice"|"packing"}) {
  const {section,offset}=params;
  if(section==="products")return <DashboardShell section={section}>{result&&Object.hasOwn(messages,result)&&<p role="status" className="ow-notice" data-success={result==="saved"||result==="deleted"}>{messages[result]}</p>}<ProductStudio data={data} params={params} view={productView}/></DashboardShell>;
  return <DashboardShell section={section}><header className="ow-heading"><div><p className="ow-eyebrow">{section==="overview"?"Commerce / Analytics":"Commerce workspace"}</p><h1>{labels[section]}</h1><p>{descriptions[section]}</p></div></header>
      {result&&Object.hasOwn(messages,result)&&<p role="status" className="ow-notice" data-success={result==="saved"||result==="deleted"}>{messages[result]}</p>}
      {orderView===undefined&&<SearchControls params={params}/>}
      {section==="overview"?<Overview data={data} params={params}/>:section==="inventory"?<Inventory data={data} params={params}/>:section==="orders"?(orderView===undefined?<Orders data={data} params={params}/>:<OrderDetail data={data} documentMode={documentMode}/>):section==="customers"?<Customers data={data}/>:section==="delivery"?<Delivery data={data}/>:<Settings data={data}/>}
      {typeof data.total==="number"&&<nav className="ow-pagination" aria-label="Pagination"><span>{data.total} records{data.total>0?` · ${offset+1}–${Math.min(offset+50,data.total)}`:""}</span>{offset>0&&<Link href={href(params,{offset:Math.max(0,offset-50)})}>Previous</Link>}{offset+50<data.total&&<Link href={href(params,{offset:offset+50})}>Next</Link>}</nav>}
    </DashboardShell>;
}
