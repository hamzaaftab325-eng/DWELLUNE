import "server-only";
import { checkOwner, ownerConnection, ownerRpc, uuidPattern } from "./workspace-server";
import type { Row, Workspace } from "./workspace-contract";

type Result = {kind:"loaded";data:Workspace}|{kind:"denied"|"invalid"|"unavailable"};

async function readRows(connection:NonNullable<ReturnType<typeof ownerConnection>>, table:"orders"|"order_items", fields:string, key:"id"|"order_id", id:string):Promise<Row[]> {
  const url=new URL("/rest/v1/"+table,connection.origin);
  url.searchParams.set("select",fields);
  url.searchParams.set(key,"eq."+id);
  if(table==="order_items")url.searchParams.set("order","sku.asc,variant_id.asc");
  const response=await fetch(url,{headers:{...connection.headers,Accept:"application/json"},cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(12000)});
  if(!response.ok){await response.body?.cancel();throw Error("Order read failed");}
  const data:unknown=await response.json();
  if(!Array.isArray(data)||data.some(row=>!row||typeof row!=="object"||Array.isArray(row)))throw Error("Invalid order response");
  return data as Row[];
}

export async function getOrderDetail(token:string|undefined,id:string):Promise<Result> {
  const access=await checkOwner(token);
  if(access.kind!=="loaded")return access;
  if(!uuidPattern.test(id))return {kind:"loaded",data:{rows:[]}};
  const connection=ownerConnection(token);
  if(!connection)return {kind:"unavailable"};
  try {
    const order=await readRows(connection,"orders","id,order_reference,recipient_name,phone,address_line,city_name,postal_code,currency,subtotal_minor,delivery_minor,total_minor,merchandise_discount_minor,shipping_discount_minor,promotion_label,inclusive_tax_minor,payment_method,payment_status,order_status,created_at","id",id);
    if(order.length!==1)return {kind:"loaded",data:{rows:[]}};
    const items=await readRows(connection,"order_items","variant_id,sku,product_name,variant_name,quantity,unit_price_minor,line_total_minor,discount_minor","order_id",id);
    const operations=await ownerRpc(token,"owner_order_ops_read",{p_id:id});
    if(operations.kind!=="loaded"||!operations.data||typeof operations.data!=="object"||Array.isArray(operations.data))return {kind:"unavailable"};
    return {kind:"loaded",data:{rows:[{...order[0],...operations.data,items:items.map(item=>({variant_id:item.variant_id,sku:item.sku,name:item.product_name,variant:item.variant_name,quantity:item.quantity,unit_price_minor:item.unit_price_minor,total:item.line_total_minor,discount_minor:item.discount_minor}))}]}};
  } catch {return {kind:"unavailable"};}
}
