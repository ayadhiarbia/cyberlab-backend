from django.urls import path

from .views import (
    CompetitionAssignmentsView,
    CompetitionScoreboardView,
    CompetitionSessionListCreateView,
)

urlpatterns = [
    path('sessions/', CompetitionSessionListCreateView.as_view(), name='competition-sessions'),
    path(
        '<int:session_id>/assignments/',
        CompetitionAssignmentsView.as_view(),
        name='competition-assignments',
    ),
    path(
        '<int:session_id>/scoreboard/',
        CompetitionScoreboardView.as_view(),
        name='competition-scoreboard',
    ),
]
