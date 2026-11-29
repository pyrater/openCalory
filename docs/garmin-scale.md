# Garmin Index scale sync

openCalory syncs directly with Garmin Connect using the official Garmin Personal API. No companion app or separate openCalory sync key is required.

## Set up a household profile

1. Create a [Garmin Personal API key](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) in your own Garmin Connect account.
2. Sign in to your openCalory household profile over HTTPS (loopback HTTP also works for local development). Open **Settings → Sync & AI → Garmin scale sync**, paste the key into **Garmin Personal API key**, then select **Save Garmin key**.
3. Select **Sync now** and check **Trends** for a known weigh-in. A continuously running self-hosted openCalory server also checks Garmin about once an hour. Automatic sync is not guaranteed on serverless or sleeping hosts.

For a shared Garmin Index scale, invite the second person through **Garmin Connect → Garmin Devices → Index → Manage People**. Each person uses their own Garmin account and API key. Check the initials on the scale at every weigh-in: openCalory cannot tell when Garmin assigned a reading to the wrong account.

## Key storage and imports

The Garmin key is encrypted in the server-side profile registry and is never shown again. The `.garmin-key` file next to the owner database is needed to decrypt it; protect both files and keep them out of shared backups. When the key expires, create a replacement in Garmin Connect and select **Replace Garmin key**. If it is exposed, revoke it in Garmin Connect. **Remove Garmin key** stops future syncs without deleting imported readings.

Saving a key opts that profile into server-side polling of recent Garmin weight history. Body-composition metrics are not imported. Manual Garmin weigh-ins may appear because Garmin's API does not identify the source device.

If you previously scheduled an external Garmin connector, stop that job. Its upload endpoint has been removed. Existing weigh-ins and saved Garmin Personal API keys remain in place, although readings imported by the old community client may overlap with new imports.

## Troubleshoot a failed sync

In Docker, click **Sync now**, then check `/app/data/log.txt` in the container (or `log.txt` on the host in the directory mounted at `/app/data`). Each attempt records a UTC timestamp, a random attempt ID, whether it was manual or scheduled, and the stage and HTTP or connection error when it fails. It never records keys, tokens, profile IDs, weigh-ins, or raw Garmin responses.

Allow up to 30 seconds for buffered entries to appear. See [server diagnostics](server-diagnostics.md) for rotation, permissions, and the Docker logs fallback.
