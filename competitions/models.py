from django.conf import settings
from django.db import models


class CompetitionSession(models.Model):
    title = models.CharField(max_length=255)
    start_time = models.DateTimeField()
    end_time = models.DateTimeField()
    is_active = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='competition_sessions_created',
    )

    def __str__(self):
        return self.title


class TeamAssignment(models.Model):
    class Team(models.TextChoices):
        RED = 'RED', 'Red Team'
        BLUE = 'BLUE', 'Blue Team'

    session = models.ForeignKey(
        CompetitionSession,
        on_delete=models.CASCADE,
        related_name='team_assignments',
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='team_assignments',
    )
    team = models.CharField(max_length=4, choices=Team.choices)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=('session', 'user'),
                name='unique_competition_team_per_user',
            ),
        ]

    def __str__(self):
        return f'{self.session} — {self.user} ({self.team})'


class CompetitionScore(models.Model):
    session = models.ForeignKey(
        CompetitionSession,
        on_delete=models.CASCADE,
        related_name='scores',
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='competition_scores',
    )
    points = models.IntegerField(default=0)
    last_updated = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=('session', 'user'),
                name='unique_competition_score_per_user',
            ),
        ]

    def __str__(self):
        return f'{self.session} — {self.user}: {self.points}'
