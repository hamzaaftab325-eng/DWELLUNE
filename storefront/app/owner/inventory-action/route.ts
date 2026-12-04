import {NextRequest,NextResponse} from "next/server";
import {isSameOriginPost} from "@/lib/request-origin";
import {parseInventoryCsv,parseStockRow} from "@/lib/inventory-csv";
import {sessionCookie} from "../owner-session";
import {ownerRpc,ownerPrivateHeaders as headers,uuidPattern} from "../workspace-server";
function redirect(result:string){return new NextResponse(null,{status:303,headers:{...headers,Location:"/owner?section=inventory&result="+result}});}
async function read(request:Request){
 if(request.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded"||!request.body)return null;
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let size=0,body="";
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>128000){await reader.cancel();return null;}body+=decoder.decode(value,{stream:true});}return new URLSearchParams(body+decoder.decode());}catch{return null;}finally{reader.releaseLock();}
}
export async function POST(request:NextRequest){
 if(!isSameOriginPost(request))return new Response(null,{status:403,headers});
 const token=request.cookies.get(sessionCookie)?.value;
 if(!token)return new Response(null,{status:403,headers});
 const data=await read(request);
 if(!data||data.get("verified")!=="true")return redirect("invalid");
 const val=(name:string)=>{const entries=data.getAll(name);if(entries.length!==1)throw Error("Missing or duplicate field");return entries[0];};
 try{
  const action=val("action");val("verified");
  if(action==="adjust"||action==="bulk"){
   const id=val("request_id");if(!uuidPattern.test(id))throw Error("Invalid request");
   const rows=action==="bulk"?parseInventoryCsv(val("csv")):[parseStockRow(val("sku"),val("expected"),val("delta"),val("kind"),val("reference"))];
   const outcome=await ownerRpc(token,"owner_inventory_apply",{p_request:id,p_rows:rows,p_verified:true});
   return redirect(outcome.kind==="loaded"?"saved":outcome.kind);
  }
  if(action==="configure"){
   const id=val("id"),revision=val("revision"),threshold=val("threshold"),cost=val("cost_pkr");
   if(!uuidPattern.test(id)||!/^\d{1,15}$/.test(revision)||!Number.isSafeInteger(Number(revision))||threshold&&!/^\d{1,5}$/.test(threshold)||threshold&&Number(threshold)>10000||cost&&!/^\d{1,8}(?:\.\d{1,2})?$/.test(cost))throw Error("Invalid settings");
   const [whole,fraction=""]=cost.split("."),minor=cost?Number(whole)*100+Number(fraction.padEnd(2,"0")):null;
   if(minor!==null&&(!Number.isSafeInteger(minor)||minor>2147483647))throw Error("Invalid cost");
   const outcome=await ownerRpc(token,"owner_inventory_configure",{p_id:id,p_revision:Number(revision),p_threshold:threshold?Number(threshold):null,p_cost_minor:minor,p_verified:true});
   return redirect(outcome.kind==="loaded"?"saved":outcome.kind);
  }
 }catch{return redirect("invalid");}
 return redirect("invalid");
}
