import { isCheckoutEnabled } from "@/lib/checkout-config";
import type { Metadata } from "next";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { Container } from "@/components/ui/ui";
import { Checkout } from "./checkout";
import "./checkout.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
};

export default function CheckoutPage() {
  return (
    <StorefrontShell showCart={isCheckoutEnabled()}>
      <main id="main" tabIndex={-1} className="checkout-page">
        <Container>
          <Checkout />
        </Container>
      </main>
    </StorefrontShell>
  );
}
