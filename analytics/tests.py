from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from ctf.models import CTFSubmission, Challenge
from labs.models import Lab, LabSession
from soc.models import Incident
from vulnerabilities.models import Vulnerability


class AnalyticsDashboardTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.trainer = user_model.objects.create_user(
            username='trainer',
            password='test-password',
            role='TRAINER',
        )
        self.student = user_model.objects.create_user(
            username='student',
            password='test-password',
            role='STUDENT',
        )
        self.no_score_student = user_model.objects.create_user(
            username='no-score',
            password='test-password',
            role='STUDENT',
        )
        self.client = APIClient()
        self.client.force_authenticate(self.trainer)

    def test_dashboard_aggregates_competition_and_activity(self):
        challenge = Challenge.objects.create(
            title='Solved challenge',
            description='Description',
            flag='KRYPTON{solved}',
            points=125,
        )
        CTFSubmission.objects.create(
            user=self.student,
            challenge=challenge,
            submitted_flag=challenge.flag,
            is_correct=True,
        )
        lab = Lab.objects.create(title='Completed lab', description='Description')
        LabSession.objects.create(lab=lab, user=self.student, solved=True)
        Vulnerability.objects.create(
            cve_id='CVE-2099-12345',
            title='Resolved vulnerability',
            description='Description',
            affected_product='Test product',
            status=Vulnerability.Status.RESOLVED,
        )
        Incident.objects.create(
            title='Resolved incident',
            description='Description',
            severity='LOW',
            status=Incident.Status.RESOLVED,
        )

        response = self.client.get(reverse('analytics-dashboard'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['total_students'], 2)
        self.assertEqual(response.data['total_labs_completed'], 1)
        self.assertEqual(response.data['total_ctfs_solved'], 1)
        self.assertEqual(response.data['total_vulns_resolved'], 1)
        self.assertEqual(response.data['top_students'], [
            {'rank': 1, 'username': 'student', 'score': 125},
            {'rank': 2, 'username': 'no-score', 'score': 0},
        ])
        self.assertEqual(response.data['competition'], {
            'red_team': 125,
            'blue_team': 1,
        })

    def test_students_cannot_access_dashboard(self):
        self.client.force_authenticate(self.student)

        response = self.client.get(reverse('analytics-dashboard'))

        self.assertEqual(response.status_code, 403)

    def test_dashboard_requires_authentication(self):
        self.client.force_authenticate(user=None)

        response = self.client.get(reverse('analytics-dashboard'))

        self.assertEqual(response.status_code, 401)
