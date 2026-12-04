import Link from "next/link";
import { randomUUID } from "node:crypto";
import { formatPkr } from "@/lib/price";
import { asText as str, asNumber as num, type Row, type Workspace, type WorkspaceQuery } from "@/app/owner/workspace-contract";
import { Field, Hidden, Status, Empty } from "./primitives";
import { BulkStock } from "./inventory-bulk";
import { ActionDialog } from "./action-dialog";
import { RegisterNav, SearchControls } from "./register-controls";

const formatCount=(value:unknown)=>num(value).toLocaleString("en-PK");
function valuation(value:unknown){
 if(typeof value!=="string"||!/^\d+$/.test(value))return "Not set";
 const amount=BigInt(value);
 return "PKR "+(amount/BigInt(100)).toLocaleString("en-PK")+"."+String(amount%BigInt(100)).padStart(2,"0");
}
function moneyInput(value:unknown){return typeof value==="number"?(value/100).toFixed(2):"";}
function status(r:Row){return !r.configured?"unconfigured":!r.active?"inactive":num(r.available)===0?"out of stock":num(r.available)<=num(r.threshold)?"low stock":"in stock";}
const date=new Intl.DateTimeFormat("en-PK",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Karachi"});
function dateLabel(value:unknown){const d=new Date(str(value));return Number.isNaN(d.getTime())?"—":date.format(d);}
function Verified(){return <label className="inv-confirm ow-wide"><input type="checkbox" name="verified" value="true" required/>I confirm these values are correct.</label>;}
function Variant({r}:{r:Row}){
 const s=status(r);
 return <tr role="row"><th role="rowheader" scope="row"><Link className="ar-identity" href={"/owner?section=products&product="+encodeURIComponent(str(r.product_id))}><strong>{str(r.product)}</strong><small>{str(r.name)} · {str(r.sku)}</small></Link></th><td role="cell" data-label="Available"><strong className="ar-number">{r.configured?formatCount(r.available):"—"}</strong></td><td role="cell" data-label="Reserved">{formatCount(r.reserved)}</td><td role="cell" data-label="Transit">{formatCount(r.in_transit)}</td><td role="cell" data-label="Status"><Status value={s}/></td><td role="cell" data-label="Unit cost">{r.unit_cost_minor===null?"Not set":formatPkr(num(r.unit_cost_minor))}</td><td role="cell" className="ar-mobile-action"><ActionDialog label={"Manage "+str(r.sku)} title={str(r.product)} description={str(r.name)+" · "+str(r.sku)} drawer>
   <dl className="ow-facts"><div><dt>Reserved on-site</dt><dd>{formatCount(r.reserved)}</dd></div><div><dt>In courier transit</dt><dd>{formatCount(r.in_transit)}</dd></div><div><dt>Non-sellable recorded (lifetime)</dt><dd>{formatCount(r.removed_unsellable)}</dd></div><div><dt>Low-stock threshold</dt><dd>{formatCount(r.threshold)}</dd></div><div><dt>Purchase unit cost</dt><dd>{r.unit_cost_minor===null?"Not set":formatPkr(num(r.unit_cost_minor))}</dd></div><div><dt>Known on-site value</dt><dd>{valuation(r.value_minor)}</dd></div></dl>
   <Link href={"/owner?section=products&product="+encodeURIComponent(str(r.product_id))}>Open product in Product Studio</Link>
   {r.configured?<form className="ow-form inv-form" action="/owner/inventory-action" method="post">
    <Hidden name="action" value="adjust"/><Hidden name="request_id" value={randomUUID()}/><Hidden name="sku" value={str(r.sku)}/><Hidden name="expected" value={String(num(r.available))}/>
    <h3 className="ow-wide">Adjust stock</h3><label className="ow-field"><span>Operation</span><select name="kind"><option value="receipt">Replenishment receipt</option><option value="count_correction">Count correction</option><option value="damage">Damage / write-off</option><option value="other">Other adjustment</option></select></label>
    <Field name="delta" label="Quantity change (+ / −)" type="number" step="1"/><Field name="reference" label="Receipt / reason / reference" maxLength={240}/><Verified/><div className="ow-form-action"><button type="submit" className="ow-primary">Record stock movement</button></div>
   </form>:<p>Configure actual stock in Product Studio before recording an adjustment.</p>}
   <form className="ow-form inv-form" method="post" action="/owner/inventory-action">
    <Hidden name="action" value="configure"/><Hidden name="id" value={str(r.id)}/><Hidden name="revision" value={String(num(r.settings_revision))}/>
    <h3 className="ow-wide">Stock settings</h3><Field name="threshold" label="Low-stock threshold (blank = store default)" type="number" min={0} step="1" value={typeof r.threshold_override==="number"?r.threshold_override:""} required={false}/>
    <Field name="cost_pkr" label="Verified purchase unit cost in PKR (blank = unknown)" type="number" min={0} step="0.01" required={false} value={moneyInput(r.unit_cost_minor)}/>
    <Verified/><div className="ow-form-action"><button className="ow-secondary" type="submit">Save stock settings</button></div>
   </form>
 </ActionDialog></td></tr>;
}
export function Inventory({data,params}:{data:Workspace;params:WorkspaceQuery}){
 const summary=data.summary??{},query=new URLSearchParams({q:params.query,filter:params.filter,sort:params.sort});
 const exportUrl="/owner/inventory-export?"+query.toString();
 const template=exportUrl+"&mode=template&offset="+params.offset;
 const missing=num(summary.missing_cost),unknown=missing>0&&str(summary.known_value_minor)==="0";
 const metrics=[["Available",formatCount(summary.available),"Sellable units"],["Reserved",formatCount(summary.reserved),"Committed orders"],["In transit",formatCount(summary.in_transit),"With courier"],["Low stock",formatCount(summary.low),formatCount(summary.out)+" out of stock"],["On-site value",unknown?"Cost not set":valuation(summary.known_value_minor),missing>0?"Partial value · "+missing+" unknown costs":"At entered purchase cost"]];
 return <>
  <dl className="ar-metrics ar-inventory-metrics">{metrics.map(([label,value,description])=><div key={label}><dt>{label}</dt><dd><span>{value}</span><small>{description}</small></dd></div>)}</dl>
  <section className="ow-panel ar-register">
   <div className="ar-register-head"><div><h2>Stock register</h2><p>{data.total??0} matching variants · {formatCount(summary.unconfigured)} need setup</p></div><div className="ar-actions"><ActionDialog label="Import CSV" title="Bulk stock adjustments" description="Preview and confirm up to 50 unique SKUs. Invalid or stale rows reject the entire batch."><BulkStock requestId={randomUUID()} template={template}/></ActionDialog><a className="ow-secondary ar-button" href={exportUrl}>Export CSV</a></div></div>
   <RegisterNav params={params} primary="Inventory" secondary="Movements" tab="movements"/>
   <SearchControls params={params}/>
   {params.tab!=="movements"?<>
    {(data.rows??[]).length?<div className="ow-table ar-table ar-responsive" tabIndex={0} role="region" aria-label="Inventory register"><table role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Product / SKU</th><th role="columnheader" scope="col">Available</th><th role="columnheader" scope="col">Reserved</th><th role="columnheader" scope="col">Transit</th><th role="columnheader" scope="col">Status</th><th role="columnheader" scope="col">Unit cost</th><th role="columnheader" scope="col">Action</th></tr></thead><tbody role="rowgroup">{(data.rows??[]).map(r=><Variant key={str(r.id)} r={r}/>)}</tbody></table></div>:<div className="ar-empty"><h3>No matching inventory</h3><p>Change the filters or configure a variant in Products.</p><Link className="ow-secondary ar-button" href="/owner?section=products">Open products</Link></div>}
    <div className="ar-register-footer"><span>{missing>0?missing+" stocked variants need purchase costs":"Purchase-cost estimate excludes transit and non-sellable units."}</span><Link href="/owner?section=inventory&filter=missing_cost">Review missing costs</Link><Link href="/owner?section=inventory&filter=low">Low stock</Link></div>
   </>:<div className="ar-ledger">  <p className="ar-ledger-note">Latest 100 movements · Pakistan time</p>
   <div className="ow-table" tabIndex={0} role="region" aria-label="Stock movement history"><table><thead><tr><th scope="col">Date</th><th scope="col">SKU</th><th scope="col">Operation</th><th scope="col">Change</th><th scope="col">Available after</th><th scope="col">Reference</th></tr></thead><tbody>{(data.movements??[]).map(m=><tr key={str(m.id)}><td>{dateLabel(m.created_at)}</td><th scope="row">{str(m.sku)}</th><td>{str(m.kind).replaceAll("_"," ")}</td><td>{num(m.delta)>0?"+":""}{num(m.delta)}</td><td>{formatCount(m.quantity_after)}</td><td>{str(m.reference)||"—"}</td></tr>)}</tbody></table></div>{!data.movements?.length&&<Empty message="No matching stock movements."/>}
  </div>}
  </section>
 </>;
}
