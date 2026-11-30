# Garmin workout-sync research notes

## Garmin Personal API compatibility

The existing Garmin integration already performs the Personal API key-to-bearer-token exchange and sends bearer-authenticated requests to `https://personal.connectapi.garmin.com`. Garmin’s official Personal API FAQ says the key is exchanged for an OAuth2 access token, valid for 24 hours or until key expiry, with no refresh tokens. The existing token flow can therefore be reused for other supported Personal API GET resources; endpoint access is not implied merely by using the same token.

Garmin’s official `connect-personal-api-python` client documents these activity operations and exact request paths:

- List/search activities: `GET /activitylist-service/activities/search/activities` (supports `start`, `limit`, optional date and activity-type filters).
- Activity details: `GET /activity-service/activity/{activity_id}`.
- Activity workout segments: `GET /activity-service/activity/{activity_id}/workouts`.
- Download activity file: `GET /download-service/files/activity/{activity_id}` (ZIP bytes).

Garmin’s published Swagger specification confirms the activity list uses `SummarizedActivityDTO` entries and documents zero-based offsets, inclusive local dates, local start time, duration in seconds, distance in meters, and energy in kilocalories. The importer uses an approximately 90-day lookback and excludes child activities. Tests use synthetic responses matching the documented contract; no live account was contacted.

## Product/API scope

Garmin’s FAQ explicitly says the Personal API is for an individual’s own data and “is not intended for commercial applications serving multiple end users.” openCalory’s per-household profile model is multi-user in product scope, so reusing individually supplied keys does not itself establish that this usage is permitted. Resolve the applicable Garmin terms/program approval before broadening or representing the integration as a supported multi-user service.

## MyFitnessPal exercise design reference

MyFitnessPal’s API documentation describes partner integrations logging discrete exercise diary entries, separate from all-day step entries. It emphasizes requiring start time and duration for discrete exercise and step records to prevent duplicate activity logging. Its diary POST schema requires exercise, duration, and energy for cardio entries, with optional start time and fields such as distance and heart-rate metrics. This supports modeling each Garmin workout as an idempotent discrete exercise record, rather than converting workouts to daily step totals or calorie adjustments without provenance.

## Implementation constraints suggested by the sources and current app

- Reuse the encrypted per-profile key/token exchange, but use a separate activity sync path/cursor; do not route workouts through the weight importer or its date cursor.
- Treat Garmin activity IDs as stable external identifiers for deduplication; store source, activity type/name, start instant/timezone semantics, duration, distance and supplied energy distinctly. Do not invent energy when Garmin does not provide it.
- Page using Garmin’s documented search parameters; bound page size/history and tolerate optional or missing measurements.
- Consider overlapping incremental windows for late-uploaded/backdated activities, analogous to weight sync, but upsert by external activity ID to avoid duplicate imports.
- Keep summary import separate from FIT/GPX/TCX file download: detailed sensor/lap data is a separate, potentially larger feature and should not be assumed necessary for basic workout logging.
- Avoid automatically importing all-day step/activity summaries alongside discrete workouts unless duplicate-calorie treatment is explicit; MyFitnessPal’s guidance specifically warns about double-counting.

## Sources

- Manual workout estimates use standard adult MET values from the [2024 Adult Compendium of Physical Activities](https://pacompendium.com/adult-compendium/). The calculator reports gross energy (`MET × 3.5 × body weight in kg × minutes ÷ 200`, rounded to kcal). Individual lifts without a specific value use a comparable resistance-training activity; sets, reps, and weight lifted do not determine the estimate. Garmin retains its reported calories, and neither source adjusts the food calorie goal.

- The [MyFitnessPal exercise lookup](https://www.myfitnesspal.com/exercise/lookup) is a workflow reference: find or choose an activity, enter body weight and duration, and preview the estimate. [MyFitnessPal documents its use of METs](https://support.myfitnesspal.com/hc/en-us/articles/360032272372-Understanding-changes-in-your-exercise-calories), but openCalory uses its own bundled catalog, not MyFitnessPal's database, account data, or exact calculator. The [Compendium publishers](https://pacompendium.com/) permit commercial use and ask users to cite the source and retain the MET values. Example: [running at 9 mph](https://pacompendium.com/running/) is activity 12110 (13.0 MET); 30 minutes at 173.5 lb gives about 537 kcal with openCalory's formula.

- Garmin Personal API FAQ: https://developer.garmin.com/gc-developer-program/personal/personal-faq
- Garmin Personal API overview: https://developer.garmin.com/gc-developer-program/personal/personal-api
- Garmin Personal API Swagger: https://developer.garmin.com/gc-developer-program/personal/swagger-docs/
- Garmin-maintained Personal API Python client, endpoint wrappers: https://github.com/garmin/connect-personal-api-python
- MyFitnessPal API, tracking all-day steps and discrete exercises: https://myfitnesspalapi.com/docs/appendix-tracking-all-day-steps
- MyFitnessPal API, diary POST schema: https://myfitnesspalapi.com/docs/diary-post/
