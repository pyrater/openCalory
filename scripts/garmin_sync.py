#!/usr/bin/env python3
"""Read Garmin Index weigh-ins for one account and send them to openCalory."""
import argparse
from datetime import date, datetime, timedelta, timezone
from getpass import getpass
import json
import logging
import os
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class ConnectorError(Exception):
    """A sanitized error suitable for displaying to the user."""


def endpoint(url):
    parts = urlsplit(url)
    loopback = parts.hostname in ('localhost', '127.0.0.1', '::1')
    if (not parts.hostname or parts.username is not None or parts.password is not None
            or parts.query or parts.fragment
            or not (parts.scheme == 'https' or (parts.scheme == 'http' and loopback))):
        raise ConnectorError('Use an HTTPS openCalory URL (HTTP is allowed only on loopback).')
    return url.rstrip('/') + '/api/weight/garmin'


def index_weights(data):
    if not isinstance(data, dict) or not isinstance(data.get('dateWeightList'), list):
        raise ConnectorError('Garmin returned an unexpected weight response.')
    for row in data['dateWeightList']:
        if not isinstance(row, dict):
            raise ConnectorError('Garmin returned an unexpected weight response.')
        if row.get('sourceType') != 'INDEX_SCALE':
            continue
        try:
            sample_id = str(row['samplePk'])
            if not re.fullmatch(r'[0-9]{1,24}', sample_id):
                raise ValueError()
            weight = row['weight'] / 1000  # The Connect snapshot reports grams.
            if not 1 <= weight <= 500:
                raise ValueError()
            timestamp = row['timestampGMT']
            if isinstance(timestamp, (int, float)) and not isinstance(timestamp, bool):
                recorded_at = datetime.fromtimestamp(timestamp / 1000, tz=timezone.utc)
            elif isinstance(timestamp, str):
                recorded_at = datetime.fromisoformat(timestamp)
                recorded_at = (recorded_at.replace(tzinfo=timezone.utc) if recorded_at.tzinfo is None
                               else recorded_at.astimezone(timezone.utc))
            else:
                raise ValueError()
            yield {'sampleId': sample_id, 'date': date.fromisoformat(row['calendarDate']).isoformat(),
                   'recordedAt': recorded_at.isoformat(timespec='milliseconds').replace('+00:00', 'Z'),
                   'weightKg': weight}
        except (KeyError, ValueError, TypeError, OverflowError, OSError):
            raise ConnectorError('Garmin returned an invalid Index scale measurement; nothing imported.') from None


def write_config(file, config):
    temporary = file.with_suffix('.new')
    with os.fdopen(os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'w', encoding='utf-8') as stream:
        json.dump(config, stream)
    temporary.replace(file)


def checked_key():
    key = getpass('openCalory Garmin sync key: ')
    if not re.fullmatch(r'[A-Za-z0-9_-]{43}', key):
        raise ConnectorError('Use the key generated in openCalory Settings → Garmin scale sync.')
    return key


def upload(url, key, weights):
    request = Request(endpoint(url), method='POST', data=json.dumps({'weights': weights}).encode(),
                      headers={'Content-Type': 'application/json', 'Authorization': f'Bearer {key}'})
    try:
        with build_opener(NoRedirect()).open(request, timeout=30) as response:
            return json.load(response)['imported']
    except HTTPError as error:
        if error.code == 401:
            raise ConnectorError('openCalory rejected the sync key. Generate or replace it in Settings, then run set-key.') from None
        raise ConnectorError(f'openCalory returned HTTP {error.code}. Check the URL and household profile setup.') from None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--profile', required=True, help='Local connector name, e.g. joe or megan')
    parser.add_argument('action', choices=['connect', 'sync', 'set-key'])
    args = parser.parse_args()
    if not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,39}', args.profile):
        parser.error('Use a local profile name made of lowercase letters, digits, - and _.')
    base = Path.home() / '.opencalory-garmin' / args.profile
    file = base / 'connector.json'
    tokens = base / 'garmin-session'
    os.umask(0o077)
    logging.disable(logging.CRITICAL)  # Never print Garmin request or response details.
    try:
        if args.action != 'sync' and not sys.stdin.isatty():
            raise ConnectorError('Open an interactive terminal to enter credentials privately.')
        if args.action == 'connect':
            if file.exists():
                raise ConnectorError('This connector already exists. Use set-key or a new local profile name.')
            url = input('openCalory URL: ').strip()
            endpoint(url)
            key = checked_key()
            email = input('This person’s Garmin Connect email: ').strip()
            password = getpass('Garmin Connect password: ')
            from garminconnect import Garmin
            # Sign in fresh, rather than letting the library reuse any old account in this slot.
            base.mkdir(parents=True, exist_ok=True, mode=0o700)
            client = Garmin(email, password, prompt_mfa=lambda: getpass('Garmin MFA code: '))
            with TemporaryDirectory(dir=base) as empty_store:
                client.login(empty_store)
                tokens.mkdir(exist_ok=True, mode=0o700)
                client.client.dump(str(tokens))
            write_config(file, {'url': url, 'key': key})
            print('Connector saved. Run sync to verify the first import.')
        else:
            if not file.is_file():
                raise ConnectorError('No connector for this profile. Run connect first.')
            config = json.loads(file.read_text(encoding='utf-8'))
            if args.action == 'set-key':
                config['key'] = checked_key()
                write_config(file, config)
                print('Sync key replaced.')
                return 0
            from garminconnect import Garmin
            client = Garmin()
            client.login(str(tokens))
            today = client.today()
            start = today - timedelta(days=6)
            weights = list(index_weights(client.get_weight_snapshot(start.isoformat(), today.isoformat())))
            imported = 0
            for offset in range(0, max(1, len(weights)), 200):
                imported += upload(config['url'], config['key'], weights[offset:offset + 200])
            print(f'Garmin sync complete: {imported} new scale weigh-in(s).')
        return 0
    except ConnectorError as error:
        print(error, file=sys.stderr)
        return 1
    except ImportError:
        print('Install the Garmin connector requirements first (see docs/garmin-scale.md).', file=sys.stderr)
        return 1
    except Exception:
        print('Garmin sync failed. Check connectivity and the Garmin session. If the session expired, reconnect.', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
