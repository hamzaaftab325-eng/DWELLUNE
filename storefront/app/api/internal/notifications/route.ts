import {timingSafeEqual} from "node:crypto";
import {processNotifications} from "@/lib/notification-worker";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"};
export async function GET(request:Request){
  const secret=process.env.CRON_SECRET?.trim(),provided=request.headers.get("authorization");
  if(!secret||secret.length<32||!provided)return new Response(null,{status:403,headers});
  const a=Buffer.from("Bearer "+secret),b=Buffer.from(provided);
  if(a.length!==b.length||!timingSafeEqual(a,b))return new Response(null,{status:403,headers});
  const result=await processNotifications();
  return Response.json(result,{headers,status:result.status==="unavailable"||result.status==="not_configured"?503:200});
}
