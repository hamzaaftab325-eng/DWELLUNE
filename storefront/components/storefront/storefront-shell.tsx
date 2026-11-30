import Link from "next/link";
import type { ReactNode } from "react";
import { Container } from "@/components/ui/ui";
import { Drawer } from "@/components/ui/overlay";
import { BrowseMotion } from "./browse-motion";
import "lenis/dist/lenis.css";
import "./storefront-shell.css";

function StoreNavigation({ label, className }: { label: string; className?: string }) {
  return (
    <nav aria-label={label} className={className}>
      <ul className="store-nav-list">
        <li><Link href="/" aria-current="page">Home</Link></li>
        <li><a href="#explore">Explore</a></li>
      </ul>
    </nav>
  );
}

export function StorefrontShell({ children }: { children: ReactNode }) {
  return (
    <div className="storefront-shell">
      <header className="store-header">
        <Container className="store-header-inner">
          <Link className="store-wordmark" href="/">Dwellune</Link>
          <StoreNavigation label="Main navigation" className="store-desktop-nav" />
          <div className="store-mobile-nav">
            <Drawer title="Navigation" triggerLabel="Menu" closeOnLink>
              <StoreNavigation label="Main navigation" />
            </Drawer>
          </div>
        </Container>
      </header>
      {children}
      <footer className="store-footer">
        <Container className="store-footer-inner">
          <Link className="store-wordmark" href="/">Dwellune</Link>
          <StoreNavigation label="Footer navigation" />
        </Container>
      </footer>
      <BrowseMotion />
    </div>
  );
}
