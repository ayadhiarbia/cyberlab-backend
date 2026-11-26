from django.db.models import Q, Sum, Value
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from labs.permissions import IsTrainerOrAdmin
from .models import CompetitionSession, CompetitionScore, TeamAssignment
from .serializers import CompetitionSessionSerializer, TeamAssignmentWriteSerializer


class CompetitionSessionListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsTrainerOrAdmin]

    def get(self, request):
        sessions = CompetitionSession.objects.order_by('-start_time', '-pk')
        return Response(CompetitionSessionSerializer(sessions, many=True).data)

    def post(self, request):
        serializer = CompetitionSessionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        session = serializer.save(created_by=request.user)
        return Response(
            CompetitionSessionSerializer(session).data,
            status=status.HTTP_201_CREATED,
        )


class CompetitionAssignmentsView(APIView):
    permission_classes = [IsAuthenticated, IsTrainerOrAdmin]

    def get(self, request, session_id):
        session = get_object_or_404(CompetitionSession, pk=session_id)
        assignments = TeamAssignment.objects.filter(
            session=session,
        ).select_related('user').order_by('user__username')
        users = User.objects.filter(role=User.Role.STUDENT).order_by('username')
        return Response({
            'students': [
                {'id': user.pk, 'username': user.username}
                for user in users
            ],
            'assignments': [
                {
                    'user_id': assignment.user_id,
                    'username': assignment.user.username,
                    'team': assignment.team,
                }
                for assignment in assignments
            ],
        })

    def post(self, request, session_id):
        session = get_object_or_404(CompetitionSession, pk=session_id)
        serializer = TeamAssignmentWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data['user']
        team = serializer.validated_data['team']

        assignment, created = TeamAssignment.objects.update_or_create(
            session=session,
            user=user,
            defaults={'team': team},
        )
        CompetitionScore.objects.get_or_create(session=session, user=user)
        return Response(
            {
                'user_id': assignment.user_id,
                'username': user.username,
                'team': assignment.team,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class CompetitionScoreboardView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, session_id):
        session = get_object_or_404(CompetitionSession, pk=session_id)
        assignments = TeamAssignment.objects.filter(
            session=session,
        ).select_related('user').annotate(
            total_points=Coalesce(
                Sum(
                    'user__competition_scores__points',
                    filter=Q(user__competition_scores__session=session),
                ),
                Value(0),
            ),
        )

        players_by_team = {'RED': [], 'BLUE': []}
        for assignment in assignments:
            players_by_team[assignment.team].append({
                'username': assignment.user.username,
                'points': assignment.total_points,
            })

        for players in players_by_team.values():
            players.sort(key=lambda player: (-player['points'], player['username'].lower()))

        red_team_total = sum(player['points'] for player in players_by_team['RED'])
        blue_team_total = sum(player['points'] for player in players_by_team['BLUE'])

        return Response({
            'red_team_total': red_team_total,
            'blue_team_total': blue_team_total,
            'top_red_players': players_by_team['RED'][:5],
            'top_blue_players': players_by_team['BLUE'][:5],
        })
