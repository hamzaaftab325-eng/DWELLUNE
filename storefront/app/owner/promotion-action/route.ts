import {NextRequest,NextResponse} from "next/server";
import {isSameOriginPost} from "@/lib/request-origin";
import {sessionCookie} from "../owner-session";
import {ownerRpc,ownerPrivateHeaders as headers,uuidPattern} from "../workspace-server";
const redirect=(result:string)=>new NextResponse(null,{status:303,headers:{...headers,Location:"/owner?section=discounts&result="+result}});
function integer(v:string,max:number,min=0){if(!/^\d{1,13}$/.test(v))throw Error("Invalid integer");const n=Number(v);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error("Invalid integer");return n;}
function minor(v:string,max:number){if(!/^\d{1,11}(?:\.\d{1,2})?$/.test(v))throw Error("Invalid price");const [whole,fraction=""]=v.split("."),n=Number(whole)*100+Number(fraction.padEnd(2,"0"));if(!Number.isSafeInteger(n)||n<0||n>max)throw Error("Invalid price");return n;}
function pkt(v:string){if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))throw Error("Invalid date");const d=new Date(v+":00+05:00");if(!Number.isFinite(d.getTime())||new Date(d.getTime()+5*3600000).toISOString().slice(0,16)!==v)throw Error("Invalid date");return d.toISOString();}
export async function POST(request:NextRequest){
 if(!isSameOriginPost(request))return new Response(null,{status:403,headers});
 const token=request.cookies.get(sessionCookie)?.value;if(!token)return new Response(null,{status:403,headers});
 if(request.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded"||!request.body)return redirect("promotion_invalid");
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let bytes=0,body="";
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>24000){await reader.cancel();return redirect("promotion_invalid");}body+=decoder.decode(value,{stream:true});}
 const data=new URLSearchParams(body+decoder.decode());const val=(name:string)=>{const v=data.getAll(name);if(v.length!==1)throw Error("Missing or duplicate field");return v[0].trim();};
 const id=val("id"),revision=integer(val("revision"),Number.MAX_SAFE_INTEGER),title=val("title"),method=val("method"),kind=val("kind"),scope=val("scope"),enabled=val("enabled"),code=val("code").toUpperCase(),targets=data.getAll("targets");
 if(val("verified")!=="true"||!uuidPattern.test(id)||title.length<2||title.length>100||!["code","automatic"].includes(method)||!["percentage","fixed","shipping"].includes(kind)||!["all","products","categories"].includes(scope)||!["true","false"].includes(enabled)||method==="code"&&!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)||method==="automatic"&&code||targets.length>100||targets.some(x=>!uuidPattern.test(x))||new Set(targets).size!==targets.length||(scope==="all"?targets.length!==0:targets.length===0))return redirect("promotion_invalid");
 const amount=kind==="percentage"?integer(val("amount"),99,1):kind==="fixed"?minor(val("amount"),2147483647):0;if(kind==="fixed"&&!amount)return redirect("promotion_invalid");
 const minimum=val("minimum"),quantity=val("quantity"),limit=val("limit"),per=val("per_phone"),starts=pkt(val("starts")),end=val("ends"),ends=end?pkt(end):null;
 if(ends&&ends<=starts)return redirect("promotion_invalid");
 const result=await ownerRpc(token,"owner_promotion_save",{p_id:id,p_revision:revision,p_data:{title,method,code:method==="code"?code:null,kind,amount,scope,targets,min_minor:minimum?minor(minimum,1000000000000):0,min_quantity:quantity?integer(quantity,600):0,max_uses:limit?integer(limit,1000000,1):null,per_phone:per?integer(per,1000000,1):null,starts_at:starts,ends_at:ends,enabled:enabled==="true"}});
 return redirect(result.kind==="loaded"?"saved":result.kind==="invalid"?"promotion_invalid":result.kind);
 }catch{return redirect("promotion_invalid");}finally{reader.releaseLock();}
}
