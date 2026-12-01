# openCalory roadmap

This is the open backlog; see [README](README.md) and [CHANGELOG](CHANGELOG.md) for implemented features. Item numbers are stable, so retired work leaves gaps. **P1** = near-term, **P2** = follow-up; **S/M/L** = rough effort, not a delivery promise. Local implementation and GitHub publication do not imply deployment.

## Logging and meal-entry workflow

1. [ ] **P1 · M** Add reusable meal templates that save a named combination of foods and portions; selecting a template stages every item for review before logging.
2. [ ] **P1 · M** Support multi-item barcode sessions so each scanned product is queued with its serving and the user can review and log the basket in one action.
3. [ ] **P2 · M** Add user-configurable meal slots and daily time windows; entries can be reassigned and daily summaries group by the configured slots. Fixed automatic meal windows are already shipped; customization remains open.
4. [ ] **P2 · S** Let users add a timestamp and note to a weigh-in or food entry; both fields survive sync and JSON export/import.
5. [ ] **P2 · M** Add a diary review action that flags entries with missing meal slot, implausible portion, or unusually incomplete nutrient data without changing them automatically.

## AI reliability and control

6. [ ] **P2 · S** Extend the existing **Test AI Connection** action to show latency and a plain-language failure category (configuration, credentials, rate limit, timeout, or provider error) with a safe next step. Keep credentials and raw request data out of the UI.
7. [ ] **P1 · M** Show which AI provider/model completed a scan or OCR request and let the user retry with another configured candidate before accepting results.
8. [ ] **P1 · L** Add per-profile AI usage limits and an optional daily request budget; reject over-budget calls before contacting the configured provider.
9. [ ] **P2 · M** Add an editable AI scan correction history that records the user's accepted ingredient/portion changes locally and provides an opt-in way to apply them as future prompt guidance.
10. [ ] **P2 · M** Provide a self-hosted AI recipe/meal suggestion mode that uses locally configured models and displays the exact nutrition targets supplied to the model before sending.

## Trends and nutrition insights

11. [ ] **P1 · M** Add selectable 180-day and all-time trend ranges with clear logged-day counts and no-data states for intake, weight, and adaptive TDEE.
12. [ ] **P1 · M** Add a weight-and-intake overlay with adjustable date alignment and a plain-language explanation of the smoothing window and estimate limitations.
13. [ ] **P2 · M** Add goal-change annotations to trend charts so users can see when calorie or macro targets changed during a selected period.
14. [ ] **P2 · M** Add a weekly micronutrient summary that shows logged-day coverage, average versus configured target, and top food contributors.
15. [ ] **P2 · S** Allow CSV export to select a date range and explicitly include or omit weight and recipe details; report the exported row counts.

## Integrations and data portability

16. [ ] **P1 · M** Add a documented, authenticated generic weight-import endpoint with strict schema validation, idempotent external IDs, and profile-scoped records.
17. [ ] **P1 · M** Add a configurable scheduled JSON/CSV backup export to a user-selected local directory, with a visible last-success timestamp and no default remote upload.
18. [ ] **P2 · M** Add import mapping for common nutrition CSV headers and units, then preview normalized foods and rejected rows before writing to the local catalog.
19. [ ] **P2 · M** Add a shareable recipe export/import format that includes ingredient snapshots, yield, and attribution while excluding diary and profile data.
20. [ ] **P2 · L** Add an optional standards-based nutrition data export (FHIR NutritionIntake resources) and validate generated output against a published profile before download.

## Household privacy and account safety

21. [ ] **P1 · M** Add a household profile switcher that requires explicit confirmation, clears the previous profile's in-memory UI state, and verifies the selected profile before showing diary data.
22. [ ] **P1 · M** Add a profile-isolation integration test that creates two profiles and proves sync, backup/import, weight endpoints, and deletions cannot cross profile boundaries.
23. [ ] **P1 · M** Add an owner-only profile management screen showing profile name, last sync, and storage usage, with account deletion still requiring that profile's own confirmation.
24. [ ] **P2 · M** Add configurable session expiry and a per-profile screen to revoke other active sessions, with the resulting sign-out verified on the next request.
25. [ ] **P2 · S** Add a privacy status panel that lists enabled external data flows (AI provider, live food search, sync destination) and links each to its disable/configuration control.

## Self-hosting and operations

Items 26–30 were reported implemented in `d6f0be2`, but that commit is unavailable in this checkout and the full features are not on `main`. Recover and review that work if available before rebuilding it.

26. [ ] **P1 · M** Add a read-only backup health check that verifies SQLite integrity, profile registry/key-file presence, and available disk space, and reports failures without modifying data. Reported complete separately; integration pending.
27. [ ] **P1 · M** Add a documented, tested SQLite backup-and-restore procedure that includes household profile databases and required encryption keys and verifies restoration with a test profile. Reported complete separately; integration pending.
28. [ ] **P2 · M** Add a deployment readiness page that checks HTTPS/origin, writable persistent storage, sync configuration, and AI reachability without exposing secrets or making writes. Reported complete separately; integration pending.
29. [ ] **P2 · M** Add a Docker health check that distinguishes app readiness from optional AI/Garmin provider availability and returns a documented status code for each condition. Reported complete separately; integration pending.
30. [ ] **P2 · S** Add configurable log retention and a documented cleanup command for rotated diagnostics, with a dry-run mode that reports candidate files and bytes first. Reported complete separately; integration pending.

## Sleep tracking

Manual Sleep and the first pass at overlap review were reported implemented in `1e4a6ae`, but that commit is unavailable in this checkout and the feature is not on `main`. Recover and review it if available before rebuilding. Provider imports remain separate.

31. [ ] **P1 · M** Add a Sleep item to the main menu and a sleep-history view with date-range navigation, nightly duration, source, and clear empty/loading states. Reported complete separately; integration pending.
32. [ ] **P1 · M** Support manual sleep creation, editing, and deletion; handle overnight intervals, date-boundary attribution, daylight-saving transitions, and explicit timezone interpretation without silently changing recorded times. Reported complete separately; integration pending.
33. [ ] **P2 · M** Add opt-in Apple Health sleep import only through a verified supported path: first validate current iOS Shortcuts `Find Health Samples` sleep actions and a user-triggered export/import workflow; treat HealthKit access as requiring an iOS app with HealthKit capability and user authorization (a PWA cannot directly read HealthKit). If a supported Shortcut-to-app handoff is insufficient, scope a native companion or explicit Health export/XML importer separately; do not claim automatic PWA sync. Sources: [Apple HealthKit authorization](https://developer.apple.com/documentation/healthkit/authorizing-access-to-health-data), [Apple Shortcuts Health actions](https://support.apple.com/en-us/101583), [Apple Health export](https://support.apple.com/guide/iphone/share-your-health-data-iph5ede58c3d/ios).
34. [ ] **P2 · L** Add opt-in Garmin sleep import through the official Garmin Connect Personal API (`/sleep-service/sleep/dailySleep` and `/sleep-service/sleep/dailySleepSummariesByDate`); verify access with the existing per-profile key and confirm the payload fields and refresh limits before enabling scheduled imports. No Garmin companion app. Source: [Garmin Personal API Swagger](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/).
35. [ ] **P1 · M** Define source-aware sleep provenance and deduplication for overlapping manual, Apple, and Garmin records: retain source/external identifiers and import timestamps, detect duplicate or overlapping intervals without silently discarding data, let users review conflicts, and provide per-source opt-in, disconnect, and deletion controls with profile-scoped storage. Manual foundation reported complete separately; verify with real imports once those paths are supported.

## Workouts and Meal Prep

38. [ ] **P1 · L** Extend the existing standalone workout sync to completed strength and mixed training sessions. Verify that logging, editing, backdating, and deleting a session on either of two devices converges within one profile, including sets and activity details. Include training history in versioned backup and restore without duplicating imported Garmin activities.
39. [ ] **P1 · M** Include pantry inventory and meal plans in opt-in profile sync and backup/restore. Verify that a second device restores inventory quantities and planned meals, and that syncing does not send inventory to an AI provider.
40. [ ] **P2 · M** Make the pantry quantity- and expiry-aware, and let users build a shopping list from selected planned meals. Subtract what's on hand only when the units can be reconciled; flag uncertain matches for review and let users edit the list.

## Sharing, offline use, and accessibility

41. [ ] **P2 · M** Let the creator list and revoke their active short meal links, with expiration shown before sharing. Revocation should stop new previews without removing copies recipients already logged. Do not imply that existing full-length links can be revoked.
42. [ ] **P1 · M** Show when the app is offline, when it has changes waiting to sync, and when a PWA update is ready. Explain which tasks are available offline and allow a safe reload without losing drafts or pending writes. Keep authenticated pages and API responses out of the service-worker cache.
43. [ ] **P2 · M** Provide keyboard- and screen-reader-friendly summaries or tables for intake and weight trends, the workout heatmap, and exercise progress. Verify users can reach the same dates and values without hovering, color cues, or a pointer.
44. [ ] **P2 · S** Show the installed and offered food catalog build dates or versions in Settings, including whether the catalog is bundled or self-hosted. Keep the current working catalog available if a refresh fails and preserve `FOOD_CATALOG_DIR` support.

## Release verification

45. [ ] **P1 · M** Add a pull-request and pre-publish gate for types, lint, tests, and a small production-browser smoke suite covering diary logging, meal sharing, workout editing, nutrition PDF downloads, and offline catalog reopening. Use disposable profiles and storage; gate image publication on passing checks without contacting live provider accounts.

## Skip till told

Do not start research, downloads, prototyping, testing, or implementation for this item until Joe explicitly asks.

37. [ ] **P2 · L — Deferred** Test browser-local inference with WebLLM and Liquid AI `LFM2.5-VL-450M`. First verify whether WebLLM can run the exact model with image input on supported mobile and desktop browsers. Then evaluate two uses separately: (a) point the camera at a fridge, freezer, or pantry, turn recognized items into draft inventory entries, and let the user correct and confirm them before saving; (b) test whether browser-local inference can serve as an optional engine for existing AI features such as meal photo scans, label OCR, and meal suggestions. Measure recognition accuracy, startup and response times, and memory use; verify that local mode keeps images on-device. Keep the existing provider path unchanged unless a later decision authorizes integration.
