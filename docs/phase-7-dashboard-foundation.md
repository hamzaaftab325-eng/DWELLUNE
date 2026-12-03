# Phase 7 — Admin design foundation and overview

Scope: shared admin navigation, header, command search, mobile navigation, typography, components, overview metrics, charts and operational links. All inner management workflows remain functionally unchanged for phases 8–14.

Design: use the supplied glass-dashboard as a reference for layered surfaces, density, navigation, reporting and accessible dialogs; use Dwellune's existing tokens and fonts, a restrained dark navigation rail and warm neutral work area. No sample metrics, invented integrations, external reference photography, inline JSX style props, embedded style blocks or CSS-in-JS. Use external stylesheets and native SVG geometry for data charts. The overview needs no animation library; the storefront retains its existing GSAP and Lenis implementation.

Acceptance: real owner RPC data, correctly labelled PKR figures and 7/30/90-day periods, CSV export, accessible chart table, working section navigation and command search, mobile navigation, sign-out, focus management, responsive layouts, clear empty states, no change to commerce or database permissions. Verify lint, typecheck, build, browser QA and exact candidate diff before release.

## Verification evidence

Node 26.13.1, npm 12.2.3: clean npm ci, ESLint, TypeScript, Next production build, npm audit (zero reported vulnerabilities), and diff checks passed. Isolated Chromium used a read-only snapshot of the actual owner workspace RPC responses, with a test-only Auth/REST adapter. All seven views at 320, 390, 768, 1024 and 1440 px passed overflow and browser-error checks; automated WCAG A/AA scans of desktop and mobile passed. Reporting filters, date inspection, CSV download, mobile navigation, command search, Escape dismissal and sign-out passed. Additional local-only nonzero reporting fixtures exercised SVG charts and amount formatting. Overview DOM contains no inline style attributes in empty and nonzero states. No live data or permissions changed. Recharts and its unused react-is direct dependency were removed along with 38 packages. The exact Dwellune Quality System skill and specialist subagents were unavailable; direct review followed AGENTS.md. Live owner sign-in requires the owner's own password and is separate from isolated QA.

## Visual refinement

Replaced the full-height dark rail with a floating warm-white glass navigation surface, compact global header, single market context, consistent KPI tiles, real zero-baseline charts with axes and date inspection, and a denser operational layout. No synthetic sales, new libraries, backend mutations, inline styles or publication bypasses.

Refinement verification: clean lint, typecheck, production build, npm audit and diff checks. Isolated Chromium reviewed all seven sections at 320, 390, 768, 1024 and 1440 px; desktop/mobile automated WCAG A/AA audits returned no findings. Real owner RPC snapshot remained read-only. Populated charts were verified using local-only fixtures, including date selection, resizing and zero inline overview styles. Desktop and mobile screenshots were reviewed and chart label size/height corrected. No backend, product publication, authentication or dependency changes. Exact custom quality skill and specialist subagents remain unavailable.
