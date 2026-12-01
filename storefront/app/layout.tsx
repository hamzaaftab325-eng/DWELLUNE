import type { Metadata } from "next";
import type { ReactNode } from "react";
import { isStorefrontIndexable, storefrontOrigin } from "@/lib/storefront-seo";
import "./fonts.css";
import "../../tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(storefrontOrigin),
  title: { default: "Dwellune | The Details That Make a Home", template: "%s | Dwellune" },
  description: "Lighting, indoor plants and décor for Pakistani homes.",
  robots: { index: isStorefrontIndexable(), follow: isStorefrontIndexable() },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en-PK">
      <body>
        <a className="skip-link" href="#main">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
