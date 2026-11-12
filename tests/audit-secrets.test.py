import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('audit', Path(__file__).parents[1] / 'scripts/audit-secrets.py')
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)

class SecretAuditTests(unittest.TestCase):
    def test_detects_secret_without_returning_value(self):
        value = b'sb_' + b'secret_' + b'x' * 40
        found = audit.detect(value)
        self.assertEqual(found[0][0], 'supabase-secret')
        self.assertNotIn(value.decode(), str(found))

    def test_public_key_and_empty_template_are_not_flagged(self):
        self.assertEqual(audit.detect(b'VITE_SUPABASE_ANON_KEY=\nsb_publishable_example'), [])

    def test_service_role_jwt_is_flagged(self):
        import base64, json
        payload = base64.urlsafe_b64encode(json.dumps({'role': 'service_role'}).encode()).rstrip(b'=')
        token = b'eyJhbGciOiJIUzI1NiJ9.' + payload + b'.' + b'x' * 40
        self.assertEqual(audit.detect(token)[0][0], 'supabase-service-role-jwt')

if __name__ == '__main__': unittest.main()
