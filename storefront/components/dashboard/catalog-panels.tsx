import Link from "next/link";
import { randomUUID } from "node:crypto";
import { formatPkr } from "@/lib/price";
import { asText as str, asNumber as num, type Row, type Workspace, type WorkspaceQuery } from "@/app/owner/workspace-contract";
import { Panel, Field, Hidden, Status, Empty } from "./primitives";
import { BulkStock } from "./inventory-bulk";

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
 return <details className="ow-record inv-variant">
   <summary><span className="inv-identity"><strong>{str(r.product)}</strong><small>{str(r.name)} · {str(r.sku)}</small></span><span className="inv-summary-count"><strong>{r.configured?formatCount(r.available):"—"}</strong><small>Available</small></span><Status value={s}/></summary>
   <dl className="ow-facts"><div><dt>Reserved on-site</dt><dd>{formatCount(r.reserved)}</dd></div><div><dt>In courier transit</dt><dd>{formatCount(r.in_transit)}</dd></div><div><dt>Non-sellable recorded (lifetime)</dt><dd>{formatCount(r.removed_unsellable)}</dd></div><div><dt>Low-stock threshold</dt><dd>{formatCount(r.threshold)}</dd></div><div><dt>Purchase unit cost</dt><dd>{r.unit_cost_minor===null?"Not set":formatPkr(num(r.unit_cost_minor))}</dd></div><div><dt>Known on-site value</dt><dd>{valuation(r.value_minor)}</dd></div></dl>
   <Link href={"/owner?section=products&product="+encodeURIComponent(str(r.product_id))}>Open product in Product Studio</Link>
   {r.configured?<form className="ow-form inv-form" action="/owner/inventory-action" method="post">
    <Hidden name="action" value="adjust"/><Hidden name="request_id" value={randomUUID()}/><Hidden name="sku" value={str(r.sku)}/><Hidden name="expected" value={String(num(r.available))}/>
    <h3 className="ow-wide">Record physical stock movement</h3><label className="ow-field"><span>Operation</span><select name="kind"><option value="receipt">Replenishment receipt</option><option value="count_correction">Count correction</option><option value="damage">Damage / write-off</option><option value="other">Other adjustment</option></select></label>
    <Field name="delta" label="Quantity change (+ / −)" type="number" step="1"/><Field name="reference" label="Receipt / reason / reference" maxLength={240}/><Verified/><div className="ow-form-action"><button type="submit" className="ow-primary">Record stock movement</button></div>
   </form>:<p>Configure actual stock in Product Studio before recording an adjustment.</p>}
   <form className="ow-form inv-form" method="post" action="/owner/inventory-action">
    <Hidden name="action" value="configure"/><Hidden name="id" value={str(r.id)}/><Hidden name="revision" value={String(num(r.settings_revision))}/>
    <h3 className="ow-wide">Stock settings</h3><Field name="threshold" label="Low-stock threshold (blank = store default)" type="number" min={0} step="1" value={typeof r.threshold_override==="number"?r.threshold_override:""} required={false}/>
    <Field name="cost_pkr" label="Verified purchase unit cost in PKR (blank = unknown)" type="number" min={0} step="0.01" required={false} value={moneyInput(r.unit_cost_minor)}/>
    <Verified/><div className="ow-form-action"><button className="ow-secondary" type="submit">Save stock settings</button></div>
   </form>
 </details>;
}
export function Inventory({data,params}:{data:Workspace;params:WorkspaceQuery}){
 const summary=data.summary??{},query=new URLSearchParams({q:params.query,filter:params.filter,sort:params.sort});
 const exportUrl="/owner/inventory-export?"+query.toString();
 const template=exportUrl+"&mode=template&offset="+params.offset;
 const metrics=[["Available",formatCount(summary.available),"Sellable, not reserved"],["Reserved",formatCount(summary.reserved),"Placed or confirmed orders"],["In transit",formatCount(summary.in_transit),"With the courier"],["Low stock",formatCount(summary.low),"Active configured variants"],["Out of stock",formatCount(summary.out),"Active configured variants"],["Known on-site value",valuation(summary.known_value_minor),"Available + reserved at entered cost"]];
 return <>
  <Panel title="Stock position" description="All variants · current stock snapshot. Checkout already subtracts committed units; reservations are never deducted again.">
   <dl className="inv-metrics">{metrics.map(([label,value,description])=><div key={label}><dt>{label}</dt><dd><span>{value}</span><small>{description}</small></dd></div>)}</dl>
   <p>{formatCount(summary.unconfigured)} variants need stock setup · {formatCount(summary.missing_cost)} stocked variants have unknown purchase cost · {formatCount(summary.removed_unsellable)} units recorded as non-sellable over time.</p>
   <p>Valuation is a current-cost estimate, not an accounting balance. It excludes transit, unknown costs and non-sellable units.</p>
   <div className="inv-toolbar"><Link className="ow-secondary" href="/owner?section=inventory&filter=low">Review low stock</Link><Link className="ow-secondary" href="/owner?section=inventory&filter=missing_cost">Review missing costs</Link><a className="ow-secondary" href={exportUrl}>Export filtered stock CSV</a></div>
  </Panel>
  <Panel title="Variant stock register" description="Expand a variant to record a receipt, count correction or damage, and set its verified cost and threshold.">
   {(data.rows??[]).map(r=><Variant key={str(r.id)} r={r}/>)}{!data.rows?.length&&<Empty message="No matching variants."/>}
  </Panel>
  <Panel title="Bulk stock adjustments" description="Preview and confirm an atomic CSV batch. Any stale quantity or invalid SKU rejects the complete batch.">
   <BulkStock requestId={randomUUID()} template={template}/>
  </Panel>
  <Panel title="Stock movement ledger" description="Latest 100 movements for matching variants · Pakistan time. Legacy adjustments are identified without invented reasons.">
   <div className="ow-table" tabIndex={0} role="region" aria-label="Stock movement history"><table><thead><tr><th scope="col">Date</th><th scope="col">SKU</th><th scope="col">Operation</th><th scope="col">Change</th><th scope="col">Available after</th><th scope="col">Reference</th></tr></thead><tbody>{(data.movements??[]).map(m=><tr key={str(m.id)}><td>{dateLabel(m.created_at)}</td><th scope="row">{str(m.sku)}</th><td>{str(m.kind).replaceAll("_"," ")}</td><td>{num(m.delta)>0?"+":""}{num(m.delta)}</td><td>{formatCount(m.quantity_after)}</td><td>{str(m.reference)||"—"}</td></tr>)}</tbody></table></div>{!data.movements?.length&&<Empty message="No matching stock movements."/>}
  </Panel>
 </>;
}
