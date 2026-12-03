"use client";
import {useEffect,useId,useRef,useState} from "react";
import {formatPkr} from "@/lib/price";
type Day={day:string;orders:number;paid:number};
const compact=new Intl.NumberFormat("en-PK",{notation:"compact",maximumFractionDigits:1});
function axisTop(maximum:number,min:number){
 const step=Math.max(min,10**Math.floor(Math.log10(Math.max(min,maximum)/4)));
 return Math.max(step*4,Math.ceil(maximum/(step*4))*step*4);
}
function Plot({daily,kind}:{daily:Day[];kind:"paid"|"orders"}){
 const [selected,setSelected]=useState<number|null>(null);
 const frame=useRef<HTMLDivElement>(null);
 const [width,setWidth]=useState(640);
 useEffect(()=>{
  const node=frame.current;
  if(!node)return;
  const update=()=>{const next=Math.round(node.getBoundingClientRect().width);if(next>0)setWidth(next);};
  update();
  const observer=new ResizeObserver(update);observer.observe(node);
  return()=>observer.disconnect();
 },[]);
 const fillId=useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const money=kind==="paid";
 const hasValues=daily.some(day=>day[kind]>0);
 const top=axisTop(Math.max(0,...daily.map(day=>day[kind])),money?2500:1);
 const left=42,right=Math.max(left+80,width-12),height=164;
 const x=(i:number)=>left+(i+.5)*(right-left)/Math.max(1,daily.length);
 const y=(value:number)=>height-value/top*140;
 const points=daily.map((day,i)=>[x(i),y(day[kind])]);
 const line=points.map(([px,py],i)=>(i?"L":"M")+px+" "+py).join(" ");
 const value=selected===null?null:daily[selected];
 const labelIndexes=[...new Set(width<360?[0,Math.floor((daily.length-1)/2),daily.length-1]:[0,Math.floor((daily.length-1)/3),Math.floor((daily.length-1)*2/3),daily.length-1])].filter(i=>i>=0&&i<daily.length);
 const total=value?value[kind]:daily.reduce((s,d)=>s+d[kind],0);
 return <figure className="dw-plot">
 <div className="dw-plot-readout"><strong>{money?formatPkr(total):total.toLocaleString("en-PK")}</strong><span>{value?value.day:"Selected period"}</span></div>
 <div className="dw-chart-frame" ref={frame}>
 <svg className="dw-chart-svg" viewBox={"0 0 "+width+" 194"} role="img" aria-label={(money?"Paid order totals by order date":"Orders by date")+(hasValues?"":": all recorded values are zero")}>
 <defs><linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--gold)" stopOpacity=".28"/><stop offset="1" stopColor="var(--gold)" stopOpacity=".03"/></linearGradient></defs>
 {[0,1,2,3,4].map(i=>{const v=top*i/4;return <g key={i}><line className={i===0?"dw-baseline":"dw-gridline"} x1={left} x2={right} y1={y(v)} y2={y(v)}/><text className="dw-chart-tick" x={left-9} y={y(v)+4} textAnchor="end">{compact.format(money?v/100:v)}</text></g>;})}
 {money&&points.length>0&&<><path d={line+" L "+points.at(-1)![0]+" "+height+" L "+points[0][0]+" "+height+" Z"} fill={"url(#"+fillId+")"}/><path d={line} className="dw-chart-line"/></>}
 {!money&&daily.map((day,i)=>day.orders>0?<rect className="dw-chart-bar" key={day.day} x={x(i)-(right-left)/Math.max(1,daily.length)*.31} y={y(day.orders)} width={(right-left)/Math.max(1,daily.length)*.62} height={height-y(day.orders)} rx="2"/>:null)}
 {!money&&!hasValues&&daily.length>0&&<path className="dw-chart-line" d={"M"+left+" "+height+" H"+right}/>}
 {value&&selected!==null&&<><line className="dw-chart-cursor" x1={x(selected)} x2={x(selected)} y1="24" y2={height}/><circle className="dw-chart-dot" cx={x(selected)} cy={y(value[kind])} r="4"/></>}
 {labelIndexes.map(i=><text key={daily[i].day} className="dw-chart-tick" x={x(i)} y="185" textAnchor={i===0?"start":i===daily.length-1?"end":"middle"}>{daily[i].day.slice(5)}</text>)}
 </svg>
 {!hasValues&&<div className="dw-chart-zero"><span>{money?"No paid orders yet":"No orders yet"}</span></div>}
 </div>
 <label className="dw-chart-inspect"><span>Inspect a date</span><select value={selected===null?"":String(selected)} onChange={e=>setSelected(e.target.value===""?null:Number(e.target.value))}><option value="">Entire period</option>{daily.map((day,i)=><option key={day.day} value={i}>{day.day}</option>)}</select></label>
 </figure>;
}
export function WorkspaceCharts({daily}:{daily:Day[]}) {
 return <div className="dw-chart-grid">
 <section className="ow-panel dw-chart-panel"><header className="dw-panel-head"><div><h2>Revenue trend</h2><p>Paid order totals · PKR</p></div><span className="dw-chart-key"><i/> Paid total</span></header><Plot daily={daily} kind="paid"/></section>
 <section className="ow-panel dw-chart-panel"><header className="dw-panel-head"><div><h2>Order activity</h2><p>All orders, including cancellations</p></div><span className="dw-chart-key"><i/> Orders</span></header><Plot daily={daily} kind="orders"/></section>
 </div>;
}
