from unittest.mock import patch

import requests
from django.test import SimpleTestCase

from .llm_client import OllamaClient, OllamaError


class OllamaClientTests(SimpleTestCase):
    @patch('ai.llm_client.requests.post', side_effect=requests.exceptions.Timeout)
    def test_timeout_returns_a_clear_french_error(self, _post):
        client = OllamaClient(timeout=180)

        with self.assertRaisesMessage(OllamaError, "L'IA a mis trop de temps à répondre."):
            client.generate(prompt='Generate a course')
