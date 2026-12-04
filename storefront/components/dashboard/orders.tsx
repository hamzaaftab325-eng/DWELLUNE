import Link from "next/link";
import type { ReactNode } from "react";
import { randomUUID } from "node:crypto";
import { formatPkr } from "@/lib/price";
import { asText as str, asNumber as num, rows, type Workspace, type WorkspaceQuery } from "@/app/owner/workspace-contract";
import { Panel, Hidden, Form, Status, Empty, Field, TextArea } from "./primitives";
import { BulkConfirm, PrintOrder } from "./order-controls";
import { ActionDialog } from "./action-dialog";
import { RegisterNav, SearchControls } from "./register-controls";

const pakistanDate=new Intl.DateTimeFormat("en-PK",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Karachi"});
function date(value:unknown){const parsed=new Date(str(value));return Number.isNaN(parsed.getTime())?"—":pakistanDate.format(parsed);}


export function Orders({data,params}:{data:Workspace;params:WorkspaceQuery}) {
  const orders=data.rows??[];
  const exportQuery=new URLSearchParams({q:params.query,filter:params.filter,sort:params.sort});
  return <section className="ow-panel ar-register"><div className="ar-register-head"><div><h2>{params.tab==="reconciliation"?"Orders & finance":"Order register"}</h2><p>{params.tab==="reconciliation"?"COD cash and courier records":(data.total??0)+" matching orders"}</p></div><div className="ar-actions"><BulkConfirm orders={orders.map(o=>({id:o.id,order_reference:o.order_reference,order_status:o.order_status}))}/><a className="ow-secondary ar-button" href={"/owner/orders-export?"+exportQuery.toString()}>Export CSV</a></div></div><RegisterNav params={params} primary="Orders" secondary="Courier reconciliation" tab="reconciliation"/>{params.tab==="reconciliation"?<Reconciliation data={data} params={params}/>:<><SearchControls params={params}/>
    {orders.length===0?<div className="ar-empty"><span className="ar-empty-icon" aria-hidden="true">⌁</span><h3>{params.query||params.filter!=="all"?"No matching orders":"No orders yet"}</h3><p>{params.query||params.filter!=="all"?"Try a different search or clear your filters.":"New orders will appear here after checkout."}</p>{params.query||params.filter!=="all"?<Link href="/owner?section=orders" className="ow-secondary ar-button">Clear filters</Link>:<Link href="/" className="ow-secondary ar-button">View storefront</Link>}</div>:<div className="ow-table ar-table ar-responsive" tabIndex={0} role="region" aria-label="Order register"><table className="ow-order-table" role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Order</th><th scope="col" role="columnheader">Placed (PKT)</th><th scope="col" role="columnheader">Customer</th><th scope="col" role="columnheader">City</th><th scope="col" role="columnheader">Order status</th><th scope="col" role="columnheader">COD</th><th scope="col" role="columnheader">Total</th></tr></thead><tbody role="rowgroup">{orders.map(order=><tr key={str(order.id)} role="row"><th scope="row" role="rowheader"><Link href={"/owner?section=orders&order="+encodeURIComponent(str(order.id))}>{str(order.order_reference)}</Link></th><td role="cell" data-label="Placed">{date(order.created_at)}</td><td role="cell" data-label="Customer" className="ar-mobile-wide"><span className="ar-identity"><strong>{str(order.recipient_name)}</strong><small>{str(order.phone)}</small></span></td><td role="cell" data-label="City">{str(order.city_name)}</td><td role="cell" data-label="Order status"><Status value={str(order.order_status)}/></td><td role="cell" data-label="COD"><Status value={str(order.payment_status)}/></td><td role="cell" data-label="Total">{formatPkr(num(order.total_minor))}</td></tr>)}</tbody></table></div>}
  </>}</section>;
}

export function OrderDetail({data,documentMode}:{data:Workspace;documentMode?:"invoice"|"packing"}) {
  const order=data.rows?.[0];
  if(!order)return <Panel title="Order not found"><Empty message="This order is unavailable. Return to the order register."/><Link href="/owner?section=orders">Back to orders</Link></Panel>;
  if(documentMode)return <OrderDocument order={order} mode={documentMode}/>;
  const status=str(order.order_status), payment=str(order.payment_status);
  const fulfillment=order.fulfillment&&typeof order.fulfillment==="object"&&!Array.isArray(order.fulfillment)?order.fulfillment as Record<string,unknown>:{};
  const finance=order.finance&&typeof order.finance==="object"&&!Array.isArray(order.finance)?order.finance as Record<string,unknown>:{};
  const returns=rows(order.returns), refunds=rows(order.refunds);
  const failed=fulfillment.delivery_failed===true;
  const packed=typeof fulfillment.packed_at==="string";
  const settled=typeof fulfillment.settled_at==="string";
  return <>
    <nav className="ow-pagination" aria-label="Order navigation"><Link href="/owner?section=orders">← All orders</Link></nav>
    <Panel title={str(order.order_reference)} description={date(order.created_at)+" · PKT"} className="ar-order-heading">
      <dl className="ow-facts"><div><dt>Order status</dt><dd><Status value={status}/></dd></div><div><dt>COD status</dt><dd><Status value={payment}/></dd></div><div><dt>Order total</dt><dd>{formatPkr(num(order.total_minor))}</dd></div></dl>
    <ol className="ar-steps" aria-label="Fulfillment progress">{[["Placed",true],["Confirmed",["confirmed","shipped","delivered","returned"].includes(status)],["Packed",packed],["Shipped",["shipped","delivered","returned"].includes(status)],["Delivered",status==="delivered"]].map(([label,done])=><li key={String(label)} data-done={Boolean(done)}><span aria-hidden="true">{done?"✓":"○"}</span><span>{label}</span><span className="ar-sr">{done?" completed":" not recorded"}</span></li>)}</ol></Panel>
    <Panel title="Next actions" className="ar-order-actions"><div className="ar-actions">
      {status==="placed"&&<Operation id={str(order.id)} operation="confirm" title="Confirm order"/>}
      {["placed","confirmed"].includes(status)&&payment==="unpaid"&&<Operation id={str(order.id)} operation="cancel" title="Cancel and restore reserved stock"><TextArea name="reason" label="Cancellation reason" maxLength={400}/></Operation>}
      {status==="confirmed"&&!packed&&<Operation id={str(order.id)} operation="pack" title="Mark packed"/>}
      {status==="confirmed"&&packed&&<Operation id={str(order.id)} operation="ship" title="Record courier handover"><Field name="courier" label="Courier name" maxLength={100}/><Field name="tracking" label="Tracking number" maxLength={120}/></Operation>}
      {status==="shipped"&&!failed&&<><Operation id={str(order.id)} operation="deliver" title="Confirm delivery"/><Operation id={str(order.id)} operation="delivery_failed" title="Record failed attempt"><TextArea name="reason" label="Failure reason" maxLength={400}/></Operation></>}
      {status==="shipped"&&failed&&<><Operation id={str(order.id)} operation="retry_delivery" title="Record delivery retry"/><Operation id={str(order.id)} operation="return_received" title="Confirm physical return"><TextArea name="reason" label="Return reason and condition" maxLength={400}/><div className="ow-field"><label htmlFor="return-stock-disposition"><span>Stock disposition</span></label><select id="return-stock-disposition" name="restock" required defaultValue=""><option value="" disabled>Select condition</option><option value="true">All units received and sellable — restore stock</option><option value="false">Do not restore sellable stock</option></select></div></Operation></>}
      {status==="delivered"&&payment==="unpaid"&&<Operation id={str(order.id)} operation="collect" title="Record cash collection"><p className="ow-help ow-wide">Verified amount due: {formatPkr(num(finance.cod_due_minor))}.</p></Operation>}
      {status==="delivered"&&payment==="paid"&&!settled&&<Operation id={str(order.id)} operation="settle" title="Record COD remittance"><Field name="settlement_pkr" label="Actual remitted amount (PKR)" type="number" min={0} step="0.01"/><Field name="settlement_reference" label="Remittance reference" maxLength={120}/><TextArea name="reason" label="Explanation of any deduction" maxLength={400}/></Operation>}
      <Operation id={str(order.id)} operation="note" title="Add internal note"><TextArea name="reason" label="Note (owner only)" maxLength={400}/></Operation>
    </div></Panel>
    <div className="ow-two">
      <Panel title="Delivery details"><dl className="ow-order-address"><div><dt>Recipient</dt><dd>{str(order.recipient_name)}</dd></div><div><dt>Phone</dt><dd><a href={"tel:"+str(order.phone)}>{str(order.phone)}</a></dd></div><div><dt>Address</dt><dd>{str(order.address_line)}, {str(order.city_name)} {str(order.postal_code)}</dd></div></dl></Panel>
      <Panel title="Payment summary" description="Cash on delivery · PKR"><dl className="ow-order-summary"><div><dt>Subtotal</dt><dd>{formatPkr(num(order.subtotal_minor))}</dd></div><div><dt>Delivery</dt><dd>{formatPkr(num(order.delivery_minor))}</dd></div><div><dt>Total</dt><dd>{formatPkr(num(order.total_minor))}</dd></div></dl></Panel>
    </div>
    <Panel title="Order items" description="Original product and price snapshots, not current catalog prices."><div className="ow-table" tabIndex={0} role="region" aria-label="Ordered items"><table><caption>Purchased items</caption><thead><tr><th scope="col">Product</th><th scope="col">SKU</th><th scope="col">Quantity</th><th scope="col">Unit price</th><th scope="col">Line total</th></tr></thead><tbody>{rows(order.items).map(item=><tr key={str(item.sku)}><th scope="row">{str(item.name)} · {str(item.variant)}</th><td>{str(item.sku)}</td><td>{num(item.quantity)}</td><td>{formatPkr(num(item.unit_price_minor))}</td><td>{formatPkr(num(item.total))}</td></tr>)}</tbody></table></div></Panel>
    <details className="ow-panel ar-disclosure ar-fulfillment"><summary><span>Fulfillment details</span><small>{failed?"Delivery exception":str(fulfillment.courier)||"Courier not assigned"}</small></summary>
      <dl className="ow-facts"><div><dt>Packed</dt><dd>{packed?date(fulfillment.packed_at):"Not recorded"}</dd></div><div><dt>Courier</dt><dd>{str(fulfillment.courier)||"Not recorded"}</dd></div><div><dt>Tracking</dt><dd>{str(fulfillment.tracking)||"Not recorded"}</dd></div><div><dt>Delivery exception</dt><dd>{failed?"Failed attempt — resolution required":"None recorded"}</dd></div><div><dt>Cash collection</dt><dd>{payment==="paid"?(str(fulfillment.collected_at)?date(fulfillment.collected_at):"Recorded previously"):"Not collected"}</dd></div><div><dt>Remittance</dt><dd>{settled?formatPkr(num(fulfillment.settlement_minor))+" · "+date(fulfillment.settled_at):"Not recorded"}</dd></div>{settled&&<div><dt>Remittance reference</dt><dd>{str(fulfillment.settlement_reference)}</dd></div>}</dl>
    </details>
    <details className="ow-panel ar-disclosure"><summary><span>Returns & refunds</span><small>{num(finance.returned_units)} returned · {formatPkr(num(finance.refund_due_minor))} refund due</small></summary><p>Physical returns and completed refunds are recorded separately. Delivery fees are retained.</p>
      <dl className="ow-facts"><div><dt>Returned units</dt><dd>{num(finance.returned_units)} / {num(finance.ordered_units)}</dd></div><div><dt>Merchandise credit</dt><dd>{formatPkr(num(finance.credit_minor))}</dd></div><div><dt>Collected</dt><dd>{formatPkr(num(finance.collected_minor))}</dd></div><div><dt>COD due</dt><dd>{formatPkr(num(finance.cod_due_minor))}</dd></div><div><dt>Refunded</dt><dd>{formatPkr(num(finance.refunded_minor))}</dd></div><div><dt>Refund due</dt><dd>{formatPkr(num(finance.refund_due_minor))}</dd></div></dl>
      {status==="delivered"&&rows(order.items).map(item=>{const remaining=num(item.quantity)-returns.filter(r=>r.sku===item.sku).reduce((n,r)=>n+num(r.quantity),0);return remaining>0&&<Operation key={str(item.variant_id)} id={str(order.id)} operation="line_return" title={"Receive return · "+str(item.sku)}><Hidden name="variant_id" value={str(item.variant_id)}/><Hidden name="request_id" value={randomUUID()}/><p className="ow-help ow-wide">{remaining} units remain eligible. Enter physically received units and the subset suitable for resale.</p><Field name="quantity" label="Received quantity" type="number" min={1} step="1"/><Field name="restock_quantity" label="Sellable quantity" type="number" min={0} step="1"/><TextArea name="reason" label="Reason and condition" maxLength={400}/></Operation>})}
      {num(finance.refund_due_minor)>0&&<Operation id={str(order.id)} operation="refund" title="Record completed refund"><Hidden name="request_id" value={randomUUID()}/><p className="ow-help ow-wide">Record only money actually returned to the customer. This does not send funds.</p><Field name="refund_pkr" label="Refund amount (PKR)" type="number" min={0.01} step="0.01"/><Field name="refund_reference" label="Refund receipt or transfer reference" maxLength={120}/><TextArea name="reason" label="Refund reason" maxLength={400}/></Operation>}
      {returns.length>0&&<div className="ow-table" tabIndex={0} role="region" aria-label="Return records"><table><caption>Return receipts</caption><thead><tr><th scope="col">SKU</th><th scope="col">Received</th><th scope="col">Restocked</th><th scope="col">Credit</th><th scope="col">Reason</th></tr></thead><tbody>{returns.map((r,i)=><tr key={i}><th scope="row">{str(r.sku)}</th><td>{num(r.quantity)}</td><td>{num(r.restock_quantity)}</td><td>{formatPkr(num(r.credit_minor))}</td><td>{str(r.reason)}</td></tr>)}</tbody></table></div>}
      {refunds.length>0&&<div className="ow-table" tabIndex={0} role="region" aria-label="Refund records"><table><caption>Recorded refunds</caption><thead><tr><th scope="col">Reference</th><th scope="col">Amount</th><th scope="col">Reason</th><th scope="col">Date</th></tr></thead><tbody>{refunds.map(r=><tr key={str(r.reference)}><th scope="row">{str(r.reference)}</th><td>{formatPkr(num(r.amount_minor))}</td><td>{str(r.reason)}</td><td>{date(r.created_at)}</td></tr>)}</tbody></table></div>}
    </details>
    <details className="ow-panel ar-disclosure"><summary><span>Activity history</span><small>{rows(order.events).length} recorded events</small></summary>
      {rows(order.events).length?<ol className="ow-order-timeline">{rows(order.events).map(event=><li key={num(event.id)}><div><strong>{str(event.event).replaceAll("_"," ")}</strong><p>{str(event.detail)}</p></div><time dateTime={str(event.created_at)}>{date(event.created_at)}</time></li>)}</ol>:<Empty message="No recorded events since activity tracking was introduced."/>}
    </details>
    <Panel title="Documents" description="Private printable copies using saved order snapshots.">
      <div className="ow-order-tools"><Link href={"/owner?section=orders&order="+encodeURIComponent(str(order.id))+"&document=invoice"}>Order statement</Link><Link href={"/owner?section=orders&order="+encodeURIComponent(str(order.id))+"&document=packing"}>Packing slip</Link></div>
    </Panel>
  </>;
}

function Operation({id,operation,title,children}:{id:string;operation:string;title:string;children?:ReactNode}) {
  return <ActionDialog label={title} title={title} primary={["confirm","pack","ship","deliver","collect","settle","retry_delivery"].includes(operation)} drawer={["line_return","refund","return_received"].includes(operation)}><Form action="order_ops" section="orders" submit={title}><Hidden name="id" value={id}/><Hidden name="operation" value={operation}/>{children}<label className="ow-check ow-wide"><input name="confirm_transition" type="checkbox" value="true" required/>I confirm this event and its consequences.</label></Form></ActionDialog>;
}
function OrderDocument({order,mode}:{order:Record<string,unknown>;mode:"invoice"|"packing"}) {
  return <section className="ow-panel ow-print-document"><div className="ow-order-tools ow-no-print"><Link href={"/owner?section=orders&order="+encodeURIComponent(str(order.id))}>Back to order</Link><PrintOrder mode={mode}/></div>
    <h2>Dwellune · {mode==="invoice"?"Order statement":"Packing slip"}</h2><p>{str(order.order_reference)} · {date(order.created_at)}</p>
    <h3>Deliver to</h3><p>{str(order.recipient_name)} · {str(order.phone)}</p><p>{str(order.address_line)}, {str(order.city_name)} {str(order.postal_code)}</p>
    <div className="ow-table"><table><caption>Order items</caption><thead><tr><th scope="col">Product / variant</th><th scope="col">SKU</th><th scope="col">Quantity</th>{mode==="invoice"&&<><th scope="col">Unit price</th><th scope="col">Total</th></>}</tr></thead><tbody>{rows(order.items).map(item=><tr key={str(item.sku)}><th scope="row">{str(item.name)} · {str(item.variant)}</th><td>{str(item.sku)}</td><td>{num(item.quantity)}</td>{mode==="invoice"&&<><td>{formatPkr(num(item.unit_price_minor))}</td><td>{formatPkr(num(item.total))}</td></>}</tr>)}</tbody></table></div>
    {mode==="invoice"&&<><dl className="ow-order-summary"><div><dt>Subtotal</dt><dd>{formatPkr(num(order.subtotal_minor))}</dd></div><div><dt>Delivery</dt><dd>{formatPkr(num(order.delivery_minor))}</dd></div><div><dt>Order total</dt><dd>{formatPkr(num(order.total_minor))}</dd></div></dl><p>Payment: cash on delivery · {str(order.payment_status)}</p><p>Order statement, not a tax invoice.</p></>}
  </section>;
}

function Reconciliation({data,params}:{data:Workspace;params:WorkspaceQuery}){
  const report=data.reconciliation;
  return <div className="ar-reconcile"><p className="ar-ledger-note">Recorded cash events · Pakistan time · Outstanding COD is all-time.</p>
    <nav className="ow-period" aria-label="Reconciliation period">{[7,30,90].map(days=><Link key={days} href={"/owner?"+new URLSearchParams({section:"orders",tab:"reconciliation",days:String(days),q:params.query,filter:params.filter,sort:params.sort})} aria-current={days===params.days?"page":undefined}>{days} days</Link>)}</nav>
    {!report?<Empty message="Reconciliation unavailable. Refresh before relying on financial totals."/>:<>
      <dl className="ar-metrics ar-finance-metrics"><div><dt>Cash collected</dt><dd>{formatPkr(num(report.collected))}</dd></div><div><dt>Courier remittance</dt><dd>{formatPkr(num(report.remitted))}</dd></div><div><dt>Refunds recorded</dt><dd>{formatPkr(num(report.refunds))}</dd></div><div><dt>Unremitted gross COD</dt><dd>{formatPkr(num(report.outstanding))}</dd></div></dl>
      {num(report.undated_collections)>0&&<p className="ow-help">{num(report.undated_collections)} historical paid orders have no collection date; excluded from period collection totals.</p>}
      {rows(report.couriers).length>0&&<div className="ow-table" tabIndex={0} role="region" aria-label="Courier remittances"><table><caption>Remitted by courier</caption><thead><tr><th scope="col">Courier</th><th scope="col">Orders</th><th scope="col">Actual remitted</th></tr></thead><tbody>{rows(report.couriers).map(c=><tr key={str(c.courier)}><th scope="row">{str(c.courier)}</th><td>{num(c.orders)}</td><td>{formatPkr(num(c.remitted))}</td></tr>)}</tbody></table></div>}
    </>}
  </div>;
}
