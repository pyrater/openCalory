# Garmin Index scale sync

A shared Garmin Index scale sends each reading to the Garmin Connect account selected on the scale. Invite the second person through **Garmin Connect → Garmin Devices → Index → Manage People**, and have them accept with their own Garmin account. Check the initials on the scale at every weigh-in; correct them on the device if needed. openCalory cannot tell when a reading was assigned to the wrong Garmin account.

## Recommended: Garmin Connect Personal API

1. Create a [Garmin Personal API key](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) in your own Garmin Connect account.
2. Sign in to your openCalory household profile over HTTPS (loopback HTTP also works for local development). Open **Settings → Sync & AI → Garmin scale sync**, paste the new key into **Garmin Personal API key**, then select **Save Garmin key**. No separate openCalory connector key is needed.
3. Select **Sync now** and check **Trends** for a known weigh-in. A continuously running self-hosted openCalory server also checks Garmin about once an hour without a browser, PC, or separate script. Background scheduling is not guaranteed on serverless or sleeping hosts.

The key is encrypted in the server-side profile registry and is never shown again. The companion `.garmin-key` file next to the owner database is needed to decrypt it; protect both files and keep them out of shared backups. When the Garmin key expires, generate a replacement in Garmin Connect and select **Replace Garmin key**. **Remove Garmin key** stops future server syncs without deleting imported readings. Saving a key opts that profile into server-side polling of Garmin weight history only, with no body-composition imports. Manual Garmin entries may appear because the API does not identify the source device. Stop any external connector for that profile before switching; older community-client imports may overlap.

## Optional: external Personal API connector

Use this mode if you prefer to keep the Garmin key off the web server. The scale still syncs to Garmin Connect over Wi-Fi. Schedule the [official Personal API](https://developer.garmin.com/gc-developer-program/personal/personal-api/) connector on an always-on host, such as your NAS, instead of your PC.

1. In the matching openCalory household profile, open **Settings → Sync & AI → Garmin scale sync → External connector (optional) → Generate sync key**.
2. Create a [Garmin Personal API key](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) in that person's Garmin Connect account. Treat it like a password. Each person needs their own Garmin and openCalory keys.
3. From the source checkout on the scheduler host, run these commands with Python 3.11+ (no third-party packages needed for Personal API mode):

   ```sh
   python3 scripts/garmin_sync.py --profile my-profile --personal-api connect
   python3 scripts/garmin_sync.py --profile my-profile sync
   ```

   Enter your openCalory HTTPS URL (loopback HTTP is also allowed) and the two keys at the private prompts, not on the command line. Verify the reading in **Trends**. For automatic imports, schedule the second command hourly using absolute paths under the same OS user and with the same home directory. Set the scheduler's timezone to match your Garmin calendar and don't overlap runs for the same profile.

The connector exchanges the Garmin key for a short-lived token on each run, then reads seven days of weight entries from Garmin. It sends only the weight, Garmin calendar date, timestamp, and a deduplication ID to your openCalory server. Garmin's documented [weight response](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/) doesn't identify the device, so **manual Garmin weigh-ins may also be imported**; body-composition data is not stored or uploaded. If switching from the legacy connector, stop it first and check for overlap in the seven-day window: the two modes use different sample IDs, so previously imported readings can appear again.

The two keys are stored in `~/.opencalory-garmin/<profile>/connector.json` under the scheduler account (owner-only permissions on POSIX). Keep that directory out of cloud sync and shared backups. Garmin keys expire; run `set-garmin-key` in place of `sync` to enter a replacement. If a key is exposed, revoke it in Garmin Connect before creating the replacement. Existing Garmin weigh-ins are kept if you disconnect.

## Legacy connector (community Garmin Connect client)

1. Enable [household profiles](../README.md) on the self-hosted openCalory server. Sign into **your** openCalory profile, then go to **Settings → Sync & AI → Garmin scale sync → External connector (optional) → Generate sync key**. The key is shown once and can only submit weight readings to that profile. Do not share it with the other person or put it in chat.
2. On a machine that can reach Garmin Connect and openCalory, install Python 3.12+ and set up a virtual environment from this source checkout:

   ```powershell
   py -3.13 -m venv .venv-garmin
   .\.venv-garmin\Scripts\python.exe -m pip install -r scripts/garmin-requirements.txt
   .\.venv-garmin\Scripts\python.exe scripts/garmin_sync.py --profile joe connect
   .\.venv-garmin\Scripts\python.exe scripts/garmin_sync.py --profile joe sync
   ```

   On Linux/macOS use `python3.12 -m venv .venv-garmin` and replace `.\.venv-garmin\Scripts\python.exe` with `./.venv-garmin/bin/python`. Enter the **HTTPS** URL for your openCalory instance (loopback HTTP is also supported), the key from your openCalory profile, and credentials for your own Garmin Connect account. If Garmin asks for an MFA code, enter it at the terminal prompt. Garmin passwords are not saved or sent to openCalory. The connector stores local Garmin session tokens and the openCalory sync key under `~/.opencalory-garmin/`; do not share that directory or keep it in a cloud-synced folder.
3. Repeat as the other person, with a different connector name (e.g. `megan`), that person's **own** openCalory key, and their **own** Garmin Connect account. After each first sync, check **Trends** in the matching openCalory profile, and compare a known recent reading with Garmin Connect. The settings card shows the last successful connector check, even when there are no new readings.
4. For automatic imports, schedule the tested `sync` command for each profile in Windows Task Scheduler or cron (e.g. hourly). Use the full paths to the virtual-environment Python executable and `scripts/garmin_sync.py`, and run under the same OS user who ran `connect`. The machine must be awake and online, but openCalory need not be open. Do not overlap scheduled runs for the same local connector profile. The connector is optional and is not part of the openCalory web container.

The legacy connector checks the current Garmin day and six preceding days for readings Garmin labels `INDEX_SCALE`. It imports weight only, keeps the measurement's Garmin calendar date, leaves existing entries alone, and won't duplicate a reading on retry. The first sync can import recent historical readings. Manual Garmin entries, other devices, and body-composition metrics are not imported in this mode. If openCalory is already open, refocus the app or use its central database sync control to pull recent server changes.

**Replace sync key** immediately invalidates the old key for new requests; run `set-key` instead of `sync` once to update the connector. **Disconnect** stops future imports without deleting prior weigh-ins. Stop the scheduled task and remove that specific connector directory if you no longer want its Garmin session saved locally. If the Garmin session expires, stop that profile's scheduled task, then move its old connector directory out of `~/.opencalory-garmin/` and rerun `connect` for the same account and slot.

Garmin can change or restrict community-client access; if login fails, check Garmin Connect directly and do not repeatedly retry it.
