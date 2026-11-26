from django.db.models import Q, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from ctf.models import CTFSubmission
from labs.models import LabSession
from soc.models import Incident
from vulnerabilities.models import Vulnerability
from labs.permissions import IsTrainerOrAdmin


class AnalyticsDashboardView(APIView):
    permission_classes = [IsAuthenticated, IsTrainerOrAdmin]

    def get(self, request):
        student_scores = User.objects.filter(
            role=User.Role.STUDENT,
        ).annotate(
            total_score=Coalesce(
                Sum(
                    'ctf_submissions__challenge__points',
                    filter=Q(ctf_submissions__is_correct=True),
                ),
                Value(0),
            ),
        ).order_by('-total_score', 'username')[:5]

        top_students = [
            {
                'rank': index,
                'username': student.username,
                'score': student.total_score,
            }
            for index, student in enumerate(student_scores, start=1)
        ]
        total_ctf_points = CTFSubmission.objects.filter(
            user__role=User.Role.STUDENT,
            is_correct=True,
        ).aggregate(score=Sum('challenge__points'))['score'] or 0

        return Response({
            'total_students': User.objects.filter(role=User.Role.STUDENT).count(),
            'total_labs_completed': LabSession.objects.filter(
                user__role=User.Role.STUDENT,
                solved=True,
            ).count(),
            'total_ctfs_solved': CTFSubmission.objects.filter(
                user__role=User.Role.STUDENT,
                is_correct=True,
            ).count(),
            'total_vulns_resolved': Vulnerability.objects.filter(
                status=Vulnerability.Status.RESOLVED,
            ).count(),
            'top_students': top_students,
            'competition': {
                'red_team': total_ctf_points,
                'blue_team': Incident.objects.filter(
                    status=Incident.Status.RESOLVED,
                ).count(),
            },
        })
