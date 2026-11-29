import unittest

from scripts.garmin_sync import ConnectorError, endpoint, index_weights


class GarminConnectorTests(unittest.TestCase):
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
