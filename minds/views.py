from rest_framework import status
import uuid

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from ai.llm_client import OllamaError, OllamaTimeoutError

from .models import Course, Enrollment
from .serializers import CourseDetailSerializer, CourseListSerializer
from .services import CourseGenerationError, CourseGenerator


class CourseListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CourseListSerializer
    queryset = Course.objects.filter(is_published=True).order_by('title', 'id')


class CourseDetailView(generics.RetrieveDestroyAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CourseDetailSerializer

    def get_queryset(self):
        queryset = Course.objects.prefetch_related('lessons', 'questions')
        if self.request.method == 'DELETE' and self.request.user.role in {'ADMIN', 'TRAINER'}:
            return queryset
        return queryset.filter(is_published=True)

    def destroy(self, request, *args, **kwargs):
        if request.user.role not in {'ADMIN', 'TRAINER'}:
            raise PermissionDenied("Seuls les administrateurs et formateurs peuvent supprimer un cours.")
        return super().destroy(request, *args, **kwargs)


class MyCertificatesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        enrollments = Enrollment.objects.filter(
            user=request.user,
            is_completed=True,
        ).select_related('course').order_by('-completed_at', '-created_at')
        certificates = [
            {
                "course_title": enrollment.course.title,
                "score": enrollment.score,
                "certificate_id": str(enrollment.certificate_id),
                "completed_at": (
                    enrollment.completed_at or enrollment.created_at
                ).isoformat(),
            }
            for enrollment in enrollments
        ]
        return Response(certificates, status=status.HTTP_200_OK)


class SubmitQuizView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        course = get_object_or_404(Course, pk=pk, is_published=True)
        answers = request.data.get('answers')
        if not isinstance(answers, dict):
            raise ValidationError({"answers": "Ce champ doit être un objet question_id: réponse."})

        questions = list(course.questions.all())
        question_by_id = {str(question.pk): question for question in questions}
        invalid_ids = set(answers) - set(question_by_id)
        if invalid_ids:
            raise ValidationError({
                "answers": f"Question(s) inconnue(s) pour ce cours : {', '.join(sorted(invalid_ids))}."
            })

        invalid_answers = {
            question_id: answer
            for question_id, answer in answers.items()
            if not isinstance(answer, str) or answer not in {'A', 'B', 'C', 'D'}
        }
        if invalid_answers:
            raise ValidationError({
                "answers": "Chaque réponse doit être l'une des options A, B, C ou D."
            })

        correct_count = sum(
            answers.get(str(question.pk)) == question.correct_option
            for question in questions
        )
        score = min(correct_count, 5) * 20
        passed = score >= 80

        with transaction.atomic():
            enrollment, _ = Enrollment.objects.get_or_create(
                user=request.user,
                course=course,
            )
            enrollment.score = score
            update_fields = ['score']
            if passed:
                if not enrollment.is_completed or enrollment.completed_at is None:
                    enrollment.completed_at = timezone.now()
                enrollment.is_completed = True
                if enrollment.certificate_id is None:
                    enrollment.certificate_id = uuid.uuid4()
                update_fields.extend(['is_completed', 'certificate_id', 'completed_at'])
            enrollment.save(update_fields=update_fields)

        return Response({
            "score": score,
            "passed": passed,
            "certificate_id": (
                str(enrollment.certificate_id) if enrollment.certificate_id else None
            ),
        }, status=status.HTTP_200_OK)


class GenerateCourseView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        topic = request.data.get('topic')
        if not isinstance(topic, str) or not topic.strip():
            return Response(
                {"detail": "Le champ 'topic' est requis."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            course = CourseGenerator().generate_course(topic, created_by=request.user)
        except OllamaTimeoutError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_504_GATEWAY_TIMEOUT,
            )
        except CourseGenerationError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        except OllamaError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(
            {"id": course.pk, "title": course.title},
            status=status.HTTP_201_CREATED,
        )
