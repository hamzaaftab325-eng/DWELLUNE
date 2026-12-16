"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useCart } from "@/components/commerce/cart-provider";
import { ActionLink, Button, EmptyState, Field, Input, Select } from "@/components/ui/ui";
import type { CheckoutCartItem, CheckoutCity, CheckoutError, CheckoutOrder, CheckoutQuote } from "@/lib/checkout-contract";
import { formatPkr } from "@/lib/price";

type Delivery = {
  recipientName: string;
  phone: string;
  email: string;
  citySlug: string;
  address: string;
  postalCode: string;
};

type OrderSubmission = Delivery & {
  items: CheckoutCartItem[];
  expectedTotalMinor: number;
  requestId: string;
  code:string;
  quoteToken:string;
};

type Attempt = { body: OrderSubmission; quote: CheckoutQuote };
type FieldErrors = Partial<Record<keyof Delivery, string>>;
type Result<T> = { data: T } | { error: CheckoutError };

const initialDelivery: Delivery = {
  recipientName: "",
  phone: "",
  email: "",
  citySlug: "",
  address: "",
  postalCode: "",
};

const serviceError: CheckoutError = {
  code: "SERVICE_UNAVAILABLE",
  message: "Checkout could not connect. Please try again.",
};

async function checkoutRequest<T>(endpoint: string, signal: AbortSignal, body?: object): Promise<Result<T>> {
  try {
    const response = await fetch(`/api/checkout/${endpoint}`, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal,
    });
    const result = await response.json();
    if (response.ok) return { data: result as T };

    if (result && typeof result === "object" && "code" in result && "message" in result
      && typeof result.code === "string" && typeof result.message === "string") {
      return { error: result as CheckoutError };
    }
  } catch {
    return { error: serviceError };
  }

  return { error: serviceError };
}

function useDeliveryCities(active: boolean) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ revision: number; value: Result<{ cities: CheckoutCity[] }> }>();

  useEffect(() => {
    if (!active) return;
    const request = new AbortController();
    void checkoutRequest<{ cities: CheckoutCity[] }>(
      "delivery",
      AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
    ).then((value) => {
      if (!request.signal.aborted) setResult({ revision, value });
    });

    return () => request.abort();
  }, [active, revision]);

  return { result: result?.revision === revision ? result.value : undefined, retry: () => setRevision((number) => number + 1) };
}

function useCheckoutQuote(items: CheckoutCartItem[], citySlug: string, phone:string|null,code:string,active: boolean) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; value: Result<CheckoutQuote> }>();
  const key = JSON.stringify([items, citySlug, phone,code,revision]);

  useEffect(() => {
    if (!active) return;
    const request = new AbortController();
    void checkoutRequest<CheckoutQuote>(
      "quote",
      AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
      { items, ...(citySlug ? { citySlug } : {}),...(phone?{phone}:{}),code },
    ).then((value) => {
      if (!request.signal.aborted) setResult({ key, value });
    });

    return () => request.abort();
  }, [active, citySlug, items, key,phone,code]);

  return { result: result?.key === key ? result.value : undefined, retry: () => setRevision((number) => number + 1) };
}

function mobilePhone(value: string) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  if (/^03\d{9}$/.test(compact)) return `+92${compact.slice(1)}`;
  return /^\+923\d{9}$/.test(compact) ? compact : null;
}

function validateDelivery(delivery: Delivery, cities: CheckoutCity[]): FieldErrors {
  const errors: FieldErrors = {};
  if(delivery.email.trim()&&!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(delivery.email.trim()))errors.email="Enter a valid email or leave it blank.";
  if (delivery.recipientName.trim().length < 2) errors.recipientName = "Enter the recipient’s full name.";
  if (!mobilePhone(delivery.phone)) errors.phone = "Enter a Pakistani mobile number beginning with 03 or +923.";
  if (!cities.some(({ slug }) => slug === delivery.citySlug)) errors.citySlug = "Select an available delivery city.";
  if (delivery.address.trim().length < 8) errors.address = "Enter the street address and neighbourhood.";
  if (delivery.postalCode.trim() && !/^\d{5}$/.test(delivery.postalCode.trim())) {
    errors.postalCode = "Enter a five-digit postal code or leave this blank.";
  }
  return errors;
}

function CheckoutSummary({ quote, showEdit }: { quote?: CheckoutQuote; showEdit: boolean }) {
  return (
    <section className="checkout-summary" aria-labelledby="checkout-summary-heading">
      <header className="checkout-summary-header">
        <h2 id="checkout-summary-heading">Order summary</h2>
        {showEdit && <Link href="/cart" className="checkout-link">Edit cart</Link>}
      </header>
      {quote ? (
        <>
          <ul className="checkout-lines">
            {quote.items.map((item) => (
              <li key={item.sku}>
                <div>
                  <strong>{item.productName}</strong>
                  <p>{item.variantName} · Qty {item.quantity}</p>
                </div>
                <span>{formatPkr(item.lineTotalMinor)}</span>
              </li>
            ))}
          </ul>
          <dl className="checkout-totals" aria-live="polite">
            <div><dt>Subtotal</dt><dd>{formatPkr(quote.subtotalMinor)}</dd></div>
            {quote.merchandiseDiscountMinor>0&&<div className="checkout-saving"><dt>{quote.promotionLabel??"Discount"}</dt><dd>−{formatPkr(quote.merchandiseDiscountMinor)}</dd></div>}
            <div>
              <dt>Delivery</dt>
              <dd>{quote.deliveryMinor === null ? "Select a city" : quote.shippingDiscountMinor>0?<><s>{formatPkr(quote.deliveryMinor+quote.shippingDiscountMinor)}</s> <span className="checkout-saving">Free</span></>:formatPkr(quote.deliveryMinor)}</dd>
            </div>
            {quote.inclusiveTaxMinor!==null&&<div><dt>Tax included in merchandise</dt><dd>{formatPkr(quote.inclusiveTaxMinor)}</dd></div>}
            <div className="checkout-total">
              <dt>Total to pay</dt>
              <dd>{quote.totalMinor === null ? "Pending delivery fee" : formatPkr(quote.totalMinor)}</dd>
            </div>
          </dl>
        </>
      ) : (
        <p className="checkout-muted">Your total will appear once your cart has been checked.</p>
      )}
    </section>
  );
}

export function Checkout() {
  const { items, ready, removeOrderedItems } = useCart();
  const [details, setDetails] = useState(initialDelivery);
  const [coupon,setCoupon]=useState("");
  const [appliedCode,setAppliedCode]=useState("");
  const [couponError,setCouponError]=useState("");
  const [touched, setTouched] = useState<Partial<Record<keyof Delivery, boolean>>>({});
  const [attempt, setAttempt] = useState<Attempt>();
  const [sending, setSending] = useState(false);
  const [locked, setLocked] = useState(false);
  const [feedback, setFeedback] = useState<string>();
  const [receipt, setReceipt] = useState<CheckoutOrder>();
  const submissionInProgress = useRef(false);
  const firstInvalid = useRef<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>(null);
  const confirmationTitle = useRef<HTMLHeadingElement>(null);
  const active = ready && items.length > 0 && !receipt && !attempt;
  const deliveryRequest = useDeliveryCities(active);
  const quoteRequest = useCheckoutQuote(items, details.citySlug,mobilePhone(details.phone),appliedCode, active);
  const deliveryResult = deliveryRequest.result;
  const quoteResult = quoteRequest.result;
  const cities = deliveryResult && "data" in deliveryResult ? deliveryResult.data.cities : [];
  const quote = attempt?.quote ?? (quoteResult && "data" in quoteResult ? quoteResult.data : undefined);
  const fieldErrors = validateDelivery(details, cities);
  const disabled = sending || Boolean(attempt);
  const displayError = (field: keyof Delivery) => touched[field] ? fieldErrors[field] : undefined;

  useEffect(() => {
    if (receipt) confirmationTitle.current?.focus();
  }, [receipt]);

  function updateDetails(field: keyof Delivery, value: string) {
    setDetails((current) => ({ ...current, [field]: value }));
    setFeedback(undefined);
  }

  function markTouched(field: keyof Delivery) {
    setTouched((current) => ({ ...current, [field]: true }));
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInProgress.current || locked) return;

    let currentAttempt = attempt;
    if (!currentAttempt) {
      const invalid = (Object.keys(fieldErrors) as (keyof Delivery)[])[0];
      if (invalid) {
        setTouched(current => ({ ...current, ...Object.fromEntries(Object.keys(fieldErrors).map(key => [key, true])) }));
        firstInvalid.current = event.currentTarget.querySelector(`#checkout-${invalid}`);
        requestAnimationFrame(() => firstInvalid.current?.focus());
        return;
      }

      if (!quote || quote.totalMinor === null || quote.deliveryMinor === null) return;
      currentAttempt = {
        quote,
        body: {
          items,
          citySlug: details.citySlug,
          recipientName: details.recipientName.trim(),
          email:details.email.trim(),
          phone: mobilePhone(details.phone) ?? "",
          address: details.address.trim(),
          postalCode: details.postalCode.trim(),
          requestId: crypto.randomUUID(),
          expectedTotalMinor: quote.totalMinor,
          code:appliedCode,quoteToken:quote.quoteToken,
        },
      };
      setAttempt(currentAttempt);
    }

    submissionInProgress.current = true;
    setSending(true);
    setFeedback(undefined);
    try {
      const result = await checkoutRequest<CheckoutOrder>("orders", AbortSignal.timeout(15000), currentAttempt.body);
      if ("data" in result) {
        setReceipt(result.data);
        removeOrderedItems(currentAttempt.body.items);
        setAttempt(undefined);
        setDetails(initialDelivery);
        setCoupon("");setAppliedCode("");
        return;
      }

      if (result.error.code === "SERVICE_UNAVAILABLE") {
        setFeedback("We couldn’t confirm whether the order went through. Use Retry order to check the same submission.");
        return;
      }

      if (result.error.code === "REQUEST_CONFLICT") {
        setLocked(true);
        setFeedback("We couldn’t verify this submission. Keep this page open and confirm the order status before trying again.");
        return;
      }

      setAttempt(undefined);
      setFeedback(result.error.code === "TOTAL_CHANGED"
        ? "Your total changed. Review the updated price before placing your order."
        : result.error.message);
      if (["TOTAL_CHANGED", "ITEM_UNAVAILABLE", "OUT_OF_STOCK", "DELIVERY_UNAVAILABLE","PROMOTION_UNAVAILABLE"].includes(result.error.code)) {
        quoteRequest.retry();
      }
      if (result.error.code === "DELIVERY_UNAVAILABLE") deliveryRequest.retry();
    } finally {
      submissionInProgress.current = false;
      setSending(false);
    }
  }

  if (receipt) {
    return (
      <section className="checkout-confirmation" aria-labelledby="checkout-confirmation-heading">
        <h1 id="checkout-confirmation-heading" ref={confirmationTitle} tabIndex={-1}>Order placed</h1>
        <p>Keep this reference for your records.</p>
        <dl className="checkout-receipt">
          <div><dt>Order reference</dt><dd>{receipt.reference}</dd></div>
          <div><dt>Pay on delivery</dt><dd>{formatPkr(receipt.totalMinor)}</dd></div>
        </dl>
        <ActionLink href="/collections" variant="secondary">Continue shopping</ActionLink>
      </section>
    );
  }

  return (
    <>
      <header className="checkout-header">
        {!attempt && <Link href="/cart" className="checkout-link">← Back to cart</Link>}
        <h1>Checkout</h1>
      </header>
      {!ready ? (
        <p role="status" className="checkout-muted">Loading your cart…</p>
      ) : items.length === 0 && !attempt ? (
        <EmptyState
          title="Your cart is empty"
          description="Add an item before checking out."
          action={<ActionLink href="/collections">Browse collections</ActionLink>}
        />
      ) : (
        <form noValidate onSubmit={(event) => void submitOrder(event)} className="checkout-grid">
          <div className="checkout-form">
            <fieldset className="checkout-fields" disabled={disabled}>
              <legend>Delivery details</legend>
              <p className="checkout-muted">Country: Pakistan</p>
              {deliveryResult && "error" in deliveryResult ? (
                <div className="checkout-feedback" role="alert">
                  <p>{deliveryResult.error.message}</p>
                  <Button variant="secondary" onClick={deliveryRequest.retry}>Retry delivery options</Button>
                </div>
              ) : !deliveryResult ? (
                <p className="checkout-muted" role="status">Loading delivery cities…</p>
              ) : cities.length === 0 ? (
                <p className="checkout-feedback" role="status">Delivery areas are being set up. You can return to your cart and try later.</p>
              ) : null}
              <Input
                id="checkout-recipientName"
                name="recipientName"
                label="Full name"
                autoComplete="shipping name"
                value={details.recipientName}
                maxLength={100}
                required
                error={displayError("recipientName")}
                onBlur={() => markTouched("recipientName")}
                onChange={(event) => updateDetails("recipientName", event.target.value)}
              />
              <Input
                id="checkout-phone"
                name="phone"
                label="Mobile number"
                type="tel"
                inputMode="tel"
                autoComplete="shipping tel"
                value={details.phone}
                maxLength={24}
                required
                hint="Use a number that can be reached about this delivery."
                error={displayError("phone")}
                onBlur={() => markTouched("phone")}
                onChange={(event) => updateDetails("phone", event.target.value)}
              />
              <Input id="checkout-email" name="email" label="Email (optional)" type="email" autoComplete="email" value={details.email} maxLength={254}
                hint="Used only for transactional order updates when available." error={displayError("email")}
                onBlur={()=>markTouched("email")} onChange={event=>updateDetails("email",event.target.value)}/>
              <Select
                id="checkout-citySlug"
                name="citySlug"
                label="City"
                autoComplete="shipping address-level2"
                value={details.citySlug}
                required
                disabled={cities.length === 0}
                error={displayError("citySlug")}
                onBlur={() => markTouched("citySlug")}
                onChange={(event) => updateDetails("citySlug", event.target.value)}
              >
                <option value="">Select your city</option>
                {cities.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
              </Select>
              <Field
                id="checkout-address"
                label="Street address and neighbourhood"
                required
                error={displayError("address")}
              >
                <textarea
                  className="dw-control checkout-address"
                  id="checkout-address"
                  name="address"
                  autoComplete="shipping street-address"
                  value={details.address}
                  maxLength={250}
                  rows={3}
                  required
                  aria-invalid={displayError("address") ? true : undefined}
                  aria-describedby={displayError("address") ? "checkout-address-error" : undefined}
                  onBlur={() => markTouched("address")}
                  onChange={(event) => updateDetails("address", event.target.value)}
                />
              </Field>
              <Input
                id="checkout-postalCode"
                name="postalCode"
                label="Postal code (optional)"
                inputMode="numeric"
                autoComplete="shipping postal-code"
                value={details.postalCode}
                maxLength={5}
                error={displayError("postalCode")}
                onBlur={() => markTouched("postalCode")}
                onChange={(event) => updateDetails("postalCode", event.target.value)}
              />
            </fieldset>
            <section className="checkout-payment" aria-labelledby="checkout-payment-heading">
              <h2 id="checkout-payment-heading">Payment</h2>
              <p><strong>Cash on delivery</strong><span>Pay the order total when it arrives.</span></p>
            </section>
          </div>
          <div className="checkout-review">
            <CheckoutSummary quote={quote} showEdit={!attempt} />
            <section className="checkout-coupon" aria-labelledby="checkout-coupon-title">
              <h2 id="checkout-coupon-title">Discount code</h2>
              {appliedCode?<div className="checkout-coupon-applied"><span>{appliedCode}{quote?.promotionLabel===appliedCode?" · Applied":""}</span><Button type="button" variant="quiet" disabled={disabled} onClick={()=>{setAppliedCode("");setCoupon("");setCouponError("");setFeedback(undefined);}}>Remove</Button></div>:
              <><label htmlFor="checkout-coupon" className="checkout-muted">Have a code? Enter it here.</label><div className="checkout-coupon-controls"><input id="checkout-coupon" className="dw-control" maxLength={32} autoComplete="off" autoCapitalize="characters" spellCheck={false} value={coupon} disabled={disabled} aria-invalid={couponError?true:undefined} aria-describedby={couponError?"checkout-coupon-error":undefined} onChange={e=>{setCoupon(e.target.value.toUpperCase());setCouponError("");}} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}}/><Button type="button" variant="secondary" disabled={disabled||!coupon.trim()} onClick={()=>{const value=coupon.trim().toUpperCase();if(!details.citySlug||!mobilePhone(details.phone)){setCouponError("Enter your delivery city and mobile number first.");return;}if(!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(value)){setCouponError("Enter a valid discount code.");return;}setCouponError("");setAppliedCode(value);setFeedback(undefined);}}>Apply</Button></div>{couponError&&<p role="alert" id="checkout-coupon-error" className="checkout-feedback">{couponError}</p>}</>}
            </section>
            {!attempt && quoteResult && "error" in quoteResult && (
              <div className="checkout-feedback" role="alert">
                <p>{quoteResult.error.message}</p>
                <Button variant="secondary" onClick={quoteRequest.retry}>Refresh order summary</Button>
              </div>
            )}
            {!quote && !quoteResult && <p className="checkout-muted" role="status">Checking your cart…</p>}
            {!attempt && quote && quote.totalMinor === null && (
              <p className="checkout-muted">Select a delivery city to see your final total.</p>
            )}
            {feedback && <p role="alert" className="checkout-feedback">{feedback}</p>}
            {!locked && (
              <Button
                type="submit"
                className="checkout-submit"
                disabled={!attempt && (!quote || quote.totalMinor === null || cities.length === 0)}
                loading={sending}
                loadingLabel="Placing your order…"
              >
                {attempt ? "Retry order" : "Place order, pay on delivery"}
              </Button>
            )}
          </div>
        </form>
      )}
    </>
  );
}
