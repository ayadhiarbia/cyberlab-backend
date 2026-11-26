from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from .models import CompetitionScore, CompetitionSession, TeamAssignment


class CompetitionScoreboardTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.trainer = user_model.objects.create_user(
            username='trainer',
            password='test-password',
            role='TRAINER',
        )
        self.red_player = user_model.objects.create_user(
            username='red-player',
            password='test-password',
        )
        self.blue_player = user_model.objects.create_user(
            username='blue-player',
            password='test-password',
        )
        self.session = CompetitionSession.objects.create(
            title='Sprint 4',
            start_time=timezone.now(),
            end_time=timezone.now() + timedelta(hours=2),
            is_active=True,
            created_by=self.trainer,
        )
        TeamAssignment.objects.create(
            session=self.session,
            user=self.red_player,
            team=TeamAssignment.Team.RED,
        )
        TeamAssignment.objects.create(
            session=self.session,
            user=self.blue_player,
            team=TeamAssignment.Team.BLUE,
        )
        CompetitionScore.objects.create(
            session=self.session,
            user=self.red_player,
            points=120,
        )
        CompetitionScore.objects.create(
            session=self.session,
            user=self.blue_player,
            points=85,
        )
        self.client = APIClient()
        self.client.force_authenticate(self.trainer)

    def test_scoreboard_returns_session_totals_and_top_players(self):
        response = self.client.get(
            reverse('competition-scoreboard', args=[self.session.pk]),
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {
            'red_team_total': 120,
            'blue_team_total': 85,
            'top_red_players': [{'username': 'red-player', 'points': 120}],
            'top_blue_players': [{'username': 'blue-player', 'points': 85}],
        })

    def test_scores_from_other_sessions_are_excluded(self):
        other_session = CompetitionSession.objects.create(
            title='Other session',
            start_time=timezone.now(),
            end_time=timezone.now() + timedelta(hours=1),
            created_by=self.trainer,
        )
        CompetitionScore.objects.create(
            session=other_session,
            user=self.red_player,
            points=1000,
        )

        response = self.client.get(
            reverse('competition-scoreboard', args=[self.session.pk]),
        )

        self.assertEqual(response.data['red_team_total'], 120)

    def test_user_cannot_be_assigned_to_two_teams_in_same_session(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            TeamAssignment.objects.create(
                session=self.session,
                user=self.red_player,
                team=TeamAssignment.Team.BLUE,
            )

    def test_scoreboard_requires_authentication(self):
        self.client.force_authenticate(user=None)

        response = self.client.get(
            reverse('competition-scoreboard', args=[self.session.pk]),
        )

        self.assertEqual(response.status_code, 401)


class CompetitionManagementApiTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.trainer = user_model.objects.create_user(
            username='session-trainer',
            password='test-password',
            role='TRAINER',
        )
        self.student = user_model.objects.create_user(
            username='assignable-student',
            password='test-password',
            role='STUDENT',
        )
        self.client = APIClient()
        self.client.force_authenticate(self.trainer)
        self.session_payload = {
            'title': 'Sprint 4 War Room',
            'start_time': (timezone.now() + timedelta(hours=1)).isoformat(),
            'end_time': (timezone.now() + timedelta(hours=3)).isoformat(),
            'is_active': True,
        }

    def test_trainer_can_create_and_list_sessions(self):
        create_response = self.client.post(
            reverse('competition-sessions'),
            self.session_payload,
            format='json',
        )

        self.assertEqual(create_response.status_code, 201)
        self.assertEqual(create_response.data['title'], self.session_payload['title'])
        self.assertEqual(
            CompetitionSession.objects.get().created_by,
            self.trainer,
        )
        list_response = self.client.get(reverse('competition-sessions'))
        self.assertEqual(list_response.status_code, 200)
        self.assertEqual(len(list_response.data), 1)

    def test_session_rejects_end_time_before_start_time(self):
        payload = {
            **self.session_payload,
            'start_time': (timezone.now() + timedelta(hours=3)).isoformat(),
            'end_time': (timezone.now() + timedelta(hours=1)).isoformat(),
        }

        response = self.client.post(
            reverse('competition-sessions'),
            payload,
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(CompetitionSession.objects.exists())

    def test_trainer_can_assign_and_reassign_student(self):
        session = CompetitionSession.objects.create(
            title='Assignment test',
            start_time=timezone.now(),
            end_time=timezone.now() + timedelta(hours=2),
            created_by=self.trainer,
        )
        url = reverse('competition-assignments', args=[session.pk])

        first_response = self.client.post(
            url,
            {'user_id': self.student.pk, 'team': TeamAssignment.Team.RED},
            format='json',
        )
        second_response = self.client.post(
            url,
            {'user_id': self.student.pk, 'team': TeamAssignment.Team.BLUE},
            format='json',
        )

        self.assertEqual(first_response.status_code, 201)
        self.assertEqual(second_response.status_code, 200)
        self.assertEqual(
            TeamAssignment.objects.filter(session=session, user=self.student).count(),
            1,
        )
        assignment = TeamAssignment.objects.get(session=session, user=self.student)
        self.assertEqual(assignment.team, TeamAssignment.Team.BLUE)
        self.assertTrue(CompetitionScore.objects.filter(session=session, user=self.student).exists())
        list_response = self.client.get(url)
        self.assertEqual(list_response.data['students'], [
            {'id': self.student.pk, 'username': self.student.username},
        ])
        self.assertEqual(list_response.data['assignments'][0]['team'], TeamAssignment.Team.BLUE)

    def test_student_cannot_manage_competition(self):
        self.client.force_authenticate(self.student)

        response = self.client.get(reverse('competition-sessions'))

        self.assertEqual(response.status_code, 403)
