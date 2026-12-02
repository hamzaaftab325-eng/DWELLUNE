import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Alert, Button, Container, EmptyState, Input, Stack } from "@/components/ui/ui";
import { formatPkr } from "@/lib/price";
import { getOwnerOrders, sessionCookie } from "./owner-session";
import "./owner.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Owner orders",
  robots: { index: false, follow: false },
};

const orderDate = new Intl.DateTimeFormat("en-PK", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Karachi",
});

function LoginForm({ notice }: { notice?: string }) {
  const error = notice === "denied"
    ? "Sign-in was unsuccessful. Check your owner account details and try again."
    : notice === "unavailable" ? "Sign-in could not be completed. Try again in a moment." : null;

  return (
    <form className="owner-login" action="/owner/session" method="post">
      <input type="hidden" name="action" value="sign-in" />
      <Stack>
        {error && <Alert tone="error" announce>{error}</Alert>}
        <Input id="owner-email" name="email" type="email" label="Email address" autoComplete="username" maxLength={254} required />
        <Input id="owner-password" name="password" type="password" label="Password" autoComplete="current-password" maxLength={256} required />
        <div><Button type="submit">Sign in</Button></div>
      </Stack>
    </form>
  );
}

function SignOutForm() {
  return (
    <form action="/owner/session" method="post">
      <input type="hidden" name="action" value="sign-out" />
      <Button type="submit" variant="secondary">Sign out</Button>
    </form>
  );
}

type PageProps = { searchParams: Promise<{ notice?: string | string[] }> };

export default async function OwnerOrdersPage({ searchParams }: PageProps) {
  const [{ notice }, cookieJar] = await Promise.all([searchParams, cookies()]);
  const token = cookieJar.get(sessionCookie)?.value;
  const result = await getOwnerOrders(token);

  return (
    <>
      <header className="owner-orders-header">
        <Container className="owner-orders-bar">
          <Link className="owner-orders-brand" href="/">Dwellune</Link>
          {token && <SignOutForm />}
        </Container>
      </header>
      <main className="owner-orders-main" id="main" tabIndex={-1}>
        <Container>
          <h1 className="display-heading">{result.kind === "denied" ? "Owner sign-in" : "Recent orders"}</h1>
          {result.kind === "denied" && <LoginForm notice={typeof notice === "string" ? notice : undefined} />}
          {result.kind === "unavailable" && (
            <EmptyState title="Orders couldn’t load" description="Refresh this page to try again." />
          )}
          {result.kind === "loaded" && (
            result.orders.length === 0 ? (
              <EmptyState title="No orders yet" description="New cash-on-delivery orders will appear here." />
            ) : (
              <ul className="owner-orders-grid" aria-label="Recent cash-on-delivery orders">
                {result.orders.map((order) => (
                  <li key={order.reference} className="owner-order">
                    <div className="owner-order-summary">
                      <div>
                        <h2>{order.reference}</h2>
                        <time dateTime={order.createdAt}>{orderDate.format(new Date(order.createdAt))}</time>
                      </div>
                      <div>
                        <strong>{formatPkr(order.totalMinor)}</strong>
                        <p className="owner-order-status">{order.orderStatus} · {order.paymentStatus}</p>
                      </div>
                    </div>
                    <details>
                      <summary>Delivery details</summary>
                      <dl className="owner-order-delivery">
                        <div><dt>Recipient</dt><dd>{order.recipientName}</dd></div>
                        <div><dt>Phone</dt><dd>{order.phone}</dd></div>
                        <div><dt>Address</dt><dd>{order.address}, {order.city}{order.postalCode ? ` ${order.postalCode}` : ""}</dd></div>
                      </dl>
                    </details>
                  </li>
                ))}
              </ul>
            )
          )}
        </Container>
      </main>
    </>
  );
}
