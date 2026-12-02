# Storefront development

The Phase 1 Next.js App Router and Workers app is in `storefront/`. The repository-root Pages preview is the original design-system reference.

Use Node.js 26.13.1 and npm 12.2.3, as pinned in the storefront. If the Node distribution bundles an older npm, install the pinned npm with `npm install --global npm@12.2.3` before running setup. From the repository root:

```sh
cd storefront
npm ci --strict-peer-deps
npm run lint
npm run typecheck
npm run dev:next
```

For a local preview of the production Workers build, run these commands from `storefront/` after stopping the development server:

```sh
npm run build
npm run start -- --host 127.0.0.1
```

`npm run dev -- --host 127.0.0.1` runs the Workers development preview. The homepage and category navigation render without service credentials. Catalog routes require the configured Supabase bindings and migrations. `npm audit` checks the resolved dependency tree against the registry's known advisories.

The Workers build follows Cloudflare's vinext scaffold, including its release-candidate tooling. ESLint uses the Next.js and React Hooks plugins directly. TypeScript stays within the installed parser's supported range. The lockfile includes a scoped `fflate` security override for the `satori` dependency. Recheck the override when upgrading the adapter.

The app uses the existing root design tokens, the approved SVG, and local font files extracted from the approved design-system assets. The corresponding font notices are bundled. When updating the master logo, update the storefront copy from that approved asset.

The foundation is marked noindex. Its response headers include embedding restrictions, nosniff, a referrer policy, disabled unused browser permissions, and a baseline Content Security Policy. Apply and test a script policy when the production integration set is defined. Keep service credentials in Cloudflare secret bindings when those services are introduced.

## Shared components

The root `tokens.css` supplies the same brand values to the design preview and the app. Keep reusable controls in `storefront/components/ui/` and page composition in the relevant storefront or owner layout.

| Components | Usage |
| --- | --- |
| `Container`, `Stack` | Use Container for content width and Stack for vertical spacing. |
| `Button`, `ActionLink` | Use Button for actions and ActionLink for navigation. Reserve the primary variant for the main action. Use the loading state for pending actions. |
| `Field`, `Input`, `Select` | Use stable IDs, visible labels, hints, and errors. The controls associate hints and errors with the field for assistive technology. |
| `Badge`, `Alert`, `Skeleton`, `EmptyState` | Use badges for short labels, alerts for messages, skeletons for pending content, and empty states when results are absent. Announce dynamic messages with the Alert announcement option. |
| `Dialog`, `Drawer` | Use the shared overlay for modal tasks or mobile navigation. Provide a specific title and trigger label. |

From `storefront/`, run `DWELLUNE_UI_WORKBENCH=1 npm run dev:next` and open [the component preview](http://127.0.0.1:3000/ui-preview) or [the owner workspace preview](http://127.0.0.1:3000/ui-preview/owner). Both routes require the opt-in flag and a loopback host. Leave the flag unset on deployed environments. These screens show controls and empty states without sample products or orders.

GSAP runs overlay transitions on demand. Lenis enhances wheel scrolling on the storefront for fine pointers. Keyboard and anchor navigation use the browser, and reduced-motion visitors retain native behavior.

See the [Supabase catalog foundation](supabase-phase-3.md) for local database setup, roles and the catalog read API. Apply the Phase 4 public listing migration before deploying the storefront. Run `supabase/tests/phase4_catalog_listing.sql` against a disposable database with `psql -v ON_ERROR_STOP=1`. The verification inserts fixtures inside a rolled-back transaction.

`/collections` and its category pages list approved products only. Product and sitemap images use same-origin `/catalog-media/` URLs. The Worker authorizes each image through the guest Storage policy and streams the bytes from the private bucket. The homepage photography illustrates categories. Catalog products and their images come from Supabase.

The storefront sends `noindex` on its current Workers address. The canonical origin configured in `storefront/lib/storefront-seo.ts` must match the selected public storefront URL before indexing gets enabled.

The Phase 1 GitHub release uses Cloudflare's `[CF-Pages-Skip]` commit prefix so the existing Pages project skips this deployment. Before a later push that triggers Pages, confirm that it publishes only the static design preview, or disable automatic deployments for that project. Configure the storefront as a Workers project based in `storefront/` and verify the deployed revision after an authorized release.

## Phase 5 cash-on-delivery checkout

Cart and checkout use /cart and /checkout. The browser persists SKU and quantity only. The server quotes prices and delivery in PKR and then confirms the same total, saves the order snapshot, and updates stock in one database transaction. A retry from the same checkout page reuses the same request ID. The /owner route shows recent orders to authenticated store owners.

For isolated testing, apply the Phase 5 migrations to a disposable Supabase database. Configure the existing Supabase bindings plus a server-only SUPABASE_SECRET_KEY and set DWELLUNE_CHECKOUT_ENABLED=true in the local environment. Use isolated products, stock, owner accounts and delivery rules. Checkout rejects an inactive or unlisted city.

Real ordering defaults to disabled. Configure a published product, stock, and verified city coverage and fees before opening checkout. Keep the Supabase secret in the Worker secret binding, outside the repository and all browser bundles.

## Vercel deployment

Import DWELLUNE with storefront as the Root Directory and keep source files outside that directory available so Next.js can load the shared tokens.css. Use the Next.js preset and Node.js 26.x. The project configuration runs the native Next.js build on Vercel. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY for the catalog and owner sign-in. Enable Vercel system environment variables so metadata uses the project's production URL.

Leave DWELLUNE_CHECKOUT_ENABLED unset until orders are ready. Set SUPABASE_SECRET_KEY only as a server-side secret when enabling checkout.
