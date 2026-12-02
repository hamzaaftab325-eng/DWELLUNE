"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/ui";
import { useCart } from "./cart-provider";

export function CartLink({ className }: { className?: string }) {
  const { count } = useCart();
  return (
    <Link href="/cart" prefetch={false} className={className} aria-label={count ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart"}>
      Cart{count > 0 && <span aria-hidden="true"> ({count})</span>}
    </Link>
  );
}

export function AddToCart({ sku, disabled }: { sku: string; disabled?: boolean }) {
  const { addItem, count, ready } = useCart();
  const [message, setMessage] = useState<{ added: boolean; count: number }>();

  function add() {
    const added = addItem(sku);
    setMessage({ added, count: count + (added ? 1 : 0) });
  }

  return (
    <div className="dw-stack" data-gap="small">
      <Button onClick={add} disabled={disabled || !ready}>{disabled ? "Sold out" : "Add to cart"}</Button>
      <div role="status">
        {message && (message.added ? `Added to cart. ${message.count} ${message.count === 1 ? "item" : "items"} in cart.` : "Cart limit reached. Review the quantities in your cart.")}
      </div>
      {message && <Link href="/cart">View cart →</Link>}
    </div>
  );
}
