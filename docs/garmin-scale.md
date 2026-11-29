# Garmin Index scale sync

openCalory syncs directly with Garmin Connect using the official Garmin Personal API. No companion app or separate openCalory sync key is required.

## Set up a household profile

1. Create a [Garmin Personal API key](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) in your own Garmin Connect account.
2. Sign in to your openCalory household profile over HTTPS (loopback HTTP also works for local development). Open **Settings → Sync & AI → Garmin scale sync**, paste the key into **Garmin Personal API key**, then select **Save Garmin key**.
3. Select **Sync now** to import available Garmin weight history, then check **Trends** for a known weigh-in. Run this once after upgrading from the older recent-only importer or replacing your key. Once a full sync succeeds, a continuously running self-hosted server checks whether a pull is due every minute, but makes at most one successful automatic Garmin pull per profile in each rolling 24-hour window. A failed automatic pull retries no sooner than one hour later. Automatic sync is not guaranteed on serverless or sleeping hosts; the next scheduler run catches up after the host returns.

For a shared Garmin Index scale, invite the second person through **Garmin Connect → Garmin Devices → Index → Manage People**. Each person uses their own Garmin account and API key. Check the initials on the scale at every weigh-in: openCalory cannot tell when Garmin assigned a reading to the wrong account.

## Key storage and imports

The Garmin key is encrypted in the server-side profile registry and is never shown again. The `.garmin-key` file next to the owner database is needed to decrypt it; protect both files and keep them out of shared backups. When the key expires, create a replacement in Garmin Connect and select **Replace Garmin key**. If it is exposed, revoke it in Garmin Connect. **Remove Garmin key** stops future syncs without deleting imported readings.

openCalory uses the [Garmin Personal API range endpoint](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/) with `includeAll=true`, so multiple readings on the same day are included. It uses adjacent readings only to find older history, not as import rows. Scheduled sync picks up from the last successful checkpoint with a seven-day overlap for late arrivals. Use **Sync now** again for older backdated entries; already imported or deliberately deleted entries are not re-added. Body-composition metrics are not imported. Manual Garmin weigh-ins may appear because this API does not identify the source device.

If you previously scheduled an external Garmin connector, stop that job. Its upload endpoint has been removed. Existing weigh-ins and saved Garmin Personal API keys remain in place, although readings imported by the old community client may overlap with new imports.

## Troubleshoot a failed sync

In Docker, click **Sync now**, then check `/app/data/log.txt` in the container (or `log.txt` on the host in the directory mounted at `/app/data`). Each attempt records a UTC timestamp, a random attempt ID, whether it was manual or scheduled, and the stage and HTTP or connection error when it fails. It never records keys, tokens, profile IDs, weigh-ins, or raw Garmin responses.

Allow up to 30 seconds for buffered entries to appear. See [server diagnostics](server-diagnostics.md) for rotation, permissions, and the Docker logs fallback.
