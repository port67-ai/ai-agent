# Model Costs — first implementation and audit (30 November 2026)

## Audited
- AdminCosts.tsx already exposes reconciliation, archive and export; only account filter was exposed.
- CostChart.tsx and cost-series.ts already support cumulative history from day to 12 months, harness isolation and token/request breakdown.
- costs.ts reserves and finalises metered calls, retains price snapshots, separates estimated and reconciled costs, and reads indexed archives. Existing archive cap is 100 batches of 150; a larger-scale ledger migration is still needed.
- ai-routing.ts persists admin model price overrides in factory-ai-routing; costs.ts uses admin override, then environment, then standard prices.
- repository.ts persists factory-* namespaces in factory_system_v1 when PORT67_STORAGE=firebase.
- service.ts protects private cost routes with verified Firebase owner-admin checks. Producer and customer roles must remain unchanged.
- artlist-api.ts is an owner OAuth connection handler; connection alone does not establish metered generation. Higgsfield ChatGPT access does not establish backend authentication.
- Open PR #74 (live baseline recovery) was identified; compare its changes with this branch before merge.

## Changes in this branch
Seven admin tabs; existing historical chart and accounting controls retained; exact-match provider/model/account/project/agent/stage and inclusive UTC date filters; drill-down and transaction details; subscription register saved via repository to factory_system_v1/factory-model-subscriptions, with confirmed plan allowances and unknown actual payments; read-only effective rate catalogue using existing precedence; specified command registry and dated MAGI-2 reference quote.

## Remaining work
Creative provider catalogue and quotes, generation execution and job accounting, live balance polling/snapshots, command dispatch and workflow selectors, invoice/payment history and FX conversion, scalable historical rollups and full cross-filtered charts. No synthetic historical usage. No automatic budget enforcement change. No production deployment.
The current chart has its own range and harness filter; transaction filters do not change chart totals. Monthly commitments are displayed in original currencies and never added to metered spend.

## Acceptance
Run npm run test:factory, npm run check:factory, npx tsc --noEmit and npm run build; run browser and Firestore emulator tests, validate owner-only settings route, subscriptions persistence after refresh and restart, exact filters and archived history, reconciliation and export. Compare producer/customer views before/after; test role separation. Check existing open PR #74 and current live Render revision before merge. Revert this branch if needed; additive subscription document can remain untouched. Do not change role allowlists, Firebase rules, production routing, approval settings or billing.
