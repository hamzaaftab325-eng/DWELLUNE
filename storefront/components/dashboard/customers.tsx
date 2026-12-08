import Link from "next/link";
import { formatPkr } from "@/lib/price";
import { asText as str, asNumber as num, rows, type Row, type Workspace, type WorkspaceQuery } from "@/app/owner/workspace-contract";
import { ActionDialog } from "./action-dialog";
import { Hidden, TextArea, Status } from "./primitives";
import { SearchControls } from "./register-controls";

const date=new Intl.DateTimeFormat("en-PK",{dateStyle:"medium",timeZone:"Asia/Karachi"});
function dateLabel(value:unknown){const d=new Date(str(value));return Number.isNaN(d.getTime())?"—":date.format(d);}
function money(value:unknown){const s=str(value);if(!/^-?\d+$/.test(s))return "—";const n=Number(s);if(Number.isSafeInteger(n))return formatPkr(n);const v=BigInt(s),a=v<BigInt(0)?-v:v;return "PKR "+(v<BigInt(0)?"−":"")+(a/BigInt(100)).toLocaleString("en-PK")+"."+String(a%BigInt(100)).padStart(2,"0");}
function CustomerRow({customer:c}:{customer:Row}){
 const email=str(c.email),orderEmail=str(c.order_email),phone=str(c.phone),name=str(c.name),history=rows(c.history);
 return <tr role="row">
  <th scope="row" role="rowheader"><span className="ar-identity"><strong>{name}</strong><small>{phone}</small></span></th>
  <td role="cell" data-label="Email">{email||orderEmail||"Not provided"}{orderEmail&&!email&&<small className="crm-date">Latest order</small>}</td>
  <td role="cell" data-label="Orders">{num(c.orders)}</td>
  <td role="cell" data-label="Latest order"><Status value={str(c.latest_status)}/><small className="crm-date">{dateLabel(c.last_order)}</small>{num(c.open_orders)>0&&<small className="crm-date">{num(c.open_orders)} open{num(c.unprocessed)>0?" · "+num(c.unprocessed)+" awaiting confirmation":""}</small>}</td>
  <td role="cell" data-label="Net spending">{money(c.net_minor)}</td>
  <td role="cell" className="ar-mobile-action"><ActionDialog label={"View "+name} title={name} description={phone} drawer>
   <dl className="ow-facts"><div><dt>Orders</dt><dd>{num(c.orders)}</dd></div><div><dt>Open orders</dt><dd>{num(c.open_orders)}</dd></div><div><dt>Net collected</dt><dd>{money(c.net_minor)}</dd></div></dl>
   <section className="crm-detail"><h3>Contact & delivery</h3><p>{str(c.address_line)}, {str(c.city_name)} {str(c.postal_code)}</p><p className="crm-date">Latest order email: {orderEmail||"Not provided"}</p>
   <form className="ow-form" method="post" action="/owner/customer-action">
    <Hidden name="phone" value={phone}/><Hidden name="revision" value={String(num(c.revision))}/>
    <label className="ow-field ow-wide"><span>Saved contact email (optional)</span><input type="email" name="email" defaultValue={email} maxLength={254}/></label>
    <TextArea name="note" label="Private note" value={str(c.note)} maxLength={2000}/>
    <div className="ow-form-action"><button className="ow-primary" type="submit">Save contact</button></div>
   </form></section>
   <section className="crm-detail"><h3>Recent orders</h3><p className="crm-date">Latest {history.length} of {num(c.orders)} orders</p>
    <ul className="crm-history">{history.map(o=><li key={str(o.id)}><div><Link href={"/owner?section=orders&order="+encodeURIComponent(str(o.id))}>{str(o.order_reference)}</Link><small>{dateLabel(o.created_at)} · {formatPkr(num(o.total_minor))}</small></div><div><Status value={str(o.order_status)}/><small>COD: {str(o.payment_status)}</small></div></li>)}</ul>
   </section>
  </ActionDialog></td>
 </tr>;
}
export function Customers({data,params}:{data:Workspace;params:WorkspaceQuery}){
 const summary=data.summary??{};
 return <>
  <dl className="ar-metrics crm-metrics">{[["Customers",num(summary.customers),"Ordering contacts"],["Open customers",num(summary.open_customers),"With open orders"],["Awaiting confirmation",num(summary.unprocessed),"Orders not yet processed"],["Net collected",money(summary.net_minor),"After recorded refunds"]].map(([label,value,hint])=><div key={label}><dt>{label}</dt><dd><span>{value}</span><small>{hint}</small></dd></div>)}</dl>
  <section className="ow-panel ar-register"><div className="ar-register-head"><div><h2>Customer directory</h2><p>{data.total??0} matching contacts</p></div></div><SearchControls params={params}/>
   {data.rows?.length?<div className="ow-table ar-table ar-responsive" role="region" aria-label="Customer directory" tabIndex={0}><table role="table"><thead role="rowgroup"><tr role="row">{["Customer","Email","Orders","Latest order","Net spending","Action"].map(h=><th key={h} role="columnheader" scope="col">{h}</th>)}</tr></thead><tbody role="rowgroup">{data.rows.map(c=><CustomerRow key={str(c.phone)} customer={c}/>)}</tbody></table></div>:<div className="ar-empty"><h3>{params.query||params.filter!=="all"?"No matching customers":"No customers yet"}</h3><p>{params.query||params.filter!=="all"?"Try another search or clear filters.":"Contacts appear automatically when orders are placed."}</p><Link className="ow-secondary ar-button" href={params.query||params.filter!=="all"?"/owner?section=customers":"/owner?section=orders"}>{params.query||params.filter!=="all"?"Clear filters":"View orders"}</Link></div>}
  </section>
 </>;
}
