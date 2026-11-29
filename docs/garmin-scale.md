# Garmin Index scale sync

A shared Garmin Index scale sends each reading to the Garmin Connect account selected on the scale. Invite the second person through **Garmin Connect → Garmin Devices → Index → Manage People**, and have them accept with their own Garmin account. Check the initials on the scale at every weigh-in; correct them on the device if needed. openCalory cannot tell when a reading was assigned to the wrong Garmin account.

## Set up each person once

1. Enable [household profiles](../README.md) on the self-hosted openCalory server. Sign into **your** openCalory profile, then go to **Settings → Sync & AI → Garmin scale sync → Generate sync key**. The key is shown once and can only submit weight readings to that profile. Do not share it with the other person or put it in chat.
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

The connector checks the current Garmin day and six preceding days for readings Garmin labels `INDEX_SCALE`. It imports weight only, keeps the measurement's Garmin calendar date, leaves existing entries alone, and won't duplicate a reading on retry. The first sync can import recent historical readings. Manual Garmin entries, other devices, and body-composition metrics are not imported. If openCalory is already open, refocus the app or use its central database sync control to pull recent server changes.

**Replace sync key** immediately invalidates the old key for new requests; run `set-key` instead of `sync` once to update the connector. **Disconnect** stops future imports without deleting prior weigh-ins. Stop the scheduled task and remove that specific connector directory if you no longer want its Garmin session saved locally. If the Garmin session expires, stop that profile's scheduled task, then move its old connector directory out of `~/.opencalory-garmin/` and rerun `connect` for the same account and slot.

This uses the community Garmin Connect client, not Garmin's partner Health API. Garmin can change or restrict this access; if login fails, check Garmin Connect directly and do not repeatedly retry it.
