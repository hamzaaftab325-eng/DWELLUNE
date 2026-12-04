"use client";
import {useState} from "react";
import {dateLabel,count} from "@/app/owner/analytics-contract";
import type {Row} from "@/app/owner/workspace-contract";
export function Sparkline({values}:{values:number[]}){
 if(values.length<2||values.some(v=>!Number.isFinite(v))||!values.some(v=>v!==0))return null;
 const lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||1;
 const d=values.map((v,i)=>(i?"L":"M")+(2+56*i/(values.length-1))+" "+(hi===lo?12:22-20*(v-lo)/span)).join(" ");
 return <svg className="an-spark" viewBox="0 0 60 24" aria-hidden="true"><path d={d} fill="none"/></svg>;
}
export function CustomerStackedChart({daily,grain}:{daily:Row[];grain:string}){
 const [chosen,setChosen]=useState(-1);
 const active=chosen>=0&&chosen<daily.length?chosen:daily.length-1;
 const newValues=daily.map(d=>Number(d.new_contacts??0)),repeatValues=daily.map(d=>Number(d.returning_contacts??0));
 const totals=newValues.map((n,i)=>n+repeatValues[i]),max=Math.max(1,...totals),step=600/Math.max(1,daily.length),bar=Math.max(.6,Math.min(30,step*.74));
 const y=(n:number)=>156-n/max*130;
 const current=daily[active];
 return <div className="an-chart">
 {totals.some(n=>n>0)?<><svg className="an-stacked" viewBox="0 0 640 190" role="img" aria-label="New and returning order contacts by reporting period">
 {Array.from(new Set([0,Math.round(max/2),max])).map(n=><g key={n}><line className="an-gridline" x1="30" x2="630" y1={y(n)} y2={y(n)}/><text x="25" y={y(n)+4} textAnchor="end" className="an-axis">{n}</text></g>)}
 {daily.map((d,i)=>{const x=30+step*i+(step-bar)/2,n=newValues[i],r=repeatValues[i];return <g key={String(d.day)}><rect className="an-stack-new" x={x} y={y(n)} width={bar} height={156-y(n)}/><rect className="an-stack-repeat" x={x} y={y(n+r)} width={bar} height={y(n)-y(n+r)}/>{i===active&&<rect className="an-stack-selection" x={x-1} y="16" width={bar+2} height="140" fill="none"/>}</g>;})}
 </svg><div className="an-legend"><span><i className="an-stack-key-new"/>New contacts</span><span><i className="an-stack-key-repeat"/>Returning contacts</span></div><div className="an-chart-control"><label className="ow-field"><span>Inspect {grain==="day"?"day":grain}</span><select value={active} onChange={e=>setChosen(Number(e.target.value))}>{daily.map((d,i)=><option key={String(d.day)} value={i}>{dateLabel(String(d.day))}</option>)}</select></label><div className="an-chart-value" aria-live="polite"><small>{dateLabel(String(current.day))}</small><strong>{count(current.new_contacts)} new · {count(current.returning_contacts)} returning</strong></div></div></>:<div className="an-chart-empty"><strong>No activity for this period</strong><small>Actual recorded activity will appear here.</small></div>}
 <p className="an-note">Contacts are distinct within each bucket. A returning contact may appear in multiple buckets.</p>
 <details className="an-table-details"><summary>View reporting data</summary><div className="ow-table" role="region" aria-label="Customer trend data" tabIndex={0}><table><thead><tr><th scope="col">Period starting</th><th scope="col">New contacts</th><th scope="col">Returning contacts</th></tr></thead><tbody>{daily.map(d=><tr key={String(d.day)}><th scope="row">{dateLabel(String(d.day))}</th><td>{count(d.new_contacts)}</td><td>{count(d.returning_contacts)}</td></tr>)}</tbody></table></div></details>
 </div>;
}
