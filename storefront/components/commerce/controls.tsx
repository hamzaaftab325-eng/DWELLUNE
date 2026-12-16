"use client";

import { useId } from "react";
import { Button, Select } from "@/components/ui/ui";
import { MAX_CART_QUANTITY } from "@/lib/checkout-contract";
import type { CatalogProduct } from "@/lib/catalog";

export function VariantSelector({ variants, value, onChange, classes }: { variants: CatalogProduct["variants"]; value: string; onChange: (sku:string)=>void; classes: {fieldset:string; choices:string; option:string; unavailable:string} }) {
  const name = useId();
  return <fieldset className={classes.fieldset}><legend>Options</legend><div className={classes.choices}>
    {variants.map(variant => <label key={variant.sku} className={classes.option}><input type="radio" name={name} value={variant.sku} checked={variant.sku===value} onChange={()=>onChange(variant.sku)}/><span>{variant.name}{!variant.inStock && <span className={classes.unavailable}> (sold out)</span>}</span></label>)}
  </div></fieldset>;
}

export function Quantity({ value, max = MAX_CART_QUANTITY, onChange, mode = "stepper", id, label = "Quantity" }: { value: number; max?: number; onChange: (value:number)=>void; mode?: "select" | "stepper"; id?: string; label?: string }) {
  const generatedId = useId();
  const limit = Math.max(1, Math.min(MAX_CART_QUANTITY, max));
  if (mode === "select") return <Select id={id ?? generatedId} label={label} value={value} onChange={event=>onChange(Number(event.currentTarget.value))}>{Array.from({length:limit},(_,index)=><option key={index+1} value={index+1}>{index+1}</option>)}</Select>;
  return <div className="ds-quantity" role="group" aria-label={label}><Button variant="secondary" aria-label="Decrease quantity" disabled={value<=1} onClick={()=>onChange(value-1)}>−</Button><output aria-live="polite">{value}</output><Button variant="secondary" aria-label="Increase quantity" disabled={value>=limit} onClick={()=>onChange(value+1)}>+</Button></div>;
}
