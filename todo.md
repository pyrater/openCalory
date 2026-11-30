# openCalory roadmap

The original 35 items were recovered from the earlier roadmap and retain their numbering. Unchecked items are still open for the main branch, including work reported complete in separate development branches. A GitHub commit does not confirm deployment to `food.jovlabs.com`.

## What’s done

- **On GitHub `main`:** Household profiles and optional authenticator login; Garmin weight history and daily catch-up code; AI scan and Meal Ideas progress and timeout handling; strength sessions, workout logging and Garmin activity import; pantry and AI meal planning; automatic meal categorization by local save time (`de8ecc6`) and cardio/strength activities inside training sessions (`c9c39c2`).
- **Implemented and verified locally:** Directly editable workout calorie estimates; one Workouts dashboard and combined history; full January–December training calendar with English labels and today highlighted; **Meal Prep** with **Recipes**, **Custom Foods**, and **Pantry & Meal Plan**, including the old `/pantry` redirect; and shareable food-log links that let the recipient preview and copy meals or individual foods into their own log. Meal Prep and sharing were checked in Chromium at mobile and desktop widths.
- **Reported complete in separate work branches, not on `main`:** Operations items 26–30 (`d6f0be2`); manual Sleep menu, history, editing and timezone support (31–32), plus the manual provenance and overlap-review foundation for 35 (`1e4a6ae`). Apple Health and Garmin sleep imports were not delivered in that Sleep work. These branch handoffs still need recovery or integration and release verification.

## What’s left before release

- Verify the published build before deploying it to any running instance.
- Recover and review the operations and manual Sleep work before integration. Diary, AI, trends, portability, household privacy and broader browser QA still have open work or verification on the project board.
- Finish the Garmin scheduler regression check and keep real-account verification separate from fixture results. Confirm supported Apple Health and Garmin sleep import paths before enabling them.

## Logging and meal-entry workflow

1. [ ] **P1 · M** Add reusable meal templates that save a named combination of foods and portions; selecting a template stages every item for review before logging.
2. [ ] **P1 · M** Support multi-item barcode sessions so each scanned product is queued with its serving and the user can review and log the basket in one action.
3. [ ] **P2 · M** Add user-configurable meal slots and daily time windows; entries can be reassigned and daily summaries group by the configured slots. Fixed automatic meal windows are already shipped; customization remains open.
4. [ ] **P2 · S** Let users add a timestamp and note to a weigh-in or food entry; both fields survive sync and JSON export/import.
5. [ ] **P2 · M** Add a diary review action that flags entries with missing meal slot, implausible portion, or unusually incomplete nutrient data without changing them automatically.

## AI reliability and control

6. [ ] **P1 · M** Add an AI test prompt in Settings that runs a harmless connectivity check and reports the selected model, latency, and actionable failure category without exposing credentials.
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

26. [ ] **P1 · M** Add a read-only backup health check that verifies SQLite integrity, profile registry/key-file presence, and available disk space, and reports failures without modifying data. Reported complete separately; integration pending.
27. [ ] **P1 · M** Add a documented, tested SQLite backup-and-restore procedure that includes household profile databases and required encryption keys and verifies restoration with a test profile. Reported complete separately; integration pending.
28. [ ] **P2 · M** Add a deployment readiness page that checks HTTPS/origin, writable persistent storage, sync configuration, and AI reachability without exposing secrets or making writes. Reported complete separately; integration pending.
29. [ ] **P2 · M** Add a Docker health check that distinguishes app readiness from optional AI/Garmin provider availability and returns a documented status code for each condition. Reported complete separately; integration pending.
30. [ ] **P2 · S** Add configurable log retention and a documented cleanup command for rotated diagnostics, with a dry-run mode that reports candidate files and bytes first. Reported complete separately; integration pending.

## Sleep tracking

31. [ ] **P1 · M** Add a Sleep item to the main menu and a sleep-history view with date-range navigation, nightly duration, source, and clear empty/loading states. Reported complete separately; integration pending.
32. [ ] **P1 · M** Support manual sleep creation, editing, and deletion; handle overnight intervals, date-boundary attribution, daylight-saving transitions, and explicit timezone interpretation without silently changing recorded times. Reported complete separately; integration pending.
33. [ ] **P2 · M** Add opt-in Apple Health sleep import only through a verified supported path: first validate current iOS Shortcuts `Find Health Samples` sleep actions and a user-triggered export/import workflow; treat HealthKit access as requiring an iOS app with HealthKit capability and user authorization (a PWA cannot directly read HealthKit). If a supported Shortcut-to-app handoff is insufficient, scope a native companion or explicit Health export/XML importer separately; do not claim automatic PWA sync. Sources: [Apple HealthKit authorization](https://developer.apple.com/documentation/healthkit/authorizing-access-to-health-data), [Apple Shortcuts Health actions](https://support.apple.com/en-us/101583), [Apple Health export](https://support.apple.com/guide/iphone/share-your-health-data-iph5ede58c3d/ios).
34. [ ] **P2 · L** Add opt-in Garmin sleep import through the official Garmin Connect Personal API (`/sleep-service/sleep/dailySleep` and `/sleep-service/sleep/dailySleepSummariesByDate`); verify access with the existing per-profile key and confirm the payload fields and refresh limits before enabling scheduled imports. No Garmin companion app. Source: [Garmin Personal API Swagger](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/).
35. [ ] **P1 · M** Define source-aware sleep provenance and deduplication for overlapping manual, Apple, and Garmin records: retain source/external identifiers and import timestamps, detect duplicate or overlapping intervals without silently discarding data, let users review conflicts, and provide per-source opt-in, disconnect, and deletion controls with profile-scoped storage. Manual foundation reported complete separately; verify with real imports once those paths are supported.

## Reports for a dietitian, nutritionist, or doctor

36. [ ] **P1 · M** Add an in-app nutrition report for a selected date range. Show the report before exporting, with daily calories and macro totals, selected nutrient summaries, and optional food diary and weight details. Label days without entries as unlogged rather than zero intake. Add a **Download PDF** button that downloads the report shown in the preview, using only the active profile’s selected data. Generate it locally without automatic upload or sharing, and verify the downloaded PDF matches the preview on mobile and desktop.

## Skip till told

Do not start research, downloads, prototyping, testing, or implementation for this item until Joe explicitly asks.

37. [ ] **P2 · L — Deferred** Test browser-local inference with WebLLM and Liquid AI `LFM2.5-VL-450M`. First verify whether WebLLM can run the exact model with image input on supported mobile and desktop browsers. Then evaluate two uses separately: (a) point the camera at a fridge, freezer, or pantry, turn recognized items into draft inventory entries, and let the user correct and confirm them before saving; (b) test whether browser-local inference can serve as an optional engine for existing AI features such as meal photo scans, label OCR, and meal suggestions. Measure recognition accuracy, startup and response times, and memory use; verify that local mode keeps images on-device. Keep the existing provider path unchanged unless a later decision authorizes integration.
