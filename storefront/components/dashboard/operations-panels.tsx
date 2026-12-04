import { formatPkr } from "@/lib/price";
import { asText as str, asNumber as num, type Workspace } from "@/app/owner/workspace-contract";
import { Panel, Field, TextArea, Hidden, Form, Active, Status, Empty } from "./primitives";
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
