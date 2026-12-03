import { randomUUID } from "node:crypto";
import { formatPkr } from "@/lib/price";
import { asText as str, asNumber as num, type Row, type Workspace } from "@/app/owner/workspace-contract";
import { Panel, Field, Hidden, Form, Active, Status, Empty } from "./primitives";
export function Inventory({data}:{data:Workspace}) {
  return <>
    <Panel title="Inventory and variants" description="Only enter confirmed physical stock. Each adjustment creates an auditable movement.">
      {(data.rows??[]).map(variant=><InventoryVariant key={str(variant.id)} variant={variant}/>)}
      {!data.rows?.length&&<Empty/>}
    </Panel>
    <Panel title="Recent stock movements"><div className="ow-table" tabIndex={0} role="region" aria-label="Inventory data table"><table><thead><tr><th scope="col">SKU</th><th scope="col">Change</th><th scope="col">Balance</th><th scope="col">Date</th></tr></thead><tbody>{(data.movements??[]).map(movement=><tr key={str(movement.id)}><td>{str(movement.sku)}</td><td>{num(movement.delta)>0?"+":""}{num(movement.delta)}</td><td>{num(movement.quantity_after)}</td><td>{str(movement.created_at).slice(0,10)}</td></tr>)}</tbody></table></div>{!data.movements?.length&&<Empty message="No stock movements."/>}</Panel>
  </>;
}
function InventoryVariant({variant}:{variant:Row}) {
  return <details className="ow-record"><summary>{str(variant.product)} · {str(variant.sku)} <Status value={num(variant.quantity)+" in stock"}/></summary>
    <p>{formatPkr(num(variant.price_minor))}</p>
    <Form action="inventory_adjust" section="inventory" submit="Adjust stock"><Hidden name="id" value={str(variant.id)}/><Hidden name="movement_id" value={randomUUID()}/><Field name="delta" label="Quantity change (negative to remove)" type="number" step="1"/></Form>
    <Form action="variant_edit" section="inventory"><Hidden name="id" value={str(variant.id)}/><Field name="name" label="Variant name" value={str(variant.name)}/><Field name="price_pkr" label="Selling price (PKR)" type="number" value={num(variant.price_minor)/100} min={0.01} step="0.01"/><Active value={variant.is_active===true}/></Form>
  </details>;
}
