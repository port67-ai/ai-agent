# Verification

## Documentation baseline
Run `python3 scripts/check_docs_governance.py --base <base-commit>` and `git diff --check`. Python 3 and Git suffice; no package installation or service credentials required. The baseline PRD hash can be compared with docs/reference/PROVENANCE.md.

## Application
Existing scripts: `npm run lint`, `npm run build`, `npm run dev`. Inspect required environment variables before running. No application tests, build, deployment or security certification are implied by documentation checks. Future code changes require checks matched to affected behaviour; implement Factory acceptance suites from PRD section 18 incrementally.

## Evidence rule
Record command, result, date, environment and tested commit/CI run before marking VERIFIED. Structural checks cannot prove truthful narrative, runtime correctness or harness compliance.

## CHG-0004 automated acceptance
`npm test` now includes all existing suites and Factory domain, persistence/concurrency, API/auth/invitation, portal-rendering, research failure/recovery, isolated login rate-limit and lazy legacy-Firebase import tests. Stubbed provider transport tests verify billing evidence and schema handling without paid calls. `npm run check:factory` is scoped lint; existing unrelated lint debt is not silently declared fixed. `npm run test:browser` exercises a running app on desktop/mobile: synthetic research, direction approval, three production drafts, customer asset approvals, SVG download, learning and overflow/contrast checks. Set PORT67_TEST_ORIGIN/CHROMIUM_PATH if needed. See MVP_VERIFICATION.md for the final execution record.

Live-foundation checks and limits: FOUNDATION_VERIFICATION.md. npm run audit:security gates high/critical findings; moderate findings remain tracked. Browser includes setup/consent/revocation; cloud/model transport is stubbed and must be smoke-tested separately.

CHG-0009 tests: npm test includes provider/identity/account/API/storage-schema/metering/campaign/archive contracts. npm run test:firestore uses demo-only Firestore emulator with Java21 and verifies real Admin persistence/transactions and browser-deny rules; CI runs it. npm run test:browser includes synthetic journey plus explicit account/admin UI fixtures. No mock is live acceptance; cloud/provider checks still required. Evidence ACCOUNTS_VERIFICATION.md.

CHG-0010: factory-account-errors.test.ts validates allowlisted diagnostics and no raw-error leaks/unknown-user enumeration. Account browser test reproduces auth-config503 with zero Firebase requests, then a mocked Firebase OPERATION_NOT_ALLOWED response with a specific setup message. Fixtures use fake credentials only and do not establish real sign-up activation.


## CHG-0082 customer task plans

`npm test` includes `factory-task-plan.test.ts`, `factory-task-plan-api.test.ts` and `factory-task-plan-ui.test.tsx`. These cover relevance, DAG validation, versioned overrides, role isolation, static-only production, manual task completion, review holds/pending rework, explicit retry boundaries, stale research/reviewer results with retained paid usage and local restart reconstruction. Existing campaign/scoping/auto-start fixtures now assert the selected five-researcher path where appropriate; video campaigns explicitly collect video evidence before drafting.

`npm run test:browser` includes `factory-task-plan-browser.cjs`. With a local app running at `PORT67_TEST_ORIGIN` (default localhost:3000), it uses explicit synthetic API fixtures and the real transition engine to test the task board, agent checkbox edits, reason/version save, history and desktop/mobile rendering. It does not call a paid provider. Screenshots live in ignored `work/screenshots/`.


## CHG-0083 AI planning and medium selection

`npm test` includes planner/medium contracts, metered planning runs, API journey, UI rendering and all-provider output-limit tests. New tests cover complete public brief context, approved agents/methods, accepted linked citations, no fabricated figures, requested-output preservation, stale paid result usage, scope bypass/caching, producer scope overrides, expected recommendation/evidence checks and selective craft dependencies. `npm run test:browser` additionally runs `factory-ai-planning-browser.cjs`, a synthetic fixture using real validators/transition code to confirm visible hypotheses, gap proposals, alternative medium evidence and a versioned producer decision. Screenshots are ignored intermediates in work/screenshots. These do not establish real campaign effectiveness.

## CHG-0084 acceptance
New suites: factory-specialists, factory-specialist-legacy, factory-performance, factory-performance-planning, factory-performance-api and factory-performance-ui. They cover catalogue/method availability, persisted seven-role scoping, producer-only capture/review/carry, customer privacy, dates/counts/zero denominators/CSV quoting, history freshness, rejected-history hypothesis exclusion and historical citations. Existing AI browser journey now enters and reviews results, replans, refreshes medium selection and checks observed-performance citations. Transport is simulated; no paid performance claim or live advertising-platform integration is tested.

Additional regressions cover concurrent feedback rejection during a paid planner call (stale result discarded, usage retained), compact freshness fingerprints, and post-direction feedback preserving existing planning gates while source-evidence changes remain stale.


## CHG-0104 acceptance
New suites, all in `npm test`: factory-customers (validation, commands, limits, file type detection, website link reading), factory-customers-site (address safety, redirects, size and type limits, with network and DNS injected), factory-customers-api (roles, validation, uploads, private storage, authorisation, audit) and factory-customers-ui (the three-entry shell, access, editor render). The site safety tests were mutation-checked. A scratch jsdom run of the real components against the real handler was also used once and is not in the repository; it would need jsdom added as a dev dependency to be kept. Browser tests, the Firestore emulator and Firebase Storage were not run, and Find from website has not touched a real site. Commands: `npm test`, `npm run check:factory`, `npx tsc --noEmit`, `npm run build`, `python3 scripts/check_docs_governance.py --base origin/main`.

## CHG-0107 acceptance
tests/factory-commissions.test.ts (rules, commands, baseline), factory-commissions-api.test.ts (routes, roles, limits) and factory-commissions-ui.test.tsx (inputs 1, 3, 4, 5 and no Input 2, locked secondary checks, evidence basis, confirm ticks, baseline gaps). Manual: open /workspace, Projects, create a project with only a name, fill an input, add evidence, open Inspiration baseline.

## CHG-0108 acceptance
tests/factory-brand-intel.test.ts (parsing, citations, intake withholds unauthorised text, four ledger rows, verbatim red lines, failed run never current, single run at a time, version cap, interrupted run, not-configured refusal) and factory-brand-intel-ui.test.tsx. Manual live check: set PORT67_RESEARCH_ENABLED=true and keys, open /workspace, Customer account, press Submit and run Brand Intelligence, then compare the dossier with the brand's real site and check the cost on the admin costs page.

## CHG-0109 acceptance
factory-customers-ui (collapsibles, chips, Add button, dossier slot below red lines), factory-customers-api (PDF served inline, private, no-store), factory-brand-intel (section 7 prompt wording, 5 ledger rows) and factory-brand-intel-ui (verify-first callout, red line cards, source chips). Manual: open a filled account, confirm the three sections are closed and keep their state after Save; Add a PDF; click its chip.

## CHG-0110 acceptance
tests/factory-audience-agent.test.ts (needs a dossier, draft mapped to the five answers, nothing saved, audit line, ledger row on the commission, bad JSON and provider failure leave answers unchanged, unconfigured not charged) and the Generate from AI assertions in factory-commissions-ui. Manual: after a Brand Intelligence run, open a project, press Generate from AI on Input 4, review, Save answers.

## CHG-0111 acceptance
factory-commissions (age group save, merge, clear, selection rules, baseline), factory-commissions-api and factory-audience-agent (per-group prompt, under-18 note, one ledger row per group, invalid group refused, tolerant parsing, cut-off message) and factory-commissions-ui (tabs, ranges, selection).

## CHG-0113 acceptance
factory-commission-agents (prompts kept, placeholders, mapping, grounded call, red lines, notes, nothing auto-saved, failures, model and prompt changes used by the next run, reset, output rules cannot be edited away) and factory-agent-ui. Manual: open Projects, enter the product, press Generate from AI on Input 1 and 3, open AI agent, change model and prompt.

## CHG-0114 acceptance
factory-commission-agents (brand prompt and placeholders, prose mapped to the two boxes, notes and sources, 12,000 limit for brand answers only, edited prompt used with fixed rules, product link validation) and factory-agent-ui (agent box and Generate from AI on Input 5, taller brand boxes, new project fields).

## CHG-0115 acceptance
factory-video-steps (age group gate, producer and AI references with accept rules, script save and revise, sheets and prompts need a saved script, duplicate skipping, ledger rows per step, failures change nothing), factory-video-steps-ui (four sections render, accepted and AI draft states, chat log, stale prompts warning, copy buttons), factory-customers-ui (shell now shows three main entries plus four Video steps entries). Not covered: live provider output, real browser layout, clipboard in a browser.

## CHG-0116 acceptance
factory-video-images (name cleaning and clashes, real type check and SVG refusal, size and empty refusals, private inline serving, project scoping, rename rules, delete removes the file, 60 limit, signed-out refusal, @names in the prompts context and unknown @names stripped), factory-video-images-ui (upload button, carousel, review panel, copy @name, prompts @name list and missing warning). Not covered: real browser layout, drag and drop, clipboard.

## CHG-0155 Blender handoff

`npx tsx tests/factory-blender.test.ts` exercises the signed-in Video Steps API, local persistence and synthetic media. The two ten-second connected clips cover 240-frame exports, prompt instructions, checkpoint persistence, wrong IDs, incomplete packages, malformed paths, private files, field-level revisions, continuity approval, model aliases, stale sources and disabling Blender. `node tests/factory-blender-browser.cjs` exercises the actual workspace UI with synthetic API responses. See the [Blender feature specification](BLENDER_PRODUCTION.md) for live acceptance.

The API fixture also exercises the project-local asset registry, same-customer opt-in and accepted generated ending frames. Independent shots can proceed in parallel. Dependent handoffs pin the preceding approved Blender package and, when selected, the accepted generated ending-frame revision. The browser fixture uses synthetic API responses. Live Claude MCP and Firebase Storage remain acceptance checks for the target environment.

Local verification used the clean `a68ec35433a85b8b8fb24b108423087adf72bab2` baseline and `npm ci --cache /workspace/.npm`. The baseline unit suite passed. Repo-wide `npm run lint` reports existing errors outside this change. `npm run audit:security` reports the same 8 dependency advisories on the base commit and the feature branch, including 5 high and 1 critical. The lockfile is identical. GitHub Actions stops at the audit step before application checks. The audit gate remains enabled.

Final code evidence for `4664e0f3a841dbd06bac9550461c73badc6e7c20`, 9 December 2026, local development with Node 24 and Chromium. `npm test`, `npx tsx tests/factory-blender.test.ts`, `npm run check:factory`, `npx tsc --noEmit`, `npm run build`, `PORT67_TEST_ORIGIN=http://localhost:3100 npm run test:browser`, and `python3 scripts/check_docs_governance.py --base origin/main` passed. Factory lint reported warnings and zero errors. Repo-wide lint had 87 errors and 26 warnings on both the base and feature. `npm run test:firestore` could not start the emulator. With a writable emulator cache the download endpoint still returned HTTP 403 through the environment proxy. GitHub Actions also stopped at the dependency audit on this code commit. The tests used synthetic media and provider fixtures.

CHG-0156, 10 December 2026. After `npm audit fix --cache /workspace/.npm`, `npm run audit:security` reports zero vulnerabilities. The earlier baseline failure above describes the previous lockfile.
