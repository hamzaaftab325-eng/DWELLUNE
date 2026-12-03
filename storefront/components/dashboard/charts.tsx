"use client";
import {useId,useState} from "react";
import {formatPkr} from "@/lib/price";
type Day={day:string;orders:number;paid:number};
const compact=new Intl.NumberFormat("en-PK",{notation:"compact",maximumFractionDigits:1});
function Plot({daily,kind}:{daily:Day[];kind:"paid"|"orders"}){
 const [selected,setSelected]=useState<number|null>(null);
 const fillId=useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const money=kind==="paid";
 const hasValues=daily.some(day=>day[kind]>0);
 const maximum=Math.max(1,...daily.map(day=>day[kind]));
 const top=money?Math.max(100,Math.ceil(maximum/100)*100):Math.max(4,Math.ceil(maximum/4)*4);
 const left=60,right=620,height=190;
 const x=(i:number)=>left+(i+.5)*(right-left)/Math.max(1,daily.length);
 const y=(value:number)=>height-(value/top)*158;
 const points=daily.map((day,i)=>[x(i),y(day[kind])]);
 const line=points.map(([px,py],i)=>(i?"L":"M")+px+" "+py).join(" ");
 const value=selected===null?null:daily[selected];
 const labels=daily.filter((_,i)=>i===0||i===daily.length-1||i===Math.floor((daily.length-1)/2));
 return <figure className="dw-plot">
   <div className="dw-plot-readout"><span>{value?value.day:"Selected period"}</span><strong>{money?formatPkr(value?value.paid:daily.reduce((s,d)=>s+d.paid,0)):(value?value.orders:daily.reduce((s,d)=>s+d.orders,0)).toLocaleString("en-PK")}</strong></div>
   {hasValues?<svg className="dw-chart-svg" viewBox="0 0 640 220" role="img" aria-label={money?"Paid order totals by order date":"Orders by date"}>
     <defs><linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--gold)" stopOpacity=".25"/><stop offset="1" stopColor="var(--gold)" stopOpacity=".02"/></linearGradient></defs>
     {[0,1,2,3,4].map(i=>{const v=top*i/4;return <g key={i}><line className="dw-gridline" x1={left} x2={right} y1={y(v)} y2={y(v)}/><text className="dw-chart-tick" x={left-10} y={y(v)+4} textAnchor="end">{compact.format(money?v/100:v)}</text></g>;})}
     {money&&points.length>0&&<><path d={line+" L "+points.at(-1)![0]+" "+height+" L "+points[0][0]+" "+height+" Z"} fill={"url(#"+fillId+")"}/><path d={line} className="dw-chart-line"/></>}
     {!money&&daily.map((day,i)=>day.orders>0?<rect className="dw-chart-bar" key={day.day} x={x(i)-(right-left)/Math.max(1,daily.length)*.31} y={y(day.orders)} width={(right-left)/Math.max(1,daily.length)*.62} height={height-y(day.orders)} rx="2"/>:null)}
     {value&&selected!==null&&<><line className="dw-chart-cursor" x1={x(selected)} x2={x(selected)} y1="24" y2={height}/><circle className="dw-chart-dot" cx={x(selected)} cy={y(value[kind])} r="4"/></>}
     {labels.map(day=><text key={day.day} className="dw-chart-tick" x={x(daily.indexOf(day))} y="211" textAnchor="middle">{day.day.slice(5)}</text>)}
   </svg>:<div className="dw-plot-empty"><div><strong>{money?"No paid orders yet":"No orders yet"}</strong><p>{money?"Revenue will appear here once orders are marked paid.":"New orders will appear here as they are placed."}</p></div></div>}
   <label className="dw-chart-inspect"><span>Inspect a date</span><select value={selected===null?"":String(selected)} onChange={e=>setSelected(e.target.value===""?null:Number(e.target.value))}><option value="">Entire period</option>{daily.map((day,i)=><option key={day.day} value={i}>{day.day}</option>)}</select></label>
 </figure>;
}
export function WorkspaceCharts({daily}:{daily:Day[]}) {
 return <div className="dw-chart-grid">
  <section className="ow-panel"><header className="dw-panel-head"><div><span className="dw-overline">Revenue</span><h2>Paid order totals</h2><p>PKR · by order date, Pakistan time</p></div><span className="dw-chart-key"><i/> Paid total</span></header><Plot daily={daily} kind="paid"/></section>
  <section className="ow-panel"><header className="dw-panel-head"><div><span className="dw-overline">Activity</span><h2>Order volume</h2><p>All orders placed, including cancellations</p></div><span className="dw-chart-key"><i/> Orders</span></header><Plot daily={daily} kind="orders"/></section>
 </div>;
}
