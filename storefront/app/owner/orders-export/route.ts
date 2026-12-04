import { NextRequest } from "next/server";
import { ownerRpc, ownerPrivateHeaders as headers } from "../workspace-server";
import { sessionCookie } from "../owner-session";
import { asText as str, asNumber as num, rows, filterFor, sortFor } from "../workspace-contract";

export const dynamic="force-dynamic";
function cell(value:string|number){const s=String(value);return '"'+(/^[\s]*[=+@-]|^[\t\r\n]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';}
export async function GET(request:NextRequest){
  const query=request.nextUrl.searchParams;
  const result=await ownerRpc(request.cookies.get(sessionCookie)?.value,"owner_order_export",{p_query:(query.get("q")??"").trim().slice(0,100),p_filter:filterFor("orders",query.get("filter")),p_sort:sortFor(query.get("sort"))});
  if(result.kind!=="loaded")return new Response(result.kind==="invalid"?"Export exceeds the supported size or contains invalid filters. Narrow the filters and retry.":result.kind==="denied"?"Owner sign-in required.":"Export temporarily unavailable.",{status:result.kind==="denied"?403:result.kind==="invalid"?400:503,headers});
  if(!Array.isArray(result.data))return new Response("Invalid export response.",{status:503,headers});
  const records=rows(result.data);
  const contents=[["Order reference","Placed (UTC)","Order status","COD status","Original total (PKR)"],...records.map(o=>[str(o.order_reference),str(o.created_at),str(o.order_status),str(o.payment_status),(num(o.total_minor)/100).toFixed(2)])].map(row=>row.map(cell).join(",")).join("\r\n");
  return new Response(contents,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="dwellune-orders.csv"'}});
}
