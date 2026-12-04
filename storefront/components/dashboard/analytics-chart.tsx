"use client";
import {useId,useState,type PointerEvent} from "react";
import {analyticsMoney,count,dateLabel,amount} from "@/app/owner/analytics-contract";
import type {Row} from "@/app/owner/workspace-contract";
type Series={key:string;label:string;money:boolean};
export function AnalyticsChart({daily,previous,series,grain}:{daily:Row[];previous:Row[];series:Series[];grain:string}){
 const [selected,setSelected]=useState(-1),[metric,setMetric]=useState(series[0].key),[hovered,setHovered]=useState<number|null>(null);
 const id=useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const primary=series.find(s=>s.key===metric)??series[0],data=daily.map(r=>Number(r[primary.key]??0)),prior=previous.map(r=>Number(r[primary.key]??0));
 const comparison=grain==="day"&&prior.length===data.length,all=[0,...data,...(comparison?prior:[])],lo=Math.min(...all),hi=Math.max(...all),hasValues=all.some(n=>n!==0);
 const range=Math.max(1,hi-lo),x=(i:number)=>((i+.5)*1000/Math.max(1,data.length)),y=(v:number)=>174-(v-lo)/range*168;
 const line=(v:number[])=>v.map((n,i)=>(i?"L":"M")+x(i)+" "+y(n)).join(" ");
 const pick=(e:PointerEvent<SVGSVGElement>)=>{const box=e.currentTarget.getBoundingClientRect();return Math.max(0,Math.min(data.length-1,Math.floor((e.clientX-box.left)/box.width*data.length)));};
 const active=hovered??(selected>=0&&selected<daily.length?selected:daily.length-1);
 const fmt=(v:unknown)=>primary.money?analyticsMoney(v):count(v),periodTotal=daily.reduce((sum,d)=>sum+(amount(d[primary.key])??BigInt(0)),BigInt(0));
 const compact=new Intl.NumberFormat("en-PK",{notation:"compact",maximumFractionDigits:1});
 const axisValue=(n:number)=>compact.format(primary.money?n/100:n);
 return <div className="an-chart"><div className="an-chart-heading"><div className="an-chart-total"><small>{primary.label} · period total</small><strong>{fmt(periodTotal)}</strong></div>{series.length>1&&<div className="an-chart-switch"><label className="ow-field"><span>Chart metric</span><select value={metric} onChange={e=>{setMetric(e.target.value);setHovered(null);}}>{series.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select></label></div>}</div>
 <div className="an-chart-canvas"><div className="an-y-axis" aria-hidden="true">{hasValues?<><span>{axisValue(hi)}</span><span>{primary.money||Number.isInteger((hi+lo)/2)?axisValue((hi+lo)/2):""}</span><span>{axisValue(lo)}</span></>:<><span/><span/><span>0</span></>}</div><div className="an-plot-body"><svg className="an-plot" viewBox="0 0 1000 180" preserveAspectRatio="none" role="img" aria-label={primary.label+(hasValues?" trend":" — zero for this period")} onPointerMove={e=>{if(hasValues&&(e.pointerType==="mouse"||e.pointerType==="pen"))setHovered(pick(e));}} onPointerLeave={()=>setHovered(null)} onPointerUp={e=>{if(hasValues){setSelected(pick(e));setHovered(null);}}}>
 <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".22"/><stop offset="100%" stopColor="currentColor" stopOpacity=".01"/></linearGradient></defs>
 {[6,90,174].map(v=><line key={v} className="an-gridline" x1="0" x2="1000" y1={v} y2={v}/>)}
 {hasValues&&data.length>0?<><path d={line(data)+" L "+x(data.length-1)+" "+y(0)+" L "+x(0)+" "+y(0)+" Z"} fill={"url(#"+id+")"}/>{comparison&&<path d={line(prior)} className="an-prior" fill="none"/>}<path d={line(data)} className="an-line" fill="none"/>{active>=0&&<><line className="an-guide" x1={x(active)} x2={x(active)} y1="6" y2="174"/><path className="an-marker" d={"M "+x(active)+" "+(y(data[active])-5)+" v 10"}/></>}</>:<line className="an-zero-line" x1="0" x2="1000" y1="174" y2="174"/>}
 </svg>{!hasValues&&<div className="an-plot-message"><strong>No activity in this period</strong><small>Actual values will appear when recorded.</small></div>}<div className="an-x-axis"><span>{daily.length?dateLabel(String(daily[0].day)):""}</span>{daily.length>2&&<span>{dateLabel(String(daily[Math.floor(daily.length/2)].day))}</span>}<span>{daily.length>1?dateLabel(String(daily[daily.length-1].day)):""}</span></div></div></div>
 <div className="an-legend"><span><i/>{primary.label}</span>{comparison&&<span><i className="an-dashed"/>Previous period</span>}</div>
 {hasValues&&daily.length>0&&<div className="an-chart-control"><label className="ow-field"><span>Inspect {grain==="day"?"day":grain}</span><select value={selected>=0&&selected<daily.length?selected:daily.length-1} onChange={e=>{setHovered(null);setSelected(Number(e.target.value));}}>{daily.map((d,i)=><option value={i} key={String(d.day)}>{dateLabel(String(d.day))}</option>)}</select></label><div className="an-chart-value" aria-live={hovered===null?"polite":"off"}><small>{primary.label} · {dateLabel(String(daily[active]?.day))}</small><strong>{fmt(daily[active]?.[primary.key])}</strong>{comparison&&<small>Previous: {fmt(previous[active]?.[primary.key])}</small>}</div></div>}
 <details className="an-table-details"><summary>View reporting data</summary><div className="ow-table" role="region" aria-label="Trend data" tabIndex={0}><table><thead><tr><th scope="col">Period starting</th>{series.map(s=><th scope="col" key={s.key}>{s.label}</th>)}</tr></thead><tbody>{daily.map(d=><tr key={String(d.day)}><th scope="row">{dateLabel(String(d.day))}</th>{series.map(s=><td key={s.key}>{s.money?analyticsMoney(d[s.key]):count(d[s.key])}</td>)}</tr>)}</tbody></table></div></details>
 </div>;
}
