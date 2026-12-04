import {NextRequest} from "next/server";
import {inventoryCsvCell,inventoryCsvHeader} from "@/lib/inventory-csv";
import {sessionCookie} from "../owner-session";
import {ownerRpc,ownerPrivateHeaders as headers} from "../workspace-server";
import {rows,asText as str,asNumber as num,filterFor,sortFor} from "../workspace-contract";
export const dynamic="force-dynamic";
export async function GET(request:NextRequest){
 const query=request.nextUrl.searchParams,template=query.get("mode")==="template",offset=Number(query.get("offset")??0);
 if(template&&(!Number.isSafeInteger(offset)||offset<0||offset>1000000))return new Response("Invalid page.",{status:400,headers});
 const r=await ownerRpc(request.cookies.get(sessionCookie)?.value,"owner_inventory_read",{p_query:(query.get("q")??"").trim().slice(0,100),p_filter:filterFor("inventory",query.get("filter")),p_sort:sortFor(query.get("sort")),p_offset:template?offset:0,p_export:!template});
 if(r.kind!=="loaded")return new Response(r.kind==="denied"?"Owner sign-in required.":r.kind==="invalid"?"Narrow filters and retry.":"Export unavailable.",{status:r.kind==="denied"?403:r.kind==="invalid"?400:503,headers});
 if(!r.data||typeof r.data!=="object"||Array.isArray(r.data))return new Response("Invalid data.",{status:503,headers});
 const records=rows((r.data as Record<string,unknown>).rows);
 const lines=template?[inventoryCsvHeader,...records.filter(x=>x.configured===true).map(x=>[str(x.sku),num(x.available),"","",""])]:[["SKU","Product","Variant","Status","Configured","Available","Reserved","In transit","Low threshold","Unit cost (PKR)","Known on-site value (minor PKR)","Recorded non-sellable units"],...records.map(x=>[str(x.sku),str(x.product),str(x.name),str(x.product_status),x.configured===true?"yes":"no",x.configured===true?num(x.available):"",num(x.reserved),num(x.in_transit),num(x.threshold),typeof x.unit_cost_minor==="number"?(x.unit_cost_minor/100).toFixed(2):"",str(x.value_minor),num(x.removed_unsellable)])];
 return new Response(lines.map(line=>line.map(inventoryCsvCell).join(",")).join("\r\n"),{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="'+(template?"dwellune-stock-adjustments.csv":"dwellune-stock-register.csv")+'"'}});
}
