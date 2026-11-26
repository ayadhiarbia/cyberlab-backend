from django.test import TestCase
from rest_framework.test import APIClient
from .models import Alert, SecurityEvent


class LogIngestViewTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.url = "/api/soc/ingest/"
        self.log = {
            "event_type": "ssh_login_failed",
            "source_ip": "185.220.101.42",
            "target_asset": "WebServer01",
            "severity": "HIGH",
            "payload": "Failed password for root",
        }

    def test_ingest_accepts_anonymous_request(self):
        response = self.client.post(self.url, self.log, format="json")

        self.assertEqual(response.status_code, 201)
        self.assertEqual(SecurityEvent.objects.count(), 1)
        self.assertEqual(response.data["detail"], "Log ingested successfully.")
        self.assertFalse(response.data["alert_created"])

    def test_third_matching_high_event_creates_alert(self):
        responses = [
            self.client.post(self.url, self.log, format="json")
            for _ in range(3)
        ]

        self.assertEqual(Alert.objects.count(), 1)
        self.assertFalse(responses[0].data["alert_created"])
        self.assertFalse(responses[1].data["alert_created"])
        self.assertTrue(responses[2].data["alert_created"])
        self.assertEqual(Alert.objects.first().events.count(), 3)

    def test_invalid_source_ip_is_rejected(self):
        response = self.client.post(
            self.url,
            {**self.log, "source_ip": "not-an-ip"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(SecurityEvent.objects.count(), 0)
