# openCalory

**openCalory** is a free, self-hostable, offline-first calorie, macronutrient, and micronutrient tracker built as a Progressive Web App (PWA) with Next.js.

It stores your nutrition data locally in your browser (`IndexedDB`) for instant offline speed, optionally syncs across devices via SQLite or [Turso](https://turso.tech), and integrates with any OpenAI-compatible vision API for meal photo scanning, nutrition label OCR, and macro-fitting meal ideas—with zero subscriptions or third-party account lock-in.

## What this fork adds

`pyrater/openCalory` builds on [NathanP278/openCalory](https://github.com/NathanP278/openCalory). Here are the main differences in this fork:

| Area | What's different |
| --- | --- |
| **Multi-user household profiles** | One self-hosted server can serve multiple people. Each profile has its own unlock key, browser store, server SQLite database and sync state. The original diary stays with the owner, and everyone shares the food catalog. See the [household setup guide](docs/household-profiles.md). |
| **Optional TOTP two-factor login** | Each household profile can enable authenticator-app verification. Sign-in then requires the profile unlock key and a six-digit authenticator code or a single-use recovery code. See [two-step verification](docs/household-profiles.md#optional-two-step-verification). |
| **Garmin Index weight sync** | Each profile can import its own Garmin Connect weigh-ins directly through the official Garmin Personal API, without a companion app. Run a manual history import first; a continuously running server then checks for new readings and syncs up to once per day. Weight only; no body-composition data. See the [Garmin setup guide](docs/garmin-scale.md). |
| **Workout logging** | Log cardio and strength workouts, estimate calories burned, and [edit completed workouts](#edit-a-completed-workout). Garmin Connect imports appear in the same history and are read-only. See [Workout Logging](#workout-logging). |
| **Calories by meal** | Assign foods to Breakfast, Lunch, Dinner, or Snack. Both the Dashboard and Food Log list foods by meal and show calorie subtotals for the selected day. See [Meal Breakdown](#meal-breakdown). |
| **Nutrition report** | Preview daily calories, macros, and selected nutrients over a date range, then download a PDF generated in your browser. See [Nutrition Report](#nutrition-report). |
| **Meal sharing** | Send a link to a whole meal, one food, or selected foods. The recipient previews the portions and nutrition and can copy them into their own Food Log. See [Share a meal or food](#share-a-meal-or-food). |
| **Strength training · Adapted from NachoFit** | Track individual sets, follow weekday routines, and see personal records, exercise charts, and a yearly training heatmap. See [Strength Training](#strength-training). |
| **Meal Prep** | Manage recipes, custom foods, and your pantry from one menu. The pantry and AI meal planner were **Adapted from NachoFit**. See [Meal Prep](#meal-prep). |
| **Local diary sync protection · Adapted from NachoFit** | Keep browser data and pending changes when the server reports that persistent storage is not configured. [Source](https://github.com/rnachoc/NachoFit/commit/31e1288). |
| **Apple Health for households** | The upstream iOS Shortcut integration now supports a separate, revocable Shortcut key for each profile. The key is not a login credential. |
| **Metric and imperial units** | The goals calculator supports kilograms and centimeters or pounds and feet/inches. |
| **Live AI progress** | Meal scans and Meal Ideas show when the app is waiting for the AI and count real response chunks when the provider streams. Timeout messages distinguish no initial output from a reply that stalled. |
| **Docker images and diagnostics** | GitHub Actions smoke-tests the Docker image before publishing it to `ghcr.io/pyrater/opencalory`, tagged by commit and as `main`. The container also writes structured diagnostics for AI, Garmin and selected server requests to Docker logs and a rotating file. See [server diagnostics](docs/server-diagnostics.md). |
| **Bug fixes** | Fixed offline food catalog worker startup, incorrect weight handling in the goals calculator, garbled UI punctuation, and sign-in behind a configured HTTPS reverse proxy. Garmin imports also handle weigh-ins that have a local date but no GMT timestamp. |

Household profiles require a self-hosted Node.js server with persistent local SQLite and HTTPS in production. The Vercel badge below still deploys the upstream project.

[Compare upstream and fork on GitHub](https://github.com/NathanP278/openCalory/compare/main...pyrater:openCalory:main)

### Latest changes (unreleased)

- **Food logging:** [Log date and Meal category](#meal-breakdown) now sit side by side at the top of Add Food, Quick Add, and Edit Food. Choose **Auto** to use your device’s local time at save, or pick a meal yourself.
- **Food Log:** Share one food, a meal, or selected foods with a short, self-hosted link. Use the native share sheet for Messages or Mail, or copy the link. Short links expire after 30 days.
- **Workout History:** Expand a session and choose [**Edit workout**](#edit-a-completed-workout) to correct it in place. You can also edit an individual activity from the expanded card.
- **Nutrition reports:** Choose a date range, preview daily totals and optional details, and [download the preview as a PDF](#nutrition-report). The app generates it in your browser without uploading it.
- **Workout logging:** [Backdate workouts](#workout-logging) from **Add exercise**. Blank workouts are discarded when you leave the session, and **History** shows total logged exercise time. Logged days are visible in the [consistency heatmap](#strength-training) in both light and dark themes.
- **Meal Prep:** Recipes, Custom Foods, and Pantry & Meal Plan use the same full-width tab selector as Workouts.
- **Offline catalog:** The downloaded catalog can reopen offline on supported browsers. Docker and custom `FOOD_CATALOG_DIR` downloads still work; the service worker does not cache signed-in pages or API replies. See the [changelog](CHANGELOG.md#unreleased) for details.

### Upstream commit tracker

This tracks selective ports, not a wholesale merge. Source links use exact commit IDs; the fork links show where each change landed. For new ports, use `git cherry-pick -x` for an intact pick or an `Upstream-Commit: <full SHA>` trailer for an adaptation, then add a row here.

**[NathanP278/openCalory](https://github.com/NathanP278/openCalory):** catalog batch reviewed through [PR #7 merge `3ed56ce`](https://github.com/NathanP278/openCalory/commit/3ed56ce898def4174a88dfe41e09edccd7499e5c).

| Source commit | Fork commit(s) | What landed |
| --- | --- | --- |
| [`3f9954c`](https://github.com/NathanP278/openCalory/commit/3f9954c72c1bbc16a1474a084e4d8d8f0d7a87d0) | [`97d4a85`](https://github.com/pyrater/openCalory/commit/97d4a8510e4d58e3789bc6f3d2b5b57fcac78e88) | Cherry-picked: worker detection, Safari OPFS handles, and gzip detection. |
| [`82a1982`](https://github.com/NathanP278/openCalory/commit/82a198266426b620b2dc907ff6cb8c7f4fc07699) | [`b8091c7`](https://github.com/pyrater/openCalory/commit/b8091c7123ad8de82a9b09cccfd6b710619d53ff) | Cherry-picked: offline reopening, stall detection, worker cleanup, and Settings retry. |
| [`10dd8ad`](https://github.com/NathanP278/openCalory/commit/10dd8ad2d2f9a152feab17f6545a10b49b9e935d) | [`ab3b2b8`](https://github.com/pyrater/openCalory/commit/ab3b2b8c8eee4ec9e6f48a2def0ac80ff05dcdc5), [`60affdc`](https://github.com/pyrater/openCalory/commit/60affdca7e2a0ea88aa543c810f6415aeb6ffd59) | Adapted: same-host static archive for the bundled catalog, with search fallback, diagnostics, and custom catalog support retained. |
| [`b27f2a9`](https://github.com/NathanP278/openCalory/commit/b27f2a94e7ff03521537c8634387cf63d0f8dd38) | [`b9daaa8`](https://github.com/pyrater/openCalory/commit/b9daaa8a11825b3bf324aa61431f2002b9e39f27) | Adapted: cache public WASM and worker assets without precaching a duplicate archive or caching private responses. |
| [`0089964`](https://github.com/NathanP278/openCalory/commit/00899644004d91c0dbfd1d76e528d7f142159a45) | [`864c254`](https://github.com/pyrater/openCalory/commit/864c25494b186b0aaa23728ae75d4cdb3ba4f949), [`71b30c7`](https://github.com/pyrater/openCalory/commit/71b30c79aab292c0d1475b5fc5dea8dab24b1293) | Adapted: versioned catalog worker and build verification; retained the fork’s build settings. |
| [`8d1dd6e`](https://github.com/NathanP278/openCalory/commit/8d1dd6eac3b0455a4ebbcbf0698eeea4e515c768) | [`864c254`](https://github.com/pyrater/openCalory/commit/864c25494b186b0aaa23728ae75d4cdb3ba4f949), [`b9daaa8`](https://github.com/pyrater/openCalory/commit/b9daaa8a11825b3bf324aa61431f2002b9e39f27), [`60affdc`](https://github.com/pyrater/openCalory/commit/60affdca7e2a0ea88aa543c810f6415aeb6ffd59) | Adapted: generated-worker lint and cache test updates, plus a Docker-compatible manifest trace. |
| [`81b6801`](https://github.com/NathanP278/openCalory/commit/81b68019814ed40f9640ea396b8c7964c417f649) | [`5cf777f`](https://github.com/pyrater/openCalory/commit/5cf777fcb70f14f8b904c80c546741b0ed399a62), [`b9daaa8`](https://github.com/pyrater/openCalory/commit/b9daaa8a11825b3bf324aa61431f2002b9e39f27) | Adapted: worker startup fallback, cleanup, and zero-byte stream handling under the fork’s cache rules. |
| [`34dbd64`](https://github.com/NathanP278/openCalory/commit/34dbd64cf04aae7b43a20b90d0c150d9c46cb606) | [`5c07ce1`](https://github.com/pyrater/openCalory/commit/5c07ce1e02ca7fc47ab7817e51ba372bb6eb1e7f) | Docs only: recorded the catalog changes as unreleased; did not adopt the upstream version bump. |
| [`3ed56ce`](https://github.com/NathanP278/openCalory/commit/3ed56ce898def4174a88dfe41e09edccd7499e5c) | — | Merge commit not imported separately; its changes are tracked above. |

**[NachoFit](https://github.com/rnachoc/NachoFit):** these features were adapted together in fork commit [`7f7917c`](https://github.com/pyrater/openCalory/commit/7f7917c286637d301ecae5b0f5709e7108248ced).

| Source commit | Adapted feature |
| --- | --- |
| [`a66d7c1`](https://github.com/rnachoc/NachoFit/commit/a66d7c1fdbafc604946bd20e34e8ab8ec1661562) | Live strength sessions and routines. |
| [`c426a8c`](https://github.com/rnachoc/NachoFit/commit/c426a8c2566e9d53abcffeb55cc9f396f2a52eb1) | Personal records and exercise progress charts. |
| [`707efc6`](https://github.com/rnachoc/NachoFit/commit/707efc6a3229f0b450c71690dbf716a78e575400) | Training consistency heatmap, not the Spanish rebrand. |
| [`ac5eace`](https://github.com/rnachoc/NachoFit/commit/ac5eace52b6fe6f82f6fc19ad4372ed7699d6d0a) | Pantry and fridge inventory. |
| [`787ac50`](https://github.com/rnachoc/NachoFit/commit/787ac50e44312ff85043e9466497c3fa21f55ede) | AI meal planning. |
| [`31e1288`](https://github.com/rnachoc/NachoFit/commit/31e1288b52ef38c8164b325e7b537e851124a7af) | Keep the local diary and pending changes when server storage is not persistent. |

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FNathanP278%2FopenCalory&env=USDA_API_KEY,AI_BASE_URL,AI_API_KEY,AI_MODEL,TURSO_DATABASE_URL,TURSO_AUTH_TOKEN,SYNC_ACCESS_KEY,SHORTCUT_API_KEY&envDescription=All%20environment%20variables%20are%20optional.%20Add%20Turso%20for%20cloud%20sync%20and%20an%20OpenAI-compatible%20vision%20API%20for%20AI%20meal%20scanning.&project-name=opencalory&repository-name=opencalory)

<p align="center">
  <img src="docs/images/hero-ecosystem.png" alt="openCalory cross-device ecosystem showcase across Desktop Dashboard, Tablet Trends and Adaptive TDEE, and Mobile Dashboard" width="100%" />
</p>

---

## Product Showcase & Responsive Preview

Built mobile-first for effortless one-handed logging throughout the day, expanding seamlessly into high-density multi-column bento workspaces on tablets and desktops.

<table>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/images/showcase-desktop.png" alt="openCalory Desktop multi-page showcase featuring the 12-column Bento Dashboard, Trends and Adaptive TDEE charts, and Food Log" width="100%" />
      <br />
      <strong>Desktop Workspace</strong> — Sticky floating glass sidebar (<code>⌘K</code> command search, Barcode &amp; AI Scan pills), 12-column Bento Dashboard with 240° calorie arc &amp; 30-day logging heatmap, alongside Trends &amp; Food Log.
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/showcase-tablet.png" alt="openCalory Tablet multi-page showcase showing 2-column Dashboard bento, Trends EMA chart, and Recipes & Custom Foods cards" width="100%" />
      <br />
      <strong>Tablet Layout</strong> — Balanced 2-column bento grids, inline <code>Search for a food</code> dock with <code>⌘K</code> / Barcode / AI Scan badges, floating bottom capsule nav, Trends, and Recipes &amp; Custom Foods.
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/showcase-mobile.png" alt="openCalory Mobile multi-page showcase featuring thumb-zone Dashboard, Food Log diary, and Trends & Weekly Check-In" width="100%" />
      <br />
      <strong>Mobile PWA</strong> — Single-column thumb-zone layout with centered platinum <code>+</code> quick-action FAB, Food Log diary, and mobile Trends &amp; Weekly Check-In telemetry.
    </td>
  </tr>
</table>

---

## Features

- **Adherence-Neutral Dashboard:** Daily calorie progress arc (`Consumed` / `Remaining` toggle), protein/carbs/fat/fiber bars, 7-day stacked macro pace, 30-day logging heatmap, and micronutrient breakdown with top-contributor drill-down. Surplus intake is displayed calmly without punitive red alarms.
- **Fast Multi-Source Food Logging (130,362 Verified & Branded Foods Built-In):**
  - **Built-In Unified SQLite FTS5 Catalog (Offline-First):** Ships directly inside the repo with **130,362 deeply deduplicated foods** compiled from USDA Foundation, SR Legacy, FNDDS & Branded (25k slice), Health Canada's Canadian Nutrient File (CNF), 24-country region-balanced Open Food Facts branded products (SEA, East Asia, Europe, Oceania, Canada, India, LatAm, US), and curated international cuisine & restaurant chain packs—compressed into a **20.17 MiB** bundle (`public/data/food-catalog.db.gz`) with zero-loss barcode aliasing (`food_barcode_aliases`) that deploys straight to Vercel and runs on-device via SQLite-WASM in an OPFS Web Worker for **sub-10ms** offline full-text search, natural household serving units, typo tolerance, multilingual aliases, and barcode lookup (with automatic server fallback when OPFS is unavailable).
  - **Live External Search & Opt-In Commercial Providers:** Smart fallback + on-demand **Search online** via stateless server proxies for **USDA FoodData Central** and **Open Food Facts**, plus strictly opt-in live-only providers (**FatSecret**, **Edamam**, **Nutritionix**) when you supply your own API keys in `.env.local`.
  - **In-App CSV/JSON Food Importer:** Bring your own food tables or restaurant menus—upload custom `.csv` or `.json` files directly in **Settings → Food Database Catalog** for instant schema validation and local indexing.
  - **Camera Barcode Scanner:** Scan packaged barcodes directly in the browser (`html5-qrcode`) and add custom barcode products when missing.
  - **Quick Add, Copy From Date & Pinned Foods:** Log raw macros directly, copy meals from yesterday/any date, or pin frequent foods and recipes.
- **Meal Prep:** Create reusable recipes and custom foods, track pantry inventory, and plan meals from [one page](#meal-prep).
- **Optional AI Vision & Meal Assistant (Human-in-the-Loop):**
  - **AI Meal Photo Scan:** Snap or upload a meal photo to break it into estimated ingredients, adjust gram weights, or swap items against verified food entries before logging.
  - **Nutrition Label OCR:** Scan nutrition facts panels to auto-populate custom food entries.
  - **AI Meal Ideas:** From the dashboard, generate meals that fit your remaining daily macros. Watch the progress on the Generate Meal Ideas button, then choose **Review & Log** to check the ingredients before adding anything to your diary.
  - **Multi-Provider Failover:** Works with any OpenAI-compatible API (OpenRouter, OpenAI, Gemini OpenAI-compat, Ollama, etc.) with optional fallback keys and models.
- **Trends & Adaptive TDEE:** Weight trend smoothing, intake trends, weekly calorie bank, estimated adaptive TDEE, and weekly target check-ins.
- **Optional Cross-Device Sync & Auth Gate:** Hybrid IndexedDB + SQLite/Turso sync with tombstone deletion tracking and an optional passphrase lock (`SYNC_ACCESS_KEY`).
- **Apple Health iOS Shortcut Endpoint:** Optional authenticated `/api/weight/latest` endpoint to automate syncing daily weigh-ins to Apple Health via iOS Shortcuts.
- **Nutrition Data Portability:** Export/import nutrition JSON backups (`opencalory-backup.json`) and export nutrition logs to CSV. The separate strength, pantry, and meal planning data described below are not included.
- **PWA & Theme Support:** Installable on iOS, Android, and desktop with dark, light, and system themes.

### Nutrition Report

1. Open **Trends → Nutrition Report**. Set the **Start date** and **End date** (up to 366 days, inclusive).
2. Select the nutrient summaries you want. **Food diary**, **Weight**, and **Workouts** are optional and off by default.
3. Select **Preview report**, check the contents, then select **Download PDF**. If you change the settings, preview the report again before downloading.

Days with no food entries are marked **Unlogged**, not zero intake. Nutrient averages use only days that have data for that nutrient, and the report shows how many food entries supplied a value.

The preview and PDF use only records available in the active profile’s browser storage. Workout details cover completed sessions and any manual or Garmin history already cached on this device. The report does not trigger a sync, upload, or share.

### Workout Logging

1. Open **Workouts → Today → + Log a workout**, then tap **Add exercise** to log cardio or strength.
2. **Date** defaults to today for a new workout. To log a missed workout, pick the day you actually worked out before tapping **Add to session**. That date applies to the entire workout in **History** and the consistency heatmap.
3. Choose **Finish → Save and finish** to save the workout and go straight to **History**.

If you navigate to another page in the app from a blank manual workout, it’s discarded automatically. If you’ve added an exercise or saved a name or notes, use **Resume** to pick up where you left off.

**History** adds up the durations you logged for individual exercises. If none have a duration, it shows elapsed session time instead.

Enter duration and body weight for a calorie estimate. Strength entries can also record sets, reps, and weight lifted.

Workout names update from what you log, for example `2 mi Run 23 min - 203 cal`. Tap the pencil beside the session name to rename it. Clear a custom name to return to automatic naming.

- **Cardio:** Enter distance in miles or kilometers and duration to calculate average speed. For example, 2 miles in 23 minutes is about 5.22 mph. Supported activities use speed to select a MET estimate; indoor rowing can use average watts.
- **Calorie override:** The **Estimated calories burned (kcal)** field fills in automatically when enough details are available. Type directly in the field to record a machine or wearable reading instead. Clear your value and leave the field to restore the estimate.
- **Custom workouts:** Choose **Custom activity** or **Custom exercise** and name it. Reusable presets are stored in this browser for the active profile. You can enter a MET directly or use a calorie reading, duration, and body weight to estimate one. Resistance is recorded, but machine resistance levels alone do not determine MET.

Estimates use the [2024 Adult Compendium of Physical Activities](https://pacompendium.com/adult-compendium/) where applicable. They are not measurements; lifted weight does not affect the estimate. You can save a workout without calorie information.

In **Workouts → History**, tap **Sync Garmin** at the top right, beside the **Workouts** heading, to import recorded workouts from a linked Garmin Connect account. Garmin calories are kept as reported when available. Neither estimated nor imported workout calories change your daily food calorie goal. See the [workout source notes](docs/workout-sources.md) for details.

#### Edit a completed workout

1. Open **Workouts → History** and expand the workout you want to correct.
2. Choose **Edit workout** beside **Delete from history** to change the name, date, notes, or tracked sets. For an individual activity’s duration, calories, or other details, choose **Edit exercise** beside that activity instead.
3. Select **Save changes** to update the existing workout, or **Cancel** to leave it unchanged. Changing the date moves the whole session, including its activities and sets.

Completed training sessions and their edits are stored in this browser for the active profile. Garmin imports remain read-only.

### Strength Training

Open **Workouts** to train or resume an active session. These features were adapted from [NachoFit](https://github.com/rnachoc/NachoFit):

- **Live sessions and weekday routines:** Build routines, then track weight, reps, effort (RPE), and notes per set. New sets can use values from previous sessions, and the rest timer survives a page reload. [Source](https://github.com/rnachoc/NachoFit/commit/a66d7c1)
- **Exercise catalog and custom exercises:** Search the bundled reference catalog or add your own exercises. See [data licenses and attribution](DATA_LICENSES.md#strength-training-exercise-catalog).
- **Records and progress:** View personal bests and exercise trends for estimated one-rep max, weight, and volume. [Source](https://github.com/rnachoc/NachoFit/commit/c426a8c)
- **Training consistency heatmap:** Each filled square is a day with a logged workout, including cardio-only days. The outline marks today, even if no workout is logged. Tap a filled square for details. On narrow screens, scroll back from the latest weeks to see older dates. [Source](https://github.com/rnachoc/NachoFit/commit/707efc6)

In a session, **Add exercise** logs cardio or strength with duration and calories; **Add exercise with live set tracking** opens the detailed set tracker. The **History** tab shows completed sessions alongside standalone workouts and Garmin activities. Activities logged inside a session appear only within that session. Training sessions are stored in this browser for the active profile and are not included in server sync or nutrition backups.

### Meal Prep

Choose **Meal Prep** (formerly **Recipes**) from the main menu. The page (`/recipes`) uses the same full-width tab selector as Workouts:

- **Recipes:** Select **New Recipe** to build a reusable, multi-ingredient recipe. Set the cooked weight for yield and use the portion picker when logging.
- **Custom Foods:** Select **Create Custom Food** to save a reusable food or barcode product. Use nutrition label OCR to fill in nutrition facts from a photo.
- **Pantry & Meal Plan:** Track ingredients and plan meals around what you have. Old `/pantry` bookmarks still open this tab (`/recipes?tab=pantry`).

#### Pantry and AI Meal Planning

The pantry and AI meal planner were adapted from [NachoFit](https://github.com/rnachoc/NachoFit):

- **Pantry inventory:** Add ingredients to your pantry, fridge, or freezer, then see which suggested ingredients do not match your inventory. [Source](https://github.com/rnachoc/NachoFit/commit/ac5eace)
- **AI meal planning:** With an AI provider configured, pick a start date and choose **Fill this day** or **Plan 7 days**. Completed meals are saved as they arrive; retry missing slots or regenerate a single meal. Nothing enters the diary until you use **Review & Log** and confirm it. [Source](https://github.com/rnachoc/NachoFit/commit/787ac50)

Inventory and plans stay in this browser for the active profile; they are not synced or backed up. Generating a plan sends relevant inventory, preferences, recipe names, and nutrition targets to your configured AI provider. Check ingredients yourself before relying on suggestions for allergies.

### Meal Breakdown

The popup layout and **Auto** label below describe unreleased changes.

In Add Food (**Search Foods**), Quick Add, and Edit Food, **Log date** and **Meal category** sit side by side at the top. Pick the date and choose **Auto**, **Breakfast**, **Lunch**, **Dinner**, or **Snack**. Tapping **+** next to a meal in **Logged Entries** preselects that category.

**Auto** uses your device’s local time when you save: **Breakfast** (05:00–08:59), **Lunch** (11:00–13:59), **Dinner** (17:00–20:59), or **Snack** (all other times). The selected log date stays the same, even when you log for another day. A manually chosen category always takes precedence.

The **Dashboard** and **Food Log** show the foods and calorie subtotal for each meal on the selected day. To move an existing entry, open it, tap **Edit**, change the date or category, and tap **Save Changes**. Older unassigned entries still count toward the daily total and are not automatically reclassified unless you save them with **Auto**.

#### Share a meal or food

1. In **Food Log**, tap the share icon beside a meal heading to share the whole meal. To share one food, expand its entry and tap **Share**. For a custom selection, select the entries and tap **Share selected**.
2. Tap **Create link**, then **Share…** to send the short `/s/…` link through Messages, Mail, or another app in your device’s share sheet. Tap **Copy link** to paste it yourself or if native sharing is unavailable. If automatic copying is blocked, copy the URL from the **Share link** field.
3. The recipient opens the link on the same openCalory instance and signs into their own profile if prompted. In **Review shared meal**, they check the portions and nutrition, choose a **Log date** and **Meal category**, then tap **Add to my Food Log**. Nothing is added until they confirm.

The saved foods are independent copies in the recipient’s log and sync like other food entries when sync is enabled. Edits or deletions won’t change the sender’s log. A link can hold up to 24 foods, but entries with more nutrition detail may need to be split across links.

**Privacy:** Short links store only the selected food names, portions, meal category, and nutrition on your OpenCalory server, not with a third-party shortener. Anyone who can access that instance and has the link can view the snapshot for 30 days. Short links require a connection to the server. Older full-length links still open if the entire URL is intact, and retain their original no-expiry behavior. Neither link format includes diary notes, the original log date, account identifiers, or the rest of the diary.

---

## How Everything Works

### Architecture Overview

```text
Browser (PWA)
 ├── React 19 + Next.js App Router UI (Tailwind CSS v4, Motion, Zustand)
 ├── Dexie.js IndexedDB (`openCaloryDB`)  <── instant offline reads & writes
 │    ├── foodLogs, foodsCache, customRecipes, userGoals
 │    ├── weightLogs, pinnedFoods, tombstones
 │    └── Central Sync Middleware (pushes mutations & merges on startup)
 └── OPFS SQLite-WASM Web Worker (`food-catalog.db.gz` — 130,362 verified foods, <10ms FTS5)
         │
         ▼  (Optional / Live API calls)
Next.js Server (Route Handlers)
 ├── /api/db/sync          ── libSQL client → Local SQLite (`opencalory.db`) or Turso Cloud
 ├── /api/auth/sync-session── HMAC-SHA256 HTTP-only cookie unlock (when SYNC_ACCESS_KEY is set)
 ├── /api/foods/*          ── Unified FTS5 search, barcode lookup, streaming catalog & live providers
 ├── /api/ai/*             ── OpenAI-compatible vision proxy (meal-scan, label-ocr, meal-ideas, refine, health)
 ├── /api/usda/[...path]   ── USDA FoodData Central proxy (cached 24h)
 ├── /api/off/*            ── Open Food Facts search & barcode proxy
 └── /api/weight/*         ── Apple Health iOS Shortcut endpoint (`SHORTCUT_API_KEY`)
```

### Local-First Storage & Hybrid Sync

1. **Client-side (`src/lib/db/opencalory-db.ts`):** Every write goes straight to IndexedDB via Dexie.js so the UI never blocks on network latency and works fully offline.
2. **Central sync (`src/lib/db/server-db.ts` & `src/lib/db/cloud-sync.ts`):**
   - When running locally or in Docker without `TURSO_DATABASE_URL`, the server automatically creates and uses a local SQLite file (`file:./opencalory.db`, or `file:/app/data/opencalory.db` in Docker).
   - When deployed on a serverless platform like Vercel, setting `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` switches the same `@libsql/client` layer to Turso Cloud.
   - Schema tables (`food_logs`, `foods_cache`, `custom_recipes`, `user_goals`, `weight_logs`, `pinned_foods`, `tombstones`) are auto-created on first request—no manual migration step is required.
   - Deletes are recorded as **tombstones** (retained for 90 days) so deleted entries do not reappear when merging across multiple devices.

### AI Vision Pipeline & Failover

- All AI calls go through server-side routes (`/api/ai/meal-scan`, `/api/ai/label-ocr`, `/api/ai/meal-ideas`, `/api/ai/refine`, `/api/ai/health`). Credentials stay strictly on the server and are stripped from any error messages.
- If you configure fallback keys (`AI_FALLBACK_API_KEYS`) or fallback models (`AI_FALLBACK_MODELS`), `src/lib/ai/openai-compat.ts` runs a fast parallel health ping, picks the highest-priority healthy `(key, model)` candidate, caches health for 60 seconds, deduplicates in-flight requests, and automatically falls back if a provider returns an error or rate limit.

### Security & Access Control

- **Personal / Local Use:** Leave `SYNC_ACCESS_KEY` unset for zero-friction local usage.
- **Public / Internet-Facing Self-Hosting:** Set `SYNC_ACCESS_KEY` to a strong passphrase. This gates `/api/db/sync` and all `/api/ai/*` endpoints behind either an HMAC-SHA256 signed `HttpOnly` session cookie (30-day TTL, unlocked via the in-app modal or Settings) or an `Authorization: Bearer <SYNC_ACCESS_KEY>` header.
- **iOS Shortcut Endpoint:** `/api/weight/latest` uses its own independent Bearer token (`SHORTCUT_API_KEY`) and returns `503` if unset.

### Project Structure

```text
src/
├── app/
│   ├── page.tsx                  # Dashboard (daily arc, macros, micronutrients, pace, heatmap)
│   ├── log/page.tsx              # Food diary, date navigation & meal sharing
│   ├── trends/page.tsx           # Weight & intake trends, adaptive TDEE, weekly check-in
│   ├── recipes/page.tsx          # Meal Prep: recipes, custom foods & pantry planning
│   ├── settings/page.tsx         # Goals calculator, themes, sync/AI status, catalog & backup
│   └── api/                      # Next.js Route Handlers (ai, auth, db, foods, off, usda, weight)
├── components/                   # Feature-grouped UI components & drawers
├── hooks/                        # Barcode lookup & accessibility focus-trap hooks
├── lib/
│   ├── ai/                       # OpenAI-compatible client & Zod response schemas
│   ├── auth/                     # HMAC session token & passphrase verification
│   ├── db/                       # Dexie IndexedDB, libSQL server DB, sync, JSON/CSV backup
│   ├── foods/                    # SQLite FTS5 catalog (OPFS worker + server), dedup, normalizer, live providers
│   ├── media/                    # Client-side image compression before AI upload
│   ├── nutrition/                # Macro scaling, daily summaries, analytics, adaptive TDEE
│   ├── recipes/                  # Recipe nutrition & yield calculations
│   └── scanner/                  # Barcode decoding utilities
├── stores/                       # Zustand UI state (active date, drawers, auth lock)
└── types/                        # Shared TypeScript nutrition & sync models
public/
├── data/                         # Bundled unified SQLite FTS5 catalog (`food-catalog.db.gz`, manifest)
├── icons/                        # PWA app icons
└── sw.js                         # Service worker for offline PWA support
scripts/
├── build-food-catalog.ts         # Multi-source compiler for the unified SQLite FTS5 catalog
└── catalog-adapters/             # Upstream dataset adapters (USDA, MenuStat, OFF, national tables, curated)
```

---

## Self-Hosting Guide

You can self-host openCalory in three ways: **Node.js**, **Docker Compose**, or **Vercel + Turso**.

> **HTTPS note for mobile devices:** Browser camera access (barcode scanning) and PWA installation require HTTPS on non-`localhost` origins. If you self-host on a VPS or home server, place it behind a reverse proxy with TLS (such as Caddy, Nginx Proxy Manager, Traefik, or Tailscale Serve).

### Option 1: Local / Self-Hosted Node.js

**Prerequisites:** Node.js 20+ (Node 22 LTS recommended) and npm.

```bash
# 1. Clone the repository
git clone https://github.com/pyrater/openCalory.git
cd openCalory

# 2. Install dependencies
npm install

# 3. Copy the environment template and fill in any optional keys you want
cp .env.example .env.local

# 4. Run in development mode
npm run dev

# Or build and run in production mode
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000). By default, server sync persists to `./opencalory.db` in the project directory.

---

### Option 2: Docker & Docker Compose (VPS / Home Server)

The included `Dockerfile` and `docker-compose.yml` build a lean Next.js standalone image and mount `./data` to persist your SQLite database across container restarts and updates.

```bash
# 1. Clone the repository
git clone https://github.com/pyrater/openCalory.git
cd openCalory

# 2. (Optional) Configure environment variables
cp .env.example .env
# Edit .env to set SYNC_ACCESS_KEY, AI_*, USDA_API_KEY, etc.

# 3. Build and start the container
docker compose up -d --build
```

openCalory will be available on `http://localhost:3000` (change `PORT` in `.env` if needed). Your SQLite database is stored on the host at `./data/opencalory.db`.

To update later:

```bash
git pull
docker compose up -d --build
```

---

### Option 3: Vercel + Turso (Free-Tier Cloud Hosting)

Because Vercel Functions have an ephemeral filesystem, pair Vercel with a free [Turso](https://turso.tech) libSQL database for persistent cross-device sync:

1. **Create a Turso database:**
   - Sign up at [turso.tech](https://turso.tech) and create a database (or via CLI: `turso db create opencalory`).
   - Copy the database URL (`libsql://...`) and generate an auth token (`turso db tokens create opencalory`).
2. **Deploy to Vercel:**
   - Click the **Deploy with Vercel** button at the top of this README, or fork the repo and import it in the [Vercel Dashboard](https://vercel.com/new).
3. **Set Environment Variables in Vercel:**
   - `TURSO_DATABASE_URL` = your `libsql://...` URL
   - `TURSO_AUTH_TOKEN` = your Turso auth token
   - `SYNC_ACCESS_KEY` = a strong random passphrase (strongly recommended so others cannot read/write your sync DB or use your AI quota)
   - Optionally add `USDA_API_KEY`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, and `SHORTCUT_API_KEY`.
4. **Verify in Settings:**
   - Open your deployed URL, go to **Settings**, unlock sync with your `SYNC_ACCESS_KEY`, and verify **Cloud Sync & Storage** reports `Turso Cloud (libSQL)` and **AI Meal & Label Scanning** reports `Reachable`.

---

## Environment Variables Reference

All variables are **server-side only** and **optional**. Copy `.env.example` to `.env.local` (Node.js) or `.env` (Docker) to configure them.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `FOOD_CATALOG_DIR` | No | `./data/catalog`, `/app/data/catalog`, `./public/data` | Optional override directory containing a custom `food-catalog.db.gz` and `catalog-manifest.json`. |
| `USDA_API_KEY` | No | `DEMO_KEY` | Free [USDA FoodData Central API key](https://fdc.nal.usda.gov/api-key-signup.html) for higher rate limits on live whole-food searches. |
| `FATSECRET_CLIENT_ID` / `FATSECRET_CLIENT_SECRET` | No | — | Strictly opt-in live-only FatSecret OAuth2 credentials (never scraped or stored in distributed catalog files). |
| `EDAMAM_APP_ID` / `EDAMAM_APP_KEY` | No | — | Strictly opt-in live-only Edamam Food Database API credentials. |
| `NUTRITIONIX_APP_ID` / `NUTRITIONIX_APP_KEY` | No | — | Strictly opt-in live-only Nutritionix API credentials. |
| `AI_BASE_URL` | No | — | Base URL of an OpenAI-compatible API (e.g., `https://openrouter.ai/api/v1`, `https://api.openai.com/v1`, `http://localhost:11434/v1`). |
| `AI_API_KEY` | No | — | Primary API key for your AI provider. |
| `AI_MODEL` | No | — | Primary vision-capable model ID (e.g., `google/gemini-2.5-flash`, `gpt-4o-mini`). |
| `AI_FALLBACK_API_KEYS` | No | — | Comma-separated backup API keys tried automatically if the primary fails or rate-limits. |
| `AI_FALLBACK_MODELS` | No | — | Comma-separated backup model IDs tried in priority order. |
| `AI_CUSTOM_HEADERS` | No | `{}` | JSON object of extra headers sent to the AI provider (e.g., `{"HTTP-Referer":"https://example.com","X-Title":"openCalory"}`). |
| `TURSO_DATABASE_URL` | No | `file:./opencalory.db` | libSQL/SQLite connection URL (`libsql://...` for Turso Cloud or `file:...` for local SQLite). Also accepts `DATABASE_URL`. |
| `TURSO_AUTH_TOKEN` | No | — | Auth token for Turso Cloud. Also accepts `DATABASE_AUTH_TOKEN`. |
| `SYNC_ACCESS_KEY` | No | — | Passphrase protecting `/api/db/sync` and `/api/ai/*`. Strongly recommended on public deployments. |
| `SHORTCUT_API_KEY` | No | — | Bearer token enabling `GET /api/weight/latest` for Apple Health iOS Shortcut automation. |

---

## Optional Integrations

### Configuring AI Providers

openCalory works with any OpenAI-compatible `/chat/completions` endpoint that supports image inputs:

- **OpenRouter:** `AI_BASE_URL=https://openrouter.ai/api/v1`, `AI_MODEL=google/gemini-2.5-flash`
- **OpenAI:** `AI_BASE_URL=https://api.openai.com/v1`, `AI_MODEL=gpt-4o-mini`
- **Google Gemini (OpenAI compatibility endpoint):** `AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`, `AI_MODEL=gemini-2.5-flash`
- **Local Ollama / vLLM:** `AI_BASE_URL=http://localhost:11434/v1`, `AI_API_KEY=ollama`, `AI_MODEL=llama3.2-vision`

Meal scans and Meal Ideas can also use providers that return a complete reply instead of streaming. In that case, the app shows **Waiting for the full reply** rather than a chunk count.

### Garmin Index Scale Sync

Each household profile can save its own **Garmin Personal API key** in **Settings → Sync & AI → Garmin scale sync**. A continuously running self-hosted openCalory server imports weigh-ins directly from Garmin Connect, with no companion app. See the [Garmin setup guide](docs/garmin-scale.md).

For AI, sync and server failures in Docker, see [server diagnostics](docs/server-diagnostics.md).

### Apple Health iOS Shortcut Sync

If you set `SHORTCUT_API_KEY`, open **Settings → Apple Health iOS Shortcut** in the app for a copy-paste 5-step iOS Personal Automation guide. The endpoint:

```http
GET /api/weight/latest?tz=America/New_York
Authorization: Bearer <SHORTCUT_API_KEY>
```

returns today's latest weigh-in (`id`, `date`, `weight_kg`, `weight_lb`, `recorded_at`), or `null` fields if no weigh-in was logged today.

### Built-In Food Database Catalog

openCalory embeds a unified **SQLite FTS5 catalog** (`public/data/food-catalog.db.gz` and `public/data/catalog-manifest.json`) directly in the repository with **130,362 deeply deduplicated foods** compressed to **20.17 MiB** (83.39 MiB uncompressed) — zero runtime fetching or extra setup required on Vercel, Docker, or local installs. In supported browsers, a background Web Worker verifies available OPFS storage quota, syncs the catalog once, and runs full-text and barcode queries locally with **~7ms median latency** offline (falling back transparently to `/api/foods/search` and `/api/foods/barcode/[code]` when OPFS is unavailable).

To rebuild the built-in catalog locally from upstream open datasets (or include your own local CSV nutrition tables):

```bash
npm run food-db:build
```

You can also import your own `.csv` or `.json` nutrition tables directly in the app via **Settings → Food Database Catalog**. See [DATA_LICENSES.md](./DATA_LICENSES.md) for the full list of upstream open nutrition datasets and attributions.

---

## Development & Testing

```bash
npm run dev         # Start Next.js dev server (Turbopack)
npm test            # Run all Vitest unit & component tests
npm run test:watch  # Run Vitest in interactive watch mode
npm run lint        # Run ESLint
npm run build       # Build for production
```

---

## Contributing

Contributions, bug reports, and feature ideas are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) for development guidelines, core principles, and pull request expectations.

See the [changelog](CHANGELOG.md) for release history and the [project roadmap](todo.md) for open and deferred work.

## License

The openCalory application source code is licensed under the [MIT License](./LICENSE).

The compiled food catalog artifacts (`food-catalog.db` / `food-catalog.db.gz`) combine open nutrition datasets (including Open Food Facts and OpenNutrition) and are distributed under the **Open Database License (ODbL-1.0)**; see [DATA_LICENSES.md](./DATA_LICENSES.md) for full dataset attributions and commercial API policies.
