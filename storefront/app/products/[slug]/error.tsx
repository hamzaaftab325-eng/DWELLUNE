"use client";

import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { ActionLink, Button, Container } from "@/components/ui/ui";
import styles from "./product.module.css";

export default function ProductError() {
  return (
    <StorefrontShell>
      <main id="main" tabIndex={-1} className={styles.page}>
        <Container className={styles.errorState}>
          <h1>We couldn’t load this product</h1>
          <p>Please try again in a moment.</p>
          <div className={styles.errorActions}>
            <Button onClick={() => window.location.reload()}>Try again</Button>
            <ActionLink href="/" variant="quiet">Back to home</ActionLink>
          </div>
        </Container>
      </main>
    </StorefrontShell>
  );
}
