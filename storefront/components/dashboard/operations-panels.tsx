import { formatPkr } from "@/lib/price";
import { asText as str, asNumber as num, rows, type Workspace } from "@/app/owner/workspace-contract";
import { Panel, Field, TextArea, Hidden, Form, Active, Status, Empty } from "./primitives";
const pakistanDate = new Intl.DateTimeFormat("en-PK",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Karachi"});
function date(value:unknown){const parsed=new Date(str(value));return Number.isNaN(parsed.getTime())?"—":pakistanDate.format(parsed);}
const transitions:Record<string,string[]>={placed:["confirmed","cancelled"],confirmed:["shipped","cancelled"],shipped:["delivered"],delivered:["paid"]};
export function Orders({data}:{data:Workspace}) {
  return <Panel title="Orders" description="Review actual orders, delivery details and cash-on-delivery settlement.">
    {(data.rows??[]).map(order=>{
      const status=str(order.order_status);
      const options=(transitions[status]??[]).filter(value=>value!=="paid"||order.payment_status==="unpaid");
      return <details className="ow-record" key={str(order.id)}><summary>{str(order.order_reference)} · {formatPkr(num(order.total_minor))}<Status value={status}/></summary>
        <p>{date(order.created_at)} · <Status value={str(order.payment_status)}/></p>
        <p>{str(order.recipient_name)} · {str(order.phone)}</p>
        <p>{str(order.address_line)}, {str(order.city_name)} {str(order.postal_code)}</p>
        <ul className="ow-list">{rows(order.items).map(item=><li key={str(item.sku)}><span>{str(item.name)} · {str(item.variant)} × {num(item.quantity)}</span><strong>{formatPkr(num(item.total))}</strong></li>)}</ul>
        {options.length>0&&<Form action="order_transition" section="orders" submit="Apply order update"><Hidden name="id" value={str(order.id)}/><label className="ow-field"><span>Next state</span><select name="next" required defaultValue=""><option value="" disabled>Select an action</option>{options.map(option=><option key={option}>{option}</option>)}</select></label><p className="ow-help">Cancellation restores reserved stock. Only delivered orders can be marked paid.</p></Form>}
      </details>;
    })}{!data.rows?.length&&<Empty message="No matching orders. Actual orders will appear after checkout is used."/>}
  </Panel>;
}
export function Customers({data}:{data:Workspace}) {
  return <Panel title="Customer CRM" description={`Guest COD contacts are grouped by normalized phone number. Registered accounts: ${num(data.registered_total)}.`}>
    {(data.rows??[]).map(customer=><details className="ow-record" key={str(customer.phone)}><summary>{str(customer.name)} · {str(customer.phone)}<Status value={num(customer.orders)+" orders"}/></summary>
      <p>Paid total: {formatPkr(num(customer.paid))} · Latest order: {date(customer.last_order)}</p>
      <p>Latest delivery address: {str(customer.address_line)}, {str(customer.city_name)} {str(customer.postal_code)}</p>
      <Form action="customer_note" section="customers" submit="Save private note" secondary><Hidden name="phone" value={str(customer.phone)}/><TextArea name="note" label="Owner-only customer note" value={str(customer.note)} maxLength={2000}/></Form>
      <div className="ow-table" tabIndex={0} role="region" aria-label="Operations data table"><table><caption>Recent order history (latest 20)</caption><thead><tr><th scope="col">Reference</th><th scope="col">Date</th><th scope="col">Status</th><th scope="col">Total</th></tr></thead><tbody>{rows(customer.history).map(order=><tr key={str(order.order_reference)}><td>{str(order.order_reference)}</td><td>{date(order.created_at)}</td><td><Status value={str(order.order_status)}/></td><td>{formatPkr(num(order.total_minor))}</td></tr>)}</tbody></table></div>
    </details>)}{!data.rows?.length&&<Empty message="No matching ordering customers."/>}
  </Panel>;
}
export function Delivery({data}:{data:Workspace}) {
  return <>
    <Panel title="New delivery city" description="Set rates only after confirming the courier and delivery coverage. New cities are inactive by default.">
      <Form action="delivery_create" section="delivery" submit="Add city"><Field name="city_name" label="City name"/><Field name="city_slug" label="City slug" maxLength={100}/><Field name="fee_pkr" label="Delivery fee (PKR)" type="number" min={0} step="0.01"/><Active value={false}/></Form>
    </Panel>
    <Panel title="Delivery coverage">
      {(data.rows??[]).map(city=><details className="ow-record" key={str(city.id)}><summary>{str(city.city_name)} · {formatPkr(num(city.fee_minor))}<Status value={city.is_active?"active":"inactive"}/></summary><Form action="delivery_edit" section="delivery"><Hidden name="id" value={str(city.id)}/><Field name="city_name" label="City name" value={str(city.city_name)}/><Field name="fee_pkr" label="Delivery fee (PKR)" value={num(city.fee_minor)/100} type="number" min={0} step="0.01"/><Active value={city.is_active===true}/></Form></details>)}
      {!data.rows?.length&&<Empty message="No delivery rates configured."/>}
    </Panel>
  </>;
}
export function Settings({data}:{data:Workspace}) {
  return <><Panel title="Store configuration"><dl className="ow-facts"><div><dt>Market</dt><dd>Pakistan</dd></div><div><dt>Currency</dt><dd>PKR</dd></div><div><dt>Payment method</dt><dd>Cash on delivery</dd></div><div><dt>Active delivery cities</dt><dd>{num(data.delivery_cities)}</dd></div><div><dt>Owner session</dt><dd>15 minutes</dd></div></dl><p>Checkout activation is controlled by deployment configuration, independently of these preferences.</p></Panel>
    <Panel title="Owner preferences" description="These settings are private and affect the owner workspace."><Form action="settings_save" section="settings"><Field name="threshold" label="Low-stock threshold (units)" type="number" min={0} step="1" value={num(data.threshold)}/><TextArea name="fulfillment_note" label="Internal fulfillment instructions" value={str(data.fulfillment_note)} maxLength={2000}/></Form></Panel></>;
}
