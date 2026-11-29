import unittest
from datetime import date
from io import BytesIO
import json
from unittest.mock import patch

from scripts.garmin_sync import ConnectorError, endpoint, index_weights


class GarminConnectorTests(unittest.TestCase):
    def test_personal_api_exchanges_key_and_uploads_only_normalized_weight(self):
        from scripts.garmin_sync import personal_weights

        rows = [{'calendarDate': '2026-06-30', 'timestampGMT': 1782882000000,
                 'weight': 81.35, 'bodyFat': 20}]
        with patch('scripts.garmin_sync.build_opener') as build_opener:
            request = build_opener.return_value.open
            request.side_effect = [BytesIO(json.dumps(response).encode())
                                   for response in ({'access_token': 'fixture-token'}, rows)]
            self.assertEqual(personal_weights('fixture-key', date(2026, 7, 1)), [
                {'sampleId': '01782882000000', 'date': '2026-06-30',
                 'recordedAt': '2026-07-01T05:00:00.000Z', 'weightKg': 81.35},
            ])
            self.assertEqual([(r.full_url, r.get_method(), r.get_header('Authorization'))
                              for r, in (call.args for call in request.call_args_list)], [
                ('https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token',
                 'POST', 'ApiKey fixture-key'),
                ('https://personal.connectapi.garmin.com/weight-service/weight/all/2026-06-25/2026-07-01',
                 'GET', 'Bearer fixture-token'),
            ])

    def test_only_index_samples_with_kg_and_local_date(self):
        scale = {'sourceType': 'INDEX_SCALE', 'samplePk': 123, 'calendarDate': '2026-06-30',
                 'timestampGMT': 1782882000000, 'weight': 81350, 'bodyFat': 20}
        data = {'dateWeightList': [scale, dict(scale, samplePk=456, sourceType='MANUAL')]}
        self.assertEqual(list(index_weights(data)), [
            {'sampleId': '123', 'date': '2026-06-30', 'recordedAt': '2026-07-01T05:00:00.000Z',
             'weightKg': 81.35},
        ])
        self.assertEqual(list(index_weights({'dateWeightList': []})), [])
        with self.assertRaises(ConnectorError):
            list(index_weights({'dateWeightList': [dict(scale, weight='NaN')]}))

    def test_only_sends_keys_over_https_or_local_loopback(self):
        self.assertEqual(endpoint('https://diary.example/'), 'https://diary.example/api/weight/garmin')
        self.assertEqual(endpoint('http://127.0.0.1:3000'), 'http://127.0.0.1:3000/api/weight/garmin')
        for url in ('http://diary.example/', 'https://me:secret@diary.example/', 'file:///tmp/test'):
            with self.subTest(url=url), self.assertRaises(ConnectorError):
                endpoint(url)
