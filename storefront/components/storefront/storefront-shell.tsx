import Link from "next/link";
import type { ReactNode } from "react";
import { CartLink } from "@/components/commerce/cart-add";
import { Container } from "@/components/ui/ui";
import { Drawer } from "@/components/ui/overlay";
import { categories } from "@/lib/storefront-categories";
import { BrowseMotion } from "./browse-motion";
import "lenis/dist/lenis.css";
import "./storefront-shell.css";

type NavigationProps = {
  label: string;
  className?: string;
  currentCategory?: string;
  showShopAll?: boolean;
};

function StoreNavigation({ label, className, currentCategory, showShopAll }: NavigationProps) {
  return (
    <nav aria-label={label} className={className}>
      <ul className="store-nav-list">
        {showShopAll && <li><Link href="/collections">Shop all</Link></li>}
        {categories.map(({ slug, name }) => (
          <li key={slug}>
            <Link href={`/collections/${slug}`} aria-current={currentCategory === slug ? "page" : undefined}>
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function StorefrontShell({
  children,
  currentCategory,
  showCart = false,
  settings,
}: {
  children: ReactNode;
  currentCategory?: string;
  showCart?: boolean;
  settings?: {profile:Record<string,string>;policies:Record<string,string>;ordering_allowed:boolean}|null;
}) {
  const profile=settings?.profile??{};
  const name=profile.business_name||"Dwellune";
  return (
    <div className="storefront-shell">
      <header className="store-header">
        <Container className="store-header-inner">
          <Link className="store-logo-link" href="/" aria-label={name+" home"}>
            {/* The approved SVG has intrinsic dimensions and is served unchanged. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/dwellune.svg" alt="" width={941} height={400} />
          </Link>
          <StoreNavigation label="Main navigation" className="store-desktop-nav" currentCategory={currentCategory} />
          <Link className="store-shop-link" href="/collections">Shop all <span aria-hidden="true">→</span></Link>
          {showCart && <CartLink className="store-cart-link" />}
          <div className="store-mobile-nav">
            <Drawer title="Navigation" triggerLabel="Menu" closeOnLink>
              <StoreNavigation label="Main navigation" currentCategory={currentCategory} showShopAll />
            </Drawer>
          </div>
        </Container>
      </header>
      {children}
      <footer className="store-footer">
        <Container className="store-footer-inner">
          <div>
            <Link className="store-wordmark" href="/">{name}</Link>
            <p>{profile.description||"The Details That Make a Home"}</p>
            {profile.support_email&&<p><a href={"mailto:"+profile.support_email}>{profile.support_email}</a></p>}
            {profile.support_phone&&<p><a href={"tel:"+profile.support_phone}>{profile.support_phone}</a></p>}
            {profile.whatsapp&&<p><a href={"https://wa.me/"+profile.whatsapp.replace(/^\+/,"")}>WhatsApp support</a></p>}
            {profile.business_hours&&<p>{profile.business_hours}</p>}
            {settings&&Object.keys(settings.policies).length>0&&<nav aria-label="Store policies"><ul className="store-nav-list">{([["privacy","Privacy"],["terms","Terms"],["shipping","Shipping"],["returns","Returns"]] as const).filter(([key])=>settings.policies[key]).map(([key,label])=><li key={key}><Link href={"/policies/"+key}>{label}</Link></li>)}</ul></nav>}
          </div>
          <StoreNavigation label="Footer navigation" />
        </Container>
      </footer>
      <BrowseMotion />
    </div>
  );
}
