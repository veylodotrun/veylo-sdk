import secrets
import unittest
from unittest.mock import patch
from veylo import Veylo, VeyloError


class ClientTests(unittest.TestCase):
    def setUp(self):
        self.key = 'vy_' + secrets.token_hex(32)
        self.api = Veylo(api_key=self.key, base_url='http://localhost')

    def test_origin(self):
        with self.assertRaises(ValueError):
            Veylo(api_key=self.key, base_url='http://example.invalid')

    @patch('veylo.http.client.HTTPConnection')
    def test_read(self, conn):
        reply = conn.return_value.getresponse.return_value
        reply.status = 200
        reply.getheader.return_value = None
        reply.read.return_value = b'{"chainId": 4663}'
        data, _ = self.api.get('/v1/mainnet/block')
        self.assertEqual(data['chainId'], 4663)

    @patch('veylo.http.client.HTTPConnection')
    def test_expired_key(self, conn):
        reply = conn.return_value.getresponse.return_value
        reply.status = 401
        reply.getheader.return_value = None
        reply.read.return_value = b'{"error":"Expired"}'
        with self.assertRaises(VeyloError) as caught:
            self.api.secrets()
        self.assertEqual(caught.exception.status, 401)

    def test_id_validation(self):
        with self.assertRaises(ValueError):
            self.api.records('../other')
