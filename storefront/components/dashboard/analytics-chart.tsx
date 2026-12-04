"use client";
import {useEffect,useId,useRef,useState,type PointerEvent} from "react";
import {analyticsMoney,count,dateLabel,amount} from "@/app/owner/analytics-contract";
import type {Row} from "@/app/owner/workspace-contract";
type Series={key:string;label:string;money:boolean};
export function AnalyticsChart({daily,previous,series,grain}:{daily:Row[];previous:Row[];series:Series[];grain:string}){
 const [selected,setSelected]=useState(-1);
 const [metric,setMetric]=useState(series[0].key);
 const [hovered,setHovered]=useState<number|null>(null);
 const [width,setWidth]=useState(640);
 const frame=useRef<HTMLDivElement>(null);
 useEffect(()=>{const node=frame.current;if(!node)return;const update=()=>{const w=Math.round(node.getBoundingClientRect().width);if(w>0)setWidth(Math.max(220,w));};update();const observer=new ResizeObserver(update);observer.observe(node);return()=>observer.disconnect();},[]);
 const id=useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const values=(rows:Row[],key:string)=>rows.map(r=>Number(r[key]??0));
 const primary=series.find(s=>s.key===metric)??series[0],data=values(daily,primary.key),prior=values(previous,primary.key);
 const comparison=grain==="day"&&prior.length===data.length;
 const all=[0,...data,...(comparison?prior:[])],lo=Math.min(...all),hi=Math.max(...all),range=Math.max(1,hi-lo);
 const ticks=primary.money?[0,.25,.5,.75,1].map(f=>lo+range*f):Array.from(new Set([lo,Math.round(lo+range*.25),Math.round(lo+range*.5),Math.round(lo+range*.75),hi]));
 const left=48,right=width-12;
 const x=(i:number)=>left+(i+.5)*(right-left)/Math.max(1,data.length),y=(v:number)=>178-(v-lo)/range*144;
 const pick=(event:PointerEvent<SVGSVGElement>)=>{const box=event.currentTarget.getBoundingClientRect();return Math.max(0,Math.min(data.length-1,Math.floor(((event.clientX-box.left)*width/box.width-left)/(right-left)*data.length)));};
 const line=(v:number[])=>v.map((n,i)=>(i?"L":"M")+x(i)+" "+y(n)).join(" ");
 const area=data.length?line(data)+" L "+x(data.length-1)+" "+y(0)+" L "+x(0)+" "+y(0)+" Z":"";
 const fmt=(v:unknown)=>primary.money?analyticsMoney(v):count(v);
 const periodTotal=daily.reduce((sum,d)=>sum+(amount(d[primary.key])??BigInt(0)),BigInt(0));
 const active=hovered??(selected>=0&&selected<daily.length?selected:daily.length-1);
 const hasValues=all.some(n=>n!==0);
 const compact=new Intl.NumberFormat("en-PK",{notation:"compact",maximumFractionDigits:1});
 return <div className="an-chart" ref={frame}><div className="an-chart-heading"><div className="an-chart-total"><small>{primary.label} · period total</small><strong>{fmt(periodTotal)}</strong></div>{series.length>1&&<div className="an-chart-switch"><label className="ow-field"><span>Chart metric</span><select value={metric} onChange={e=>{setMetric(e.target.value);setHovered(null);}}>{series.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select></label></div>}</div>
 {hasValues?<><div className="an-plot-frame"><svg className="an-plot" viewBox={"0 0 "+width+" 214"} role="img" aria-label={primary.label+" trend; detailed values below"} onPointerMove={e=>{if(e.pointerType==="mouse"||e.pointerType==="pen")setHovered(pick(e));}} onPointerLeave={()=>setHovered(null)} onPointerUp={e=>{setSelected(pick(e));setHovered(null);}}>
 <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".12"/><stop offset="100%" stopColor="currentColor" stopOpacity=".015"/></linearGradient></defs>
 {ticks.map(n=>{return <g key={n}><line className="an-gridline" x1={left} x2={right} y1={y(n)} y2={y(n)}/><text className="an-axis" x={left-7} y={y(n)+4} textAnchor="end">{compact.format(primary.money?n/100:n)}</text></g>})}
 <path d={area} fill={"url(#"+id+")"} className="an-area"/>{comparison&&<path d={line(prior)} className="an-prior" fill="none"/>}<path d={line(data)} className="an-line" fill="none"/>{data.length===1&&<circle className="an-point" cx={x(0)} cy={y(data[0])} r="4"/>}
 {active>=0&&<><line className="an-guide" x1={x(active)} x2={x(active)} y1="20" y2="178"/><circle className="an-point" cx={x(active)} cy={y(data[active])} r="4.5"/></>}
 {daily.map((d,i)=>i===0||i===daily.length-1||width>330&&daily.length>4&&i===Math.floor(daily.length/2)?<text key={String(d.day)} className="an-axis" x={x(i)} y="202" textAnchor={i===0?"start":i===daily.length-1?"end":"middle"}>{String(d.day).slice(5)}</text>:null)}
 </svg></div><div className="an-legend"><span><i/>{primary.label}</span>{comparison&&<span><i className="an-dashed"/>Previous period</span>}</div>
 <div className="an-chart-control"><label className="ow-field"><span>Inspect {grain==="day"?"day":grain}</span><select value={selected>=0&&selected<daily.length?selected:daily.length-1} onChange={e=>{setHovered(null);setSelected(Number(e.target.value));}}>{daily.map((d,i)=><option value={i} key={String(d.day)}>{dateLabel(String(d.day))}</option>)}</select></label><div className="an-chart-value" aria-live={hovered===null?"polite":"off"}><small>{primary.label} · {dateLabel(String(daily[active]?.day))}</small><strong>{fmt(daily[active]?.[primary.key])}</strong>{comparison&&<small>Previous: {fmt(previous[active]?.[primary.key])}</small>}</div></div></>:<div className="an-chart-empty"><div className="an-empty-chart-copy"><strong>No activity for this period</strong><small>The selected metric is zero across the displayed dates.</small></div><svg className="an-zero-plot" viewBox="0 0 320 62" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="320" y1="16" y2="16" className="an-gridline"/><line x1="0" x2="320" y1="38" y2="38" className="an-gridline"/><line x1="0" x2="320" y1="60" y2="60" className="an-zero-line"/></svg><div className="an-zero-labels"><span>{daily.length?dateLabel(String(daily[0].day)):""}</span><span className="an-zero-value">{fmt(0)}</span><span>{daily.length>1?dateLabel(String(daily[daily.length-1].day)):""}</span></div></div>}
 <details className="an-table-details"><summary>View reporting data</summary><div className="ow-table" role="region" aria-label="Trend data" tabIndex={0}><table><thead><tr><th scope="col">Period starting</th>{series.map(s=><th scope="col" key={s.key}>{s.label}</th>)}</tr></thead><tbody>{daily.map(d=><tr key={String(d.day)}><th scope="row">{dateLabel(String(d.day))}</th>{series.map(s=><td key={s.key}>{s.money?analyticsMoney(d[s.key]):count(d[s.key])}</td>)}</tr>)}</tbody></table></div></details>
 </div>;
}
