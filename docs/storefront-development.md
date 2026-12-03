# Storefront development

## Runtime
Use the Node and npm versions pinned in the storefront. Vercel is the only deployment target. Use the Next.js preset, Root Directory `storefront`, allow access to source files outside the root directory for shared design tokens, and run the native Next build.

```sh
cd storefront
npm ci --strict-peer-deps
npm run lint
npm run typecheck
npm run build
npm run dev
```

Use `npm run start` after building for production-like local preview. The owner workbench is loopback-only and opt-in using `DWELLUNE_UI_WORKBENCH=1`.

## Environment
Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in local or Vercel environment settings. Keep `SUPABASE_SECRET_KEY` server-only. Enable Vercel system environment variables. Optionally set `DWELLUNE_SITE_URL` to the verified production HTTPS origin.

`DWELLUNE_INDEXING_ENABLED=true` permits indexing on Vercel production only. Before activation, verify canonical URLs, approved catalog, product metadata, sitemap, robots behavior and store readiness. Previews, private and transactional routes stay noindex.

`DWELLUNE_CHECKOUT_ENABLED=true` enables COD checkout. Leave unset until approved inventory, actual city delivery coverage and fees, fulfillment and end-to-end tests are verified. Never invent shipping charges or stock.

## Verification and release
Use shared design tokens, controls in `storefront/components/ui/`, Newsreader and Instrument Sans. GSAP and Lenis remain motion tools. Respect reduced motion and accessibility. Run SQL tests in `supabase/tests/` against an isolated migrated database. See [Supabase catalog foundation](supabase-phase-3.md). Run dependency audit, lint, typecheck, build, browser and role checks before one authorized production push on main. Inspect the exact Vercel deployment revision.
