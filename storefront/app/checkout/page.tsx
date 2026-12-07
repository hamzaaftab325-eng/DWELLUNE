import { isCheckoutEnabled } from "@/lib/checkout-config";
import type { Metadata } from "next";
import { StorefrontShell } from "@/components/storefront/storefront-shell-server";
import { publicSettings } from "@/lib/public-settings";
import { ActionLink, Container, EmptyState } from "@/components/ui/ui";
import { Checkout } from "./checkout";
import "./checkout.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
};

export default async function CheckoutPage() {
  const enabled=isCheckoutEnabled()&&(await publicSettings())?.ordering_allowed===true;
  return (
    <StorefrontShell showCart={isCheckoutEnabled()}>
      <main id="main" tabIndex={-1} className="checkout-page">
        <Container>
          {enabled?<Checkout/>:<><h1 className="display-heading">Checkout</h1><EmptyState title="Ordering is temporarily unavailable" description="You can continue browsing or review your saved cart. New orders are currently suspended." action={<ActionLink href="/cart">Return to cart</ActionLink>}/></>}
        </Container>
      </main>
    </StorefrontShell>
  );
}
