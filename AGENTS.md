# Dwellune contributor instructions

Apply this file from the start of every task in this repository. Read it before changing code, then inspect the current files, Git status, and latest main commit. Follow relevant instructions in subdirectories. Preserve unrelated work. If a requirement conflicts with platform rules or an explicit user decision, surface the conflict before taking the affected action.

## Before every task

- Load **Dwellune Quality System** (`dwellune-quality-system`) before planning, implementing, or reviewing any Dwellune task. Read its `SKILL.md` first and open the bundled references relevant to the task. If native skill discovery is unavailable, read the complete project attachment `dwellune-quality-system.zip` or a verified extracted copy. Apply current repository deployment rules (native Next.js on Vercel), and use only GSAP and Lenis for motion; these override the older Cloudflare and optional Motion references in version 2.1.
- Use the skill to define observable acceptance criteria and choose the appropriate verification checks. Apply the repository rules and the current request when deciding scope and release authorization.
- If the skill is unavailable, report that limitation and follow this file for work you can verify. Hold release if any required check is blocked.

## Work and release

- Work on `main`. Do not create branches, pull requests, or preview commits. Use local working changes for previews and reviews.
- Keep the change within the requested scope. Reuse the design system and existing logic. Avoid placeholder files, dead code, and unrelated rewrites.
- Verify facts from the project or authoritative sources. Label demo products, prices, copy, and metrics as samples. Never invent live inventory, supplier claims, delivery promises, test results, or credentials.
- Push only when the user has authorized release. After the final review passes, stage only the intended files, make one production commit, and push it once to `main`. Never force-push. If main moved, reconcile and rerun affected checks before attempting release. Verify the published commit and check the resulting deployment when available.

## Production standards

- Put styling in shared stylesheets, CSS modules, or the project's established utilities. No inline styles, embedded style blocks, or one-off color and spacing values where a token applies.
- Use Dwellune's published tokens, Newsreader headings, and Instrument Sans for shopping and admin UI. Antique gold is the primary action color. Yellow is a highlight. Preserve the approved wordmark and artwork.
- Build semantic, responsive interfaces with keyboard access, visible focus, descriptive labels, readable contrast, and clear loading, empty, error, and success states. Respect reduced motion. Make every visible control behave as described.
- Keep prices in PKR and validate order totals and inventory on the server when implementing commerce. Enforce customer and owner permissions server-side. Keep secrets out of source and browser code. Isolate demo data and integrations from real customer data and fulfillment.
- Before adding a dependency, check that it solves a real need and works in the native Next.js and Vercel runtime. Use appropriate image dimensions and formats, load assets efficiently, and avoid unnecessary client-side code.

## Delegate and review

- Use specialist subagents when available for independent work. Assign each agent a concrete result and distinct file ownership. The lead agent integrates changes, verifies findings, and owns the release. Subagents must not commit or push.
- **Design and frontend** reviews brand consistency, visual hierarchy, mobile/desktop layout, and component behavior.
- **Backend and data** reviews Supabase permissions, input validation, stock and order consistency, and failure handling when in scope.
- **QA and deployment** independently checks acceptance criteria, accessibility, deployment compatibility, and regression risk.
- If subagents cannot run, perform the relevant independent review passes yourself and disclose the limitation.

## Quality loop

1. Define observable acceptance criteria for the task before implementation.
2. Build the change and preview it locally. For UI changes, review actual screens on mobile and desktop, including keyboard navigation and changed states.
3. Before final verification, clean up the code you changed. Use descriptive names, straightforward control flow, and established project patterns. Remove unused imports, dead paths, debug logging, temporary test routes, placeholder code, and generated files introduced during the task. Preserve unrelated work.
4. Run the relevant lint, type checks, build, and functional tests that exist for the project. Exercise the normal user flow and meaningful edge cases. Review the diff for scope, secrets, and accidental files.
5. Compare the result with the acceptance criteria. Fix any issue that prevents a 10/10 outcome, then rerun affected checks and review the final diff. Repeat until the criteria pass.
6. Treat 10/10 as an evidence standard. Never claim an unrun or failed check passed. If a required check remains blocked, report the blocker and hold the production push.
