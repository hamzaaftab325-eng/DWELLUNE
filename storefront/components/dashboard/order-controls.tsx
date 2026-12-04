"use client";
import { useState } from "react";
import { asText as str, type Row } from "@/app/owner/workspace-contract";
import { ActionDialog } from "./action-dialog";

export function BulkConfirm({orders}:{orders:Row[]}) {
  const eligible=orders.filter(order=>order.order_status==="placed");
  const [selected,setSelected]=useState<string[]>([]);
  if(!eligible.length)return null;
  const current=selected.filter(id=>eligible.some(o=>o.id===id));
  return <ActionDialog label="Bulk confirm" title="Confirm placed orders" description="Select only orders you have verified."><form action="/owner/action" method="post" className="ow-form">
    <input type="hidden" name="action" value="order_bulk_confirm"/><input type="hidden" name="section" value="orders"/>
    <div className="ow-wide"><button type="button" className="ow-secondary" onClick={()=>setSelected(current.length===eligible.length?[]:eligible.map(o=>str(o.id)))}>{current.length===eligible.length?"Clear selection":"Select all eligible on this page"}</button></div>
    <div className="ow-wide ow-bulk-list">{eligible.map(o=><label key={str(o.id)} className="ow-check"><input type="checkbox" name="order_id" value={str(o.id)} checked={current.includes(str(o.id))} onChange={e=>setSelected(old=>e.target.checked?[...old,str(o.id)]:old.filter(id=>id!==o.id))}/>{str(o.order_reference)}</label>)}</div>
    <label className="ow-check ow-wide"><input type="checkbox" name="confirm_transition" value="true" required/>I have verified every selected order.</label>
    <button className="ow-primary" type="submit" disabled={!current.length}>Confirm {current.length} selected</button>
  </form></ActionDialog>;
}

export function PrintOrder({mode}:{mode:"invoice"|"packing"}) {
  return <button className="ow-secondary" type="button" onClick={()=>window.print()}>Print {mode==="invoice"?"order statement":"packing slip"}</button>;
}
