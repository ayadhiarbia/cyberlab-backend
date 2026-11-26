from django.urls import reverse
from rest_framework.test import APITestCase
from unittest.mock import patch

from accounts.models import User
from .models import CTFSubmission, Challenge


class ChallengeFlagSubmissionTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='ctf-student',
            password='test-password',
            role=User.Role.STUDENT,
        )
        self.challenge = Challenge.objects.create(
            title='Retryable challenge',
            description='Test challenge',
            flag='KRYPTON{correct}',
            points=150,
            docker_image='example/ctf:latest',
        )
        self.client.force_authenticate(user=self.user)
        self.submit_url = reverse(
            'challenges-submit-flag',
            kwargs={'pk': self.challenge.pk},
        )

    def test_student_can_retry_after_incorrect_flag(self):
        first_attempt = self.client.post(
            self.submit_url,
            {'flag': 'KRYPTON{wrong-one}'},
            format='json',
        )
        second_attempt = self.client.post(
            self.submit_url,
            {'flag': 'KRYPTON{wrong-two}'},
            format='json',
        )
        correct_attempt = self.client.post(
            self.submit_url,
            {'flag': 'KRYPTON{correct}'},
            format='json',
        )

        self.assertEqual(first_attempt.status_code, 400)
        self.assertFalse(first_attempt.data['is_correct'])
        self.assertEqual(second_attempt.status_code, 400)
        self.assertFalse(second_attempt.data['is_correct'])
        self.assertEqual(correct_attempt.status_code, 200)
        self.assertTrue(correct_attempt.data['is_correct'])
        self.assertEqual(correct_attempt.data['points_awarded'], 150)
        self.assertEqual(correct_attempt.data['total_score'], 150)
        self.assertEqual(
            CTFSubmission.objects.filter(user=self.user, challenge=self.challenge).count(),
            3,
        )

    def test_student_cannot_score_twice_for_same_challenge(self):
        self.client.post(
            self.submit_url,
            {'flag': 'KRYPTON{correct}'},
            format='json',
        )

        response = self.client.post(
            self.submit_url,
            {'flag': 'KRYPTON{correct}'},
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            CTFSubmission.objects.filter(
                user=self.user,
                challenge=self.challenge,
                is_correct=True,
            ).count(),
            1,
        )

    def test_starting_challenge_without_image_returns_bad_request(self):
        self.challenge.docker_image = None
        self.challenge.save(update_fields=['docker_image'])

        response = self.client.post(
            reverse('challenges-start-container', kwargs={'pk': self.challenge.pk}),
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(CTFSubmission.objects.exists())

    @patch('ctf.views.LabRunner')
    def test_student_can_start_and_stop_challenge_container(self, runner_class):
        runner_class.return_value.start_lab.return_value = 'http://localhost:49152'

        response = self.client.post(
            reverse('challenges-start-container', kwargs={'pk': self.challenge.pk}),
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {
            'url': 'http://localhost:49152',
            'status': 'started',
        })
        submission = CTFSubmission.objects.get(
            user=self.user,
            challenge=self.challenge,
            submitted_flag='',
        )
        self.assertEqual(submission.docker_url, 'http://localhost:49152')
        self.assertTrue(submission.container_running)
        runner_class.return_value.start_lab.assert_called_once_with(
            self.challenge,
            user_id=self.user.pk,
            resource_type='ctf',
        )

        stop_response = self.client.post(
            reverse('challenges-stop-container', kwargs={'pk': self.challenge.pk}),
            format='json',
        )

        self.assertEqual(stop_response.status_code, 200)
        submission.refresh_from_db()
        self.assertFalse(submission.container_running)
        runner_class.return_value.stop_lab.assert_called_once_with(
            self.challenge,
            user_id=self.user.pk,
            resource_type='ctf',
        )
