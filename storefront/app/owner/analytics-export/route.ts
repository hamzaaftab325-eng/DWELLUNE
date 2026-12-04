import {NextRequest,NextResponse} from "next/server";
import {isSameOriginPost} from "@/lib/request-origin";
import {sessionCookie} from "../owner-session";
import {ownerRpc,ownerPrivateHeaders} from "../workspace-server";
import {reportParams,reportViews,row} from "../analytics-contract";
import {rows} from "../workspace-contract";
function cell(v:unknown){let s=typeof v==="string"||typeof v==="number"?String(v):"";if(/^[\s]*[=+\-@\t\r\n]/.test(s)&&! /^-?\d+(?:\.\d+)?$/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
export async function POST(request:NextRequest){
 const h=ownerPrivateHeaders,token=request.cookies.get(sessionCookie)?.value;
 if(!token||!isSameOriginPost(request))return new Response(null,{status:403,headers:h});
 if(request.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded"||!request.body)return new Response(null,{status:400,headers:h});
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return new Response(null,{status:413,headers:h});}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();
 const q=new URLSearchParams(raw),keys=["start","end","grain","view"];if(keys.some(k=>q.getAll(k).length!==1))return new Response(null,{status:400,headers:h});
 const p=reportParams(Object.fromEntries(q));if(p.preset!=="custom"||p.start!==q.get("start")||p.end!==q.get("end")||p.grain!==q.get("grain")||!reportViews.some(v=>v===q.get("view")))return new Response(null,{status:400,headers:h});
 const result=await ownerRpc(token,"owner_analytics_export",{p_start:p.start,p_end:p.end,p_grain:p.grain,p_view:p.view});
 if(result.kind!=="loaded")return new Response(null,{status:result.kind==="denied"?403:result.kind==="invalid"?400:503,headers:h});
 const r=row(result.data),lines:unknown[][]=[["report","metric_or_group","period","value_minor_or_count","secondary_count","tertiary_count","notes"],[p.view,"start",p.start,"","","","PKR minor units for money"],[p.view,"end",p.end,"","","","Pakistan time"]];
 const keysByView={overview:["net","orders","aov","gross_profit","delivered","cancelled","returned"],sales:["gross","discounts","net","return_credits","shipping_discounts","delivery","promotion_orders","promotion_savings","cancelled_value","rto_value"],products:["delivered_units","delivered_gross_units","returned_units","known_lines","delivered_lines","known_cost","known_profit","known_revenue","gross_profit"],customers:["customers","new_customers","returning_customers","repeat_contacts"],finance:["collected","refunds","net_cash","remitted","credit_events","known_lines","delivered_lines","known_revenue","known_cost","known_profit","gross_profit"]};
 for(const key of keysByView[p.view]){lines.push(["summary",key,"current",row(r.summary)[key],"","",""]);lines.push(["summary",key,"previous",row(r.previous)[key],"","",""]);}
 for(const [period,list] of [["current",rows(r.daily)],["previous",rows(r.previous_daily)]] as const)for(const day of list)for(const k of (p.view==="finance"?["collected","refunds","remitted","credits"]:p.view==="customers"?["new_contacts","returning_contacts"]:["net","orders","credits"]))lines.push(["trend",k,day.day,day[k],"","",period]);
 const breakdown=p.view==="sales"?["products","cities","promotions"]:p.view==="products"?["products","categories"]:p.view==="overview"?["products"]:[];
 for(const group of breakdown){lines.push(["metadata",group,p.start,row(r.group_counts)[group],"","","Top 100 by net sales"]);for(const item of rows(r[group]))lines.push([group,item.label,p.start,item.net,item.orders??item.delivered_units??item.units,item.returned_units??item.savings,""]); }
 if(p.view==="products"){for(const k of ["available","reserved","transit","low","out","known_value","unknown_cost","sell_through_proxy"])lines.push(["current_stock",k,r.as_of,row(r.stock)[k],"","","Current snapshot; proxy is not historical sell-through"]);for(const item of rows(row(r.stock).slow))lines.push(["slow_stock",item.label,r.as_of,item.available,"","",item.sku]);}
 if(p.view==="finance"){lines.push(["current_outstanding","total",r.as_of,row(r.aging).outstanding,"","","All-time"]);for(const item of rows(row(r.aging).buckets))lines.push(["aging",item.label,r.as_of,item.amount,item.orders,"",""]);}
 const csv=lines.map(l=>l.map(cell).join(",")).join("\r\n");
 return new NextResponse(csv,{headers:{...h,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="dwellune-'+p.view+'-'+p.start+'-'+p.end+'.csv"',"X-Content-Type-Options":"nosniff"}});
 }catch{return new Response(null,{status:400,headers:h});}finally{reader.releaseLock();}
}
