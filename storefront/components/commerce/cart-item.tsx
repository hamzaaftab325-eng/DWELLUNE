"use client";

import Link from "next/link";
import { Button } from "@/components/ui/ui";
import type { CheckoutQuoteItem } from "@/lib/checkout-contract";
import { Quantity } from "./controls";
import { Money } from "./presentation";

export function CartItem({ id, sku, quantity, line, identity, onQuantity, onRemove }: { id:string; sku:string; quantity:number; line?:CheckoutQuoteItem; identity?:CheckoutQuoteItem; onQuantity:(value:number)=>void; onRemove:()=>void }) {
  const label = identity?.productName ?? sku;
  return <li><div>{identity ? <><Link href={`/products/${identity.productSlug}`}>{identity.productName}</Link><p>{identity.variantName}</p></> : <p>SKU {sku}</p>}{line && <p><Money minor={line.unitPriceMinor}/> each</p>}</div><Quantity id={id} label={`Quantity for ${label}`} value={quantity} mode="select" onChange={onQuantity}/><div className="cart-line-actions">{line && <strong><Money minor={line.lineTotalMinor}/></strong>}<Button type="button" variant="quiet" onClick={onRemove} aria-label={`Remove ${label}`}>Remove</Button></div></li>;
}

export function OrderItem({ item }: { item: CheckoutQuoteItem }) {
  return <li><div><strong>{item.productName}</strong><p>{item.variantName} · Qty {item.quantity}</p></div><span><Money minor={item.lineTotalMinor}/></span></li>;
}
