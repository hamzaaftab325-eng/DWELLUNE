"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCart } from "@/components/commerce/cart-provider";
import { ActionLink, Button, EmptyState, Select } from "@/components/ui/ui";
import { MAX_CART_QUANTITY, type CheckoutError, type CheckoutQuote } from "@/lib/checkout-contract";
import { formatPkr } from "@/lib/price";

type CartQuoteResult = { quote: CheckoutQuote } | { error: string };

const quantityOptions = Array.from({ length: MAX_CART_QUANTITY }, (_, index) => index + 1);

export function Cart() {
  const { items, ready, setQuantity, removeItem } = useCart();
  const payload = JSON.stringify({ items });
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ payload: string; revision: number; result: CartQuoteResult }>();
  const current = result?.payload === payload && result.revision === revision ? result.result : undefined;
  const quote = current && "quote" in current ? current.quote : undefined;
  const error = current && "error" in current ? current.error : undefined;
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
      if (!controller.signal.aborted) setResult({ payload, revision, result: outcome });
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
    <div className="cart-grid">
      <section aria-label="Cart items" className="cart-items">
        <div role="status">
          {error ?? (!quote ? "Checking prices and availability…" : "")}
        </div>
        <ul>
          {items.map(({ sku, quantity }) => {
            const line = quote?.items.find((item) => item.sku === sku);
            return (
              <li key={sku}>
                <div>
                  {line ? (
                    <>
                      <Link href={`/products/${line.productSlug}`}>{line.productName}</Link>
                      <p>{line.variantName}</p>
                    </>
                  ) : <p>SKU {sku}</p>}
                  {line && <p>{formatPkr(line.unitPriceMinor)} each</p>}
                </div>
                <Select id={`qty-${sku}`} label={`Quantity for ${line?.productName ?? sku}`} value={quantity}
                  onChange={(event) => setQuantity(sku, Number(event.currentTarget.value))}>
                  {quantityOptions.map((option) => <option key={option} value={option}>{option}</option>)}
                </Select>
                <div className="cart-line-actions">
                  {line && <strong>{formatPkr(line.lineTotalMinor)}</strong>}
                  <Button type="button" variant="quiet" onClick={() => removeItem(sku)}
                    aria-label={`Remove ${line?.productName ?? sku}`}>Remove</Button>
                </div>
              </li>
            );
          })}
        </ul>
        <ActionLink href="/collections" variant="quiet">Continue shopping</ActionLink>
      </section>

      <section className="cart-summary" aria-labelledby="cart-summary-heading">
        <h2 id="cart-summary-heading">Order summary</h2>
        <dl>
          <div><dt>Subtotal</dt><dd>{quote ? formatPkr(quote.subtotalMinor) : "—"}</dd></div>
          {quote&&quote.merchandiseDiscountMinor>0&&<><div><dt>{quote.promotionLabel??"Discount"}</dt><dd>−{formatPkr(quote.merchandiseDiscountMinor)}</dd></div><div><dt>Discounted subtotal</dt><dd>{formatPkr(quote.subtotalMinor-quote.merchandiseDiscountMinor)}</dd></div></>}
          <div><dt>Delivery</dt><dd>Calculated at checkout</dd></div>
        </dl>
        {quote ? <ActionLink href="/checkout">Continue to checkout</ActionLink> :
          error && <Button onClick={() => setRevision((previous) => previous + 1)}>Check cart again</Button>}
      </section>
    </div>
  );
}
