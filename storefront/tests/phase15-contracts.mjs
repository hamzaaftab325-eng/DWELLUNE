import assert from "node:assert/strict";
import console from "node:console";
import process from "node:process";
import {URL} from "node:url";
import {readFile,writeFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import ts from "typescript";
const root=await mkdtemp(join(tmpdir(),"dw-phase15-contracts-"));
const originalFetch=globalThis.fetch;
let passed=0;
const check=(value,label)=>{assert.ok(value,label);console.log("PASS "+label);passed++;};
try{
 for(const [name,source] of [["workspace-contract","app/owner/workspace-contract.ts"],["workspace-server","app/owner/workspace-server.ts"]]){
 const code=(await readFile(new URL("../"+source,import.meta.url),"utf8")).replace('import "server-only";','').replace('import { isCheckoutEnabled } from "@/lib/checkout-config";','const isCheckoutEnabled=()=>true;').replace('import { getSupabaseOrigin } from "@/lib/supabase-origin";','const getSupabaseOrigin=()=>"http://127.0.0.1:54329";');
 await writeFile(join(root,name+".mjs"),ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
 }
 const {canonicalWorkspaceOffset}=await import(pathToFileURL(join(root,"workspace-contract.mjs")).href);
 for(const [input,total,expected] of [[50,1,0],[150,101,100],[150,100,50],[100,0,0],[51,100,50],[NaN,100,0],[-1,10,0],[1000001,500,0],[0,0,0],[50,51,50]])check(canonicalWorkspaceOffset(input,total)===expected,"canonical page "+input+" / "+total);
 const {getWorkspace}=await import(pathToFileURL(join(root,"workspace-server.mjs")).href);
 process.env.SUPABASE_PUBLISHABLE_KEY="sb_publishable_isolated_fixture";
 const calls=[],resolveCalls=[];
 globalThis.fetch=async(url,options)=>{assert.equal(url.origin,"http://127.0.0.1:54329");assert.equal(options.cache,"no-store");const rpc=url.pathname.split("/").at(-1);calls.push(rpc);return new Promise(resolve=>resolveCalls.push(()=>resolve(new globalThis.Response(JSON.stringify(rpc==="owner_analytics_report"?{summary:{net:"0"}}:rpc==="owner_order_reconciliation"?{orders:0}:rpc==="owner_notification_summary"?{pending:0}:{rows:[],total:0}),{headers:{"Content-Type":"application/json"}}))));};
 const token="fixture.session.only";
 const base={days:30,offset:0,query:"",filter:"all",sort:"default"};
 async function exercise(params,expected,label){
  calls.length=0;resolveCalls.length=0;
  const pending=getWorkspace(token,{...base,...params});
  await Promise.resolve();
  assert.deepEqual(calls,expected);
  for(const resolve of resolveCalls)resolve();
  const result=await pending;assert.equal(result.kind,"loaded");check(true,label);return result.data;
 }
 await exercise({section:"orders"},["owner_workspace"],"orders register skips reconciliation RPC");
 const finance=await exercise({section:"orders",tab:"reconciliation"},["owner_workspace","owner_order_reconciliation"],"reconciliation requests start together");
 check(finance.reconciliation.orders===0,"reconciliation zero retained");
 const settings=await exercise({section:"settings"},["owner_settings_read","owner_notification_summary"],"settings independent calls start together");
 check(settings.notification_summary.pending===0,"zero pending retained");
 const overview=await exercise({section:"overview",report:{start:"2026-12-01",end:"2026-12-07",grain:"day"}},["owner_workspace","owner_analytics_report"],"overview independent calls start together");
 check(overview.analytics.summary.net==="0","zero sales retained");
 console.log("TOTAL "+passed);
}finally{globalThis.fetch=originalFetch;delete process.env.SUPABASE_PUBLISHABLE_KEY;await rm(root,{recursive:true,force:true});}
