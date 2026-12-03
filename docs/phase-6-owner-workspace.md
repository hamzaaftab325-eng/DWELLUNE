# Phase 6 — Owner workspace

## Scope

The authenticated owner workspace at /owner provides analytics, product drafts and manifest import, category management, private product media, variants, stock adjustments, orders, guest-order customer notes/history, delivery rules and private operational preferences. Currency is PKR; reporting dates use Asia/Karachi. Registered account totals are reported separately from ordering contacts.

## AI-assisted product creation

Prepare a JSON manifest with name, slug, description, seo_title, seo_description and string-valued specifications. Select an existing category and import it as a draft. Import never publishes, creates inventory, or invents pricing. Upload each approved image through the connected Cloudinary AI workflow or configured owner media form, with descriptive alt text and correct asset provenance. Attach an existing authenticated WebP asset with its immutable asset ID, public ID, version and signed original URL. Verify the physical product, supplier specifications, price, actual availability and media before publication. Configure a confirmed variant and stock balance. Publication requires explicit confirmation, active category, existing storage media and a configured active variant/inventory balance. Concept artwork is not a supplier photograph.

## Security and storage

Use the owner session token and publishable key, not an exposed secret key. All workspace RPCs enforce owner membership and RLS. Cloudinary is the default upload provider; legacy Supabase media remains readable. Direct Cloudinary uploads require CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET as server-only variables. The connector-import flow requires CLOUDINARY_CLOUD_NAME and a dedicated DWELLUNE_MEDIA_PROXY_TOKEN; signed imported originals are held in a private table and only resolved for the owner or the authorized server when the product is public. The read capability does not grant catalog writes or access to unpublished images. Never publish the token or signed original URLs. Direct binary upload accepts JPEG, PNG or WebP up to 3.5 MB and converts Cloudinary images to authenticated WebP. Removal is restricted to draft/archived products. Provider deletion requires the appropriate credentials; an unlinked Cloudinary asset may remain in the media library for reconciliation. Never delete Supabase storage metadata directly. Ambiguous network failures must be reviewed before repeating an upload. Cancellation restores reserved inventory in one database transaction; COD settlement is restricted to delivered orders.

## Verification

From storefront, run npm ci --strict-peer-deps, npm run lint, npm run typecheck, npm run build and npm audit --audit-level=high. Run all SQL migrations and supabase/tests/phase*.sql only in a disposable Supabase database. Never run rollback fixture suites in production.

The candidate was checked on Node 26.13.1/npm 12.2.3. All six migrations and four SQL suites passed in a disposable PGlite PostgreSQL environment with minimal Auth/Storage schema adapters. HTTP and Chromium tests exercised sign-in, report periods/CSV, draft import, image upload and private preview, variant pricing, stock adjustments, delivery rates, search, settings, sign-out and all seven workspace views at 1440, 768 and 390 pixels. These are local tests using test-only Auth/Storage adapters, not verification of a live owner session or the production Storage service. No test fixtures were inserted into the live database.

## Release

Before release, verify the exact candidate tree, current main, target Vercel project, live Supabase permissions, migration readiness, and the remaining production acceptance checks in AGENTS.md. Apply the additive migration only as part of an authorized verified release. Do not change checkout or indexing safety switches merely to launch an admin update. Use one production commit to main after the release gate passes. The draft product media transfer and live authenticated acceptance remain separate from local upload-handler verification.
