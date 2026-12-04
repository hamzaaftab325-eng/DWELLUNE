export function Sparkline({values}:{values:number[]}){
 if(values.length<2||values.some(v=>!Number.isFinite(v))||!values.some(v=>v!==0))return null;
 const lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||1;
 const d=values.map((v,i)=>(i?"L":"M")+(2+56*i/(values.length-1))+" "+(hi===lo?12:22-20*(v-lo)/span)).join(" ");
 return <svg className="an-spark" viewBox="0 0 60 24" aria-hidden="true"><path d={d} fill="none"/></svg>;
}
