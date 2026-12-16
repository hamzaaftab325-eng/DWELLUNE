import type { ReactNode } from "react";
import { formatPkr } from "@/lib/price";
import type { CheckoutQuote } from "@/lib/checkout-contract";
import "./presentation.css";

export function Money({ minor, negative = false }: { minor: number; negative?: boolean }) {
  return <>{negative && "−"}{formatPkr(minor)}</>;
}

export function Price({ minor, previous, from = false, className = "", currentClassName = "", previousClassName = "" }: { minor: number; previous?: number; from?: boolean; className?: string; currentClassName?: string; previousClassName?: string }) {
  return <span className={`commerce-price ${className}`}><strong className={currentClassName}>{from && "From "}<Money minor={minor}/></strong>{previous !== undefined && previous > minor && <del className={previousClassName}><span className="sr-only">Reference price </span><Money minor={previous}/></del>}</span>;
}

export function Stock({ available, className = "" }: { available: boolean; className?: string }) {
  return <strong className={`commerce-stock ${className}`} data-in-stock={available}>{available ? "In stock" : "Sold out"}</strong>;
}

type SummaryRow = { label: string; value: ReactNode; className?: string };
export function SummaryList({ rows, className, announce = false }: { rows: readonly SummaryRow[]; className?: string; announce?: boolean }) {
  return <dl className={className} aria-live={announce ? "polite" : undefined}>{rows.map(row => <div key={row.label} className={row.className}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>;
}

/** Display server-authoritative quotes; never infer a payable total from the UI. */
export function QuoteSummary({ quote, mode }: { quote?: CheckoutQuote; mode: "cart" | "checkout" }) {
  const rows: SummaryRow[] = [{label:"Subtotal", value:quote ? <Money minor={quote.subtotalMinor}/> : "—"}];
  if (quote && quote.merchandiseDiscountMinor > 0) {
    rows.push({label:quote.promotionLabel ?? "Discount", value:<Money minor={quote.merchandiseDiscountMinor} negative/>, className:mode === "checkout" ? "checkout-saving" : undefined});
    if (mode === "cart") rows.push({label:"Discounted subtotal", value:<Money minor={quote.subtotalMinor-quote.merchandiseDiscountMinor}/>});
  }
  if (mode === "cart") rows.push({label:"Delivery", value:"Calculated at checkout"});
  else if (quote) {
    rows.push({label:"Delivery",value:quote.deliveryMinor === null ? "Select a city" : quote.shippingDiscountMinor > 0 ? <><s><Money minor={quote.deliveryMinor+quote.shippingDiscountMinor}/></s> <span className="checkout-saving">Free</span></> : <Money minor={quote.deliveryMinor}/>});
    if (quote.inclusiveTaxMinor !== null) rows.push({label:"Tax included in merchandise",value:<Money minor={quote.inclusiveTaxMinor}/>});
    rows.push({label:"Total to pay", value:quote.totalMinor === null ? "Pending delivery fee" : <Money minor={quote.totalMinor}/>, className:"checkout-total"});
  }
  return <SummaryList rows={rows} className={mode === "checkout" ? "checkout-totals" : undefined} announce={mode === "checkout"}/>;
}
