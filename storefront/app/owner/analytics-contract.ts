import type {WorkspaceQuery,Row} from "./workspace-contract";
export type ReportParams=NonNullable<WorkspaceQuery["report"]>;
export const reportViews=["overview","sales","products","customers","finance"] as const;
const dayMs=86400000;
export function localToday(){return new Date(Date.now()+5*3600000).toISOString().slice(0,10);}
function dateValue(v:unknown){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;const d=new Date(v+"T00:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v?d:null;}
export function reportParams(q:Record<string,unknown>,overrideDays?:number):ReportParams{
 const today=localToday(),end=new Date(today+"T00:00:00Z"),days=overrideDays??Number(q.days),customStart=dateValue(q.start),customEnd=dateValue(q.end);
 const validCustom=!overrideDays&&customStart&&customEnd&&+customEnd>=+customStart&&+customEnd<=+end&&(+customEnd-+customStart)/dayMs<=365;
 const span=!overrideDays&&(q.start!==undefined||q.end!==undefined)&&!validCustom?30:[1,7,30,90].includes(days)?days:30;
 return {start:validCustom?String(q.start):new Date(+end-(span-1)*dayMs).toISOString().slice(0,10),end:validCustom?String(q.end):today,preset:validCustom?"custom":String(span),invalidRange:!overrideDays&&(q.start!==undefined||q.end!==undefined)&&!validCustom,grain:q.grain==="week"||q.grain==="month"?q.grain:"day",view:reportViews.find(v=>v===q.view)??"overview"};
}
export function reportHref(p:ReportParams,patch:Partial<ReportParams>={}){
 const v={...p,...patch},q=new URLSearchParams({section:"analytics",view:v.view,grain:v.grain});
 if(v.preset==="custom"){q.set("start",v.start);q.set("end",v.end);}else q.set("days",v.preset);
 return "/owner?"+q;
}
export function row(value:unknown):Row{return value&&typeof value==="object"&&!Array.isArray(value)?value as Row:{};}
export function amount(value:unknown):bigint|null{if(typeof value==="bigint")return value;if(typeof value==="number"&&Number.isSafeInteger(value))return BigInt(value);if(typeof value==="string"&&/^-?\d+$/.test(value))return BigInt(value);return null;}
export function analyticsMoney(value:unknown){const n=amount(value);if(n===null)return "—";const a=n<BigInt(0)?-n:n;return (n<BigInt(0)?"−":"")+"PKR "+(a/BigInt(100)).toLocaleString("en-PK")+(a%BigInt(100)?"."+String(a%BigInt(100)).padStart(2,"0"):"");}
export function count(value:unknown){const n=amount(value);return n===null?"—":n.toLocaleString("en-PK");}
export function percentage(n:unknown,d:unknown){const a=amount(n),b=amount(d);return a===null||b===null||b<=BigInt(0)?"—":(Number(a*BigInt(1000)/b)/10).toFixed(1)+"%";}
export function compare(n:unknown,p:unknown){const a=amount(n),b=amount(p);if(a===null||b===null||b<=BigInt(0))return "N/A";const x=Number((a-b)*BigInt(1000)/b)/10;return (x>0?"+":"")+x.toFixed(1)+"%";}
export function dateLabel(v:string){return new Intl.DateTimeFormat("en-PK",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(v+"T00:00:00Z"));}
