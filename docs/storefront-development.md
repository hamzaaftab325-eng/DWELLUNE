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

`npm run dev -- --host 127.0.0.1` runs the Workers development preview. The foundation screen needs no service credentials. `npm audit` checks the resolved dependency tree against the registry's known advisories.

The Workers build follows Cloudflare's vinext scaffold, including its release-candidate tooling. ESLint uses the Next.js and React Hooks plugins directly. TypeScript stays within the installed parser's supported range. The lockfile includes a scoped `fflate` security override for the `satori` dependency. Recheck the override when upgrading the adapter.

The app uses the existing root design tokens, the approved SVG, and local font files extracted from the approved design-system assets. The corresponding font notices are bundled. When updating the master logo, update the storefront copy from that approved asset.

The foundation is marked noindex. Its response headers include embedding restrictions, nosniff, a referrer policy, disabled unused browser permissions, and a baseline Content Security Policy. Apply and test a script policy when the production integration set is defined. Keep service credentials in Cloudflare secret bindings when those services are introduced.

The Phase 1 GitHub release uses Cloudflare's `[CF-Pages-Skip]` commit prefix so the existing Pages project skips this deployment. Before a later push that triggers Pages, confirm that it publishes only the static design preview, or disable automatic deployments for that project. Configure the storefront as a Workers project based in `storefront/` and verify the deployed revision after an authorized release.
