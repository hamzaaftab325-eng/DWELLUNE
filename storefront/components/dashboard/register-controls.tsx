import Link from "next/link";
import { filters, type WorkspaceQuery } from "@/app/owner/workspace-contract";
export function workspaceHref(params:WorkspaceQuery,overrides:Partial<WorkspaceQuery>={}) {
  const query={...params,...overrides};
  const url=new URLSearchParams({section:query.section});
  if(query.tab)url.set("tab",query.tab);
  if(query.days!==30)url.set("days",String(query.days));
  if(query.offset)url.set("offset",String(query.offset));
  if(query.query)url.set("q",query.query);
  if(query.filter!=="all")url.set("filter",query.filter);
  if(query.sort!=="default")url.set("sort",query.sort);
  return "/owner?"+url;
}
export function SearchControls({params}:{params:WorkspaceQuery}) {
  if(params.section==="overview"||params.section==="settings")return null;
  return <form className="ow-search ar-toolbar" action="/owner" method="get">
    <input type="hidden" name="section" value={params.section}/>{params.tab&&<input type="hidden" name="tab" value={params.tab}/>}
    {params.section==="orders"&&<input type="hidden" name="days" value={params.days}/>}
    <label className="ow-field"><span>Search records</span><input type="search" name="q" defaultValue={params.query} maxLength={100} placeholder={params.section==="orders"?"Order, customer or phone":params.section==="inventory"?"Product, variant or SKU":params.section==="customers"?"Name, email or phone":params.section==="discounts"?"Offer name or code":"Search this section"}/></label>
    {params.section==="discounts"&&params.filter!=="all"&&<input type="hidden" name="filter" value={params.filter}/>} {params.section!=="discounts"&&filters[params.section].length>1&&<label className="ow-field"><span>Status</span><select name="filter" defaultValue={params.filter}>{filters[params.section].map(value=><option key={value} value={value}>{value==="all"?"All statuses":value.replaceAll("_"," ")}</option>)}</select></label>}
    <label className="ow-field"><span>Sort</span><select name="sort" defaultValue={params.sort}><option value="default">{params.section==="customers"?"Latest order":"Default"}</option><option value="asc">{params.section==="customers"?"Oldest order":"Ascending"}</option><option value="desc">{params.section==="customers"?"Newest order":"Descending"}</option></select></label>
    <button className="ow-primary" type="submit">Apply</button><Link href={workspaceHref(params,{query:"",filter:"all",sort:"default",offset:0})}>Clear</Link>
  </form>;
}

export function RegisterNav({params,primary,secondary,tab}:{params:WorkspaceQuery;primary:string;secondary:string;tab:"movements"|"reconciliation"}){
 return <nav className="ar-nav" aria-label={params.section==="orders"?"Orders views":"Inventory views"}><Link href={workspaceHref(params,{tab:undefined,offset:0})} aria-current={!params.tab?"page":undefined}>{primary}</Link><Link href={workspaceHref(params,{tab,offset:0})} aria-current={params.tab===tab?"page":undefined}>{secondary}</Link></nav>;
}
