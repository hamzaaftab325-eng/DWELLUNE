import { NextRequest, NextResponse } from "next/server";
import { isSameOriginPost } from "@/lib/request-origin";
import { sessionCookie } from "../owner-session";
import { ownerRpc, ownerPrivateHeaders as headers } from "../workspace-server";
import { getSection } from "../workspace-contract";

const actions = new Set([
  "category_create", "category_edit", "product_create", "product_import", "product_edit", "product_status",
  "variant_create", "variant_edit", "inventory_adjust", "media_alt", "delivery_create",
  "delivery_edit", "customer_note", "settings_save", "order_transition",
]);
const fields = new Set([
  "id","name","slug","category_id","description","seo_title","seo_description","specifications",
  "status","verified","product_id","sku","price_minor","is_active","delta","movement_id",
  "city_slug","city_name","fee_minor","price_pkr","fee_pkr","manifest","next","alt_text","phone","note","threshold","fulfillment_note",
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
function importManifest(value:unknown,categoryId:unknown) {
  if(typeof value!=="string"||typeof categoryId!=="string")return null;
  try{
    const source:unknown=JSON.parse(value);
    if(!source||typeof source!=="object"||Array.isArray(source))return null;
    const record=source as Record<string,unknown>;
    const allowed=new Set(["name","slug","description","seo_title","seo_description","specifications"]);
    if(Object.keys(record).some(key=>!allowed.has(key)))return null;
    if(typeof record.name!=="string"||!record.name.trim()||record.name.length>200||
      typeof record.slug!=="string"||! /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(record.slug)||record.slug.length>100)return null;
    for(const field of ["description","seo_title","seo_description"]){
      if(record[field]!==undefined&&(typeof record[field]!=="string"||String(record[field]).length>(field==="description"?5000:field==="seo_title"?120:320)))return null;
    }
    const specs=record.specifications??{};
    if(!specs||typeof specs!=="object"||Array.isArray(specs)||Object.values(specs).some(v=>typeof v!=="string"))return null;
    return {...record,name:record.name.trim(),category_id:categoryId,specifications:specs};
  }catch{return null;}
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
  let rpcAction=action;
  let payload=data;
  if(action==="product_import"){
    const imported=importManifest(data.manifest,data.category_id);
    if(!imported)return new Response(null,{status:400,headers});
    rpcAction="product_create";
    payload=imported;
  }
  for(const [source,target] of [["price_pkr","price_minor"],["fee_pkr","fee_minor"]] as const){
    if(Object.hasOwn(payload,source)){
      const amount=minorUnits(payload[source]);
      if(amount===null||source==="price_pkr"&&amount===0)return new Response(null,{status:400,headers});
      payload[target]=amount;
      delete payload[source];
    }
  }
  const token = request.cookies.get(sessionCookie)?.value;
  const result = action === "order_transition"
    ? await ownerRpc(token,"owner_order_transition",{p_id:data.id,p_next:data.next})
    : await ownerRpc(token,"owner_catalog_action",{p_action:rpcAction,p_data:payload});
  const section = getSection(form.get("section"));
  return new NextResponse(null,{status:303,headers:{...headers,Location:"/owner?section="+section+"&result="+(result.kind==="loaded"?"saved":result.kind)}});
}
