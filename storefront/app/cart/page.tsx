import { isCheckoutEnabled } from "@/lib/checkout-config";
import type { Metadata } from "next";
import { StorefrontShell } from "@/components/storefront/storefront-shell-server";
import { Container } from "@/components/ui/ui";
import { Cart } from "./cart";
import "./cart.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cart",
  robots: { index: false, follow: false },
};

export default function CartPage() {
  return (
    <StorefrontShell showCart={isCheckoutEnabled()}>
      <main id="main" tabIndex={-1} className="cart-page">
        <Container>
          <h1 className="display-heading">Your cart</h1>
          <Cart />
        </Container>
      </main>
    </StorefrontShell>
  );
}
