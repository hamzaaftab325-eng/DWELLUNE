"use client";

import { useRef, useState, type MouseEvent } from "react";
import { ActionLink, Button, Stack } from "@/components/ui/ui";
import { Drawer } from "@/components/ui/overlay";
import { useFeedback } from "@/components/ui/feedback";
import { Cart } from "@/app/cart/cart";
import { getCartCount, useCart } from "./cart-provider";
import "@/app/cart/cart.css";

export function CartLink({ className }: { className?: string }) {
  const { count } = useCart();
  const [open, setOpen] = useState(false);
  return <Drawer title="Your cart" triggerClassName={className} triggerVariant="quiet"
    triggerLabel={count ? `Cart (${count})` : "Cart"}
    triggerAriaLabel={count ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart"}
    onOpenChange={setOpen} closeOnLink>
    {open && <Stack><Cart compact /><ActionLink href="/cart" variant="secondary">View cart</ActionLink></Stack>}
  </Drawer>;
}

export function AddToCart({ sku, disabled }: { sku: string; disabled?: boolean }) {
  const { addItem, ready } = useCart();
  const notify = useFeedback();
  const last = useRef(-Infinity);

  function add(event: MouseEvent<HTMLButtonElement>) {
    const now = performance.now();
    if (disabled || !ready || now - last.current < 220) return;
    last.current = now;
    const added = addItem(sku);
    const count = getCartCount();
    notify({
      tone: added ? "success" : "error",
      message: added ? `Added to cart. ${count} ${count === 1 ? "item" : "items"} in cart.` : "Cart limit reached. Review the quantities in your cart.",
      action: { href: "/cart", label: "View cart" },
    }, event.currentTarget);
  }

  return <Button onClick={add} disabled={disabled || !ready}>{disabled ? "Sold out" : "Add to cart"}</Button>;
}
