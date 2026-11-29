# Server diagnostics

Docker enables JSON Lines diagnostics on stdout immediately and in `/app/data/log.txt` in batches. With the example Compose setup this is `./data/log.txt` on the host. Outside Docker, set `OPENCALORY_LOG_FILE` to a writable path to enable both outputs. `OPENCALORY_GARMIN_LOG_FILE` is supported as a fallback for older configurations.

The log covers AI provider calls (such as connection failure, timeout, credentials rejected, rate limits and invalid responses), Garmin sync stages, and server-side failures and slow requests in selected health, sync, auth, profile, food and weight routes. Use the UTC timestamp and generated `requestId` to connect API events with provider events, or `attempt` to match Garmin sync events. These are diagnostic IDs, not user IDs. Logs do not contain keys, cookies, prompts, photos, health records, provider URLs, or raw payloads. Keep the data directory private; do not publish it through a web server.

## Writes and retention

- The file copy uses a bounded 64 KiB memory buffer. The first queued entry schedules a flush in 30 seconds; there is no periodic app log write when idle. Ordinary fast successful sync polls are not logged to either output. Docker can persist stdout as it arrives; the example Compose logging driver rotates that copy separately.
- Each flush appends one batch. The logger reserves some buffer space for errors and reports dropped events if the buffer fills. Normal Node shutdown flushes pending entries; a forced kill or crash may lose entries that have not reached disk.
- The active file rotates at 1 MiB, with three backups (`log.txt.1` through `log.txt.3`), for about 4 MiB total under the normal single-container deployment. Do not share a log path across replicas. The container user needs write access to the directory; newly created files use mode `0600`. If the file is unavailable, the terminal events are still available, and the logger adds a warning without reprinting the batch.

## Investigating a failure

Run `docker compose logs -f --tail=50 opencalory` and reproduce the issue to see diagnostics live. To check the file instead, allow up to 30 seconds, then run `docker compose exec opencalory tail -n 50 /app/data/log.txt`. Browser-only failures, requests that never reach openCalory, and failures that prevent it from starting need browser, proxy, or container diagnostics respectively.
