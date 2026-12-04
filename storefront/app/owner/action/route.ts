import { NextRequest, NextResponse } from "next/server";
import { isSameOriginPost } from "@/lib/request-origin";
import { sessionCookie } from "../owner-session";
import { ownerRpc, ownerPrivateHeaders as headers, uuidPattern } from "../workspace-server";
import { getSection } from "../workspace-contract";

const actions = new Set([
  "category_create", "category_edit", "product_create", "product_edit", "product_status",
  "variant_create", "variant_edit", "inventory_adjust", "media_alt", "delivery_create",
  "delivery_edit", "customer_note", "settings_save", "order_transition", "order_ops", "order_bulk_confirm",
]);
const fields = new Set([
  "id","name","slug","category_id","description","seo_title","seo_description","specifications",
  "status","verified","product_id","sku","price_minor","is_active","delta","movement_id",
  "city_slug","city_name","fee_minor","price_pkr","fee_pkr","next","alt_text","phone","note","threshold","fulfillment_note",
]);
async function readForm(request: Request) {
  if (!request.body || request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", {fatal:true});
  let size = 0;
  let body = "";
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32000) { await reader.cancel(); return null; }
      body += decoder.decode(value, {stream:true});
    }
    return new URLSearchParams(body + decoder.decode());
  } catch { return null; }
  finally { reader.releaseLock(); }
}

function minorUnits(value: unknown) {
  if (typeof value !== "string" || !/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole,fraction=""]=value.split(".");
  const amount=Number(whole)*100+Number(fraction.padEnd(2,"0"));
  return Number.isSafeInteger(amount)&&amount<=2147483647?amount:null;
}
export async function POST(request: NextRequest) {
  if (!isSameOriginPost(request)) return new Response(null,{status:403,headers});
  const form = await readForm(request);
  const action = form?.get("action") ?? "";
  if (!form || !actions.has(action)) return new Response(null,{status:400,headers});
  const data: Record<string, unknown> = {};
  for (const [key,value] of form) {
    if (!fields.has(key)) continue;
    if (Object.hasOwn(data,key) || value.length > 12000) return new Response(null,{status:400,headers});
    if (key === "specifications") {
      try {
        const parsed: unknown = JSON.parse(value.trim() || "{}");
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || Object.values(parsed).some(item=>typeof item!=="string")) return new Response(null,{status:400,headers});
        data[key] = parsed;
      } catch { return new Response(null,{status:400,headers}); }
    } else data[key] = value.trim();
  }
  const payload=data;
  for(const [source,target] of [["price_pkr","price_minor"],["fee_pkr","fee_minor"]] as const){
    if(Object.hasOwn(payload,source)){
      const amount=minorUnits(payload[source]);
      if(amount===null||source==="price_pkr"&&amount===0)return new Response(null,{status:400,headers});
      payload[target]=amount;
      delete payload[source];
    }
  }
  const orderReturn=form.get("return_order");
  if(action==="order_transition"&&orderReturn!==null&&(orderReturn!==data.id||!uuidPattern.test(orderReturn)||form.get("confirm_transition")!=="true"))return new Response(null,{status:400,headers});
  const token = request.cookies.get(sessionCookie)?.value;
  if(action==="order_bulk_confirm"){
    const ids=form.getAll("order_id");
    if(ids.length<1||ids.length>50||new Set(ids).size!==ids.length||ids.some(id=>!uuidPattern.test(id))||form.get("confirm_transition")!=="true")return new Response(null,{status:400,headers});
    const bulk=await ownerRpc(token,"owner_order_bulk_confirm",{p_ids:ids,p_verified:true});
    return new NextResponse(null,{status:303,headers:{...headers,Location:"/owner?section=orders&result="+(bulk.kind==="loaded"?"saved":bulk.kind)}});
  }
  if(action==="order_ops"){
    const id=form.get("id"),operation=form.get("operation");
    if(!id||!uuidPattern.test(id)||!operation||!["confirm","cancel","pack","ship","delivery_failed","retry_delivery","deliver","collect","settle","return_received","line_return","refund","note"].includes(operation)||form.get("confirm_transition")!=="true")return new Response(null,{status:400,headers});
    const amount=operation==="settle"?minorUnits(form.get("settlement_pkr")):null;
    if(operation==="settle"&&amount===null)return new Response(null,{status:400,headers});
    const requestId=form.get("request_id");
    const refundAmount=operation==="refund"?minorUnits(form.get("refund_pkr")):null;
    if((operation==="line_return"||operation==="refund")&&(!requestId||!uuidPattern.test(requestId)))return new Response(null,{status:400,headers});
    if(operation==="refund"&&(!refundAmount||refundAmount<=0))return new Response(null,{status:400,headers});
    if(operation==="line_return"&&(!uuidPattern.test(form.get("variant_id")??"")||!/^\d{1,2}$/.test(form.get("quantity")??"")||!/^\d{1,2}$/.test(form.get("restock_quantity")??"")))return new Response(null,{status:400,headers});
    const outcome=await ownerRpc(token,"owner_order_ops_mutate",{p_id:id,p_action:operation,p_data:{verified:true,request_id:requestId,variant_id:form.get("variant_id"),quantity:form.get("quantity"),restock_quantity:form.get("restock_quantity"),refund_minor:refundAmount,refund_reference:form.get("refund_reference"),courier:form.get("courier")??"",tracking:form.get("tracking")??"",reason:form.get("reason")??"",settlement_reference:form.get("settlement_reference")??"",settlement_minor:amount,restock:form.get("restock")??""}});
    return new NextResponse(null,{status:303,headers:{...headers,Location:"/owner?section=orders&order="+encodeURIComponent(id)+"&result="+(outcome.kind==="loaded"?"saved":outcome.kind)}});
  }
  const result = action === "order_transition"
    ? await ownerRpc(token,"owner_order_transition",{p_id:data.id,p_next:data.next})
    : await ownerRpc(token,"owner_catalog_action",{p_action:action,p_data:payload});
  const section = getSection(form.get("section"));
  const returnTo=action==="order_transition"&&orderReturn!==null?"/owner?section=orders&order="+encodeURIComponent(orderReturn):"/owner?section="+section;
  return new NextResponse(null,{status:303,headers:{...headers,Location:returnTo+"&result="+(result.kind==="loaded"?"saved":result.kind)}});
}
