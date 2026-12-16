"use client";

import { CartItem } from "@/components/commerce/cart-item";
import { QuoteSummary } from "@/components/commerce/presentation";
import { useEffect, useId, useState } from "react";
import { useCart } from "@/components/commerce/cart-provider";
import { ActionLink, Button, EmptyState } from "@/components/ui/ui";
import { type CheckoutError, type CheckoutQuote } from "@/lib/checkout-contract";

type CartQuoteResult = { quote: CheckoutQuote } | { error: string };


export function Cart({ compact = false }: { compact?: boolean }) {
  const id = useId();
  const { items, ready, setQuantity, removeItem } = useCart();
  const payload = JSON.stringify({ items });
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ payload: string; revision: number; result: CartQuoteResult; lastGoodQuote?: CheckoutQuote }>();
  const current = result?.payload === payload && result.revision === revision ? result.result : undefined;
  const quote = current && "quote" in current ? current.quote : undefined;
  const error = current && "error" in current ? current.error : undefined;
  const previousQuote = result?.lastGoodQuote;
  const hasItems = items.length > 0;

  useEffect(() => {
    if (!ready || !hasItems) return;
    const controller = new AbortController();

    async function loadQuote() {
      let outcome: CartQuoteResult;
      try {
        const response = await fetch("/api/checkout/quote", {
          method: "POST",
          body: payload,
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        const data = await response.json() as CheckoutQuote | CheckoutError;
        outcome = response.ok && "items" in data
          ? { quote: data }
          : { error: "message" in data ? data.message : "The cart couldn’t be checked. Please try again." };
      } catch {
        outcome = { error: "The cart couldn’t be checked. Please try again." };
      }
      if (!controller.signal.aborted) {
        setResult((previous) => ({
          payload,
          revision,
          result: outcome,
          lastGoodQuote: "quote" in outcome ? outcome.quote : previous?.lastGoodQuote,
        }));
      }
    }

    void loadQuote();
    return () => controller.abort();
  }, [hasItems, payload, ready, revision]);

  if (!ready) return <p role="status">Loading your cart…</p>;
  if (!hasItems) {
    return <EmptyState title="Your cart is empty" description="Explore lighting, indoor plants and décor."
      action={<ActionLink href="/collections">Browse collections</ActionLink>} />;
  }

  return (
    <div className="cart-grid" data-compact={compact || undefined}>
      <section aria-label="Cart items" className="cart-items">
        <div role="status">
          {error ?? (!quote ? "Checking prices and availability…" : "")}
        </div>
        <ul>
          {items.map(({ sku, quantity }) => {
            const line = quote?.items.find((item) => item.sku === sku);
            const identity = line ?? previousQuote?.items.find(item => item.sku === sku);
            return (
              <CartItem key={sku} id={`${id}-qty-${sku}`} sku={sku} quantity={quantity} line={line} identity={identity} onQuantity={value=>setQuantity(sku,value)} onRemove={()=>removeItem(sku)}/>
            );
          })}
        </ul>
        <ActionLink href="/collections" variant="quiet">Continue shopping</ActionLink>
      </section>

      <section className="cart-summary" aria-labelledby={id + "-summary"}>
        <h2 id={id + "-summary"}>Order summary</h2>
        <QuoteSummary quote={quote} mode="cart"/>
        {quote ? <ActionLink href="/checkout">Continue to checkout</ActionLink> :
          error && <Button onClick={() => setRevision((previous) => previous + 1)}>Check cart again</Button>}
      </section>
    </div>
  );
}
