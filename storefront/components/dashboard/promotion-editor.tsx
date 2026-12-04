"use client";
import {useId,useState} from "react";
import type {Row} from "@/app/owner/workspace-contract";
import {asText as str,asNumber as num} from "@/app/owner/workspace-contract";
const localDate=(value:unknown)=>{const d=new Date(str(value));return Number.isNaN(d.getTime())?"":new Date(d.getTime()+5*3600000).toISOString().slice(0,16);};
const amount=(v:unknown)=>typeof v==="number"?(v/100).toFixed(2):"";
export function PromotionEditor({offer,products,categories,requestId,initialStart}:{offer?:Row;products:Row[];categories:Row[];requestId:string;initialStart:string}){
 const [method,setMethod]=useState(str(offer?.method)||"code"),[kind,setKind]=useState(str(offer?.kind)||"percentage"),[scope,setScope]=useState(str(offer?.scope)||"all"),[targetQuery,setTargetQuery]=useState("");
 const [selected,setSelected]=useState<string[]>(Array.isArray(offer?.targets)?offer.targets.filter((v):v is string=>typeof v==="string"):[]);
 const [value,setValue]=useState(str(offer?.kind)==="fixed"?amount(offer?.amount):offer?String(num(offer.amount)):"");
 const id=useId(),options=scope==="products"?products:categories,visible=options.filter(x=>str(x.name).toLowerCase().includes(targetQuery.trim().toLowerCase()));
 const unknown=selected.filter(v=>!options.some(o=>str(o.id)===v));
 return <form action="/owner/promotion-action" method="post" className="ow-form promo-editor">
  <input type="hidden" name="id" value={str(offer?.id)||requestId}/><input type="hidden" name="revision" value={String(num(offer?.revision))}/>
  <fieldset className="ow-wide promo-group"><legend>Offer details</legend>
   <label className="ow-field"><span>Offer name</span><input name="title" defaultValue={str(offer?.title)} required minLength={2} maxLength={100} placeholder="e.g. Weekend offer"/></label>
   <fieldset className="promo-method"><legend>Method</legend><div className="promo-choices">{[["code","Discount code"],["automatic","Automatic"]].map(([v,label])=><label key={v}><input type="radio" name="method" value={v} checked={method===v} onChange={()=>setMethod(v)}/><span>{label}</span></label>)}</div></fieldset>
   {method==="code"?<label className="ow-field"><span>Code</span><input name="code" defaultValue={str(offer?.code)} required minLength={3} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9_\-]{2,31}" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="e.g. HOME15"/></label>:<input type="hidden" name="code" value=""/>}
   <div className="promo-pair"><label className="ow-field"><span>Discount type</span><select name="kind" value={kind} onChange={e=>{setKind(e.target.value);setValue("");}}><option value="percentage">Percentage off</option><option value="fixed">Fixed amount off</option><option value="shipping">Free shipping</option></select></label>
   {kind==="shipping"?<p className="promo-value-note">Delivery fee waived</p>:<label className="ow-field"><span>{kind==="percentage"?"Percentage (%)":"Amount (PKR)"}</span><input type="number" name="amount" min={kind==="percentage"?1:0.01} max={kind==="percentage"?99:21474836.47} step={kind==="percentage"?"1":"0.01"} value={value} onChange={e=>setValue(e.target.value)} required/></label>}{kind==="shipping"&&<input type="hidden" name="amount" value="0"/>}</div>
  </fieldset>
  <fieldset className="ow-wide promo-group"><legend>Eligibility</legend>
   <label className="ow-field"><span>Applies to</span><select name="scope" value={scope} onChange={e=>{setScope(e.target.value);setSelected([]);setTargetQuery("");}}><option value="all">All products</option><option value="products">Selected products</option><option value="categories">Selected categories</option></select></label>
   {scope!=="all"&&<div className="promo-targets"><label htmlFor={id+"-search"}>Find {scope}</label><input id={id+"-search"} type="search" value={targetQuery} onChange={e=>setTargetQuery(e.target.value)} placeholder="Search names"/><p className="ow-help">{selected.length} selected · max 100{options.length>500?" · first 501 shown":""}</p><div className="promo-target-list" role="group" aria-label={"Eligible "+scope}>{visible.map(x=>{const key=str(x.id);return <label key={key}><input type="checkbox" checked={selected.includes(key)} disabled={!selected.includes(key)&&selected.length>=100} onChange={e=>setSelected(current=>e.target.checked?[...current,key]:current.filter(v=>v!==key))}/>{str(x.name)}</label>})}{!visible.length&&<p>No matching records.</p>}{unknown.map(key=><label key={key}><input type="checkbox" checked onChange={()=>setSelected(v=>v.filter(x=>x!==key))}/>Unavailable selection (remove)</label>)}</div>{selected.map(key=><input key={key} type="hidden" name="targets" value={key}/>)}</div>}
   <div className="promo-pair"><label className="ow-field"><span>Minimum spend (PKR)</span><input name="minimum" type="number" min="0" step="0.01" defaultValue={amount(offer?.min_minor)} placeholder="No minimum"/></label><label className="ow-field"><span>Minimum quantity</span><input name="quantity" type="number" min="0" max="600" step="1" defaultValue={num(offer?.min_quantity)||""} placeholder="No minimum"/></label></div>
   <p className="ow-help">Requirements apply to eligible merchandise, before discounts.</p>
  </fieldset>
  <fieldset className="ow-wide promo-group"><legend>Usage & schedule</legend><div className="promo-pair"><label className="ow-field"><span>Total uses</span><input type="number" name="limit" min="1" max="1000000" step="1" defaultValue={num(offer?.max_uses)||""} placeholder="Unlimited"/></label><label className="ow-field"><span>Uses per mobile number</span><input type="number" name="per_phone" min="1" max="1000000" step="1" defaultValue={num(offer?.per_phone)||""} placeholder="Unlimited"/></label></div>
   <div className="promo-pair"><label className="ow-field"><span>Starts (PKT)</span><input type="datetime-local" name="starts" defaultValue={offer?localDate(offer.starts_at):initialStart} required/></label><label className="ow-field"><span>Ends (PKT, optional)</span><input type="datetime-local" name="ends" defaultValue={localDate(offer?.ends_at)}/></label></div>
   <label className="ow-field"><span>Availability</span><select name="enabled" defaultValue={offer?.enabled===false?"false":"true"}><option value="true">Enabled</option><option value="false">Disabled</option></select></label>
  </fieldset>
  <div className="ow-wide promo-footer"><p className="ow-help">One offer per order. Percentage offers up to 99%; merchandise cannot be completely free.</p><label className="inv-confirm"><input type="checkbox" name="verified" value="true" required/>I confirm the offer details.</label><button className="ow-primary" type="submit" disabled={scope!=="all"&&!selected.length}>{offer?"Save changes":"Create discount"}</button></div>
 </form>;
}
