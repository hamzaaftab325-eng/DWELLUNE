import { formatPkr } from "@/lib/price";
import { asText as str, asNumber as num, type Workspace } from "@/app/owner/workspace-contract";
import { Panel, Field, Hidden, Form, Active, Status, Empty } from "./primitives";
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
export { Settings } from "./settings";
