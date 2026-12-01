# Supabase catalog foundation

Phase 3 adds the schema, permissions and read-only catalog API. Product pages, checkout, order management and an interactive owner dashboard follow in later phases.

## Local verification

Use a disposable Supabase stack with the project’s migrations and a local PostgreSQL client. From the repository root, initialize the local configuration if needed and start the stack.

```sh
supabase init
supabase start
supabase migration up
```

Use the local Database URL from `supabase status` when running the transactional SQL checks in `supabase/tests/`. Use `psql -v ON_ERROR_STOP=1 -f <test-file>` with that local connection. Keep verification databases, Auth redirect URLs, credentials and storage separate from the hosted DWELLUNE project.

Set `SUPABASE_URL` to the Supabase API origin and `SUPABASE_PUBLISHABLE_KEY` to the project's publishable key. For native Next.js use `storefront/.env.local`. For the local Workers runtime use `storefront/.dev.vars`. Both files are ignored by Git. The Cloudflare config declares the same binding names for the production Worker. Set them in the intended Cloudflare environment during an authorized release. Use the project's publishable key and keep any elevated Supabase credentials separate from storefront code.

## Data and permissions

| Data | Guest | Signed-in customer | Owner |
| --- | --- | --- | --- |
| Catalog | Read approved, published products and eligible variants | Same published catalog | Manage catalog records |
| Product images | Read or sign media linked to a publishable product | Same published media | Manage catalog media in the private bucket |
| Inventory | Availability flag in catalog response | Same availability | Read balances and history, adjust using the stock function |
| Delivery | Read active rules | Read active rules | Manage rules |
| Profiles and addresses | No access | Manage own records | Read when needed for store operations |
| Owner membership | No access | No access | An authorized database operator grants membership to a verified Auth UUID |

Grant owner membership by verified Supabase Auth user ID in `dwellune_private.owner_accounts`. Check that the identity belongs to the designated owner before granting access. Handle the account invitation through Auth once the mailbox is confirmed. Keep passwords and Supabase management credentials outside the repository. The public API never accepts a customer or owner session and always reads as the guest role.

## Catalog contract

`GET /api/catalog/<product-slug>` returns an approved product's display copy, specs, category, SEO metadata, variants and signed images. Prices use integer PKR minor units. For example, the test amount of 849000 minor units represents PKR 8,490. Variants expose an availability flag. The response omits exact balances, ledger records and private customer data.

Product slugs use lower-case letters, numbers and hyphens. Media paths have a single product directory and a JPEG, PNG or WebP filename. Signed links expire after five minutes, so fetch a fresh catalog response when needed. The API sets `Cache-Control: private, no-store` and gives the same 404 response for draft and missing products. Invalid slugs return 400, missing configuration returns 503, and provider failures return 502.

## Product approval

Source SKU, specs, stock and price from the approved product record and add at least one validated catalog image. Keep records in draft while checking the physical sample, measurements, pricing and ownership or usage rights for the images. Use the Mehr lamp concept and the proposed price only in the disposable verification environment. The tests use synthetic stock and a local-only approval to exercise the published path.

## Release

Run the migrations and role tests in verification first. Confirm that the guest API returns the approved record and its image, and that draft data and another customer’s records stay private. Confirm the owner identity and environment settings before any authorized production changes. For Phase 4, use stable crawlable images and canonical URLs for public product pages, and keep structured data aligned with the rendered catalog.
