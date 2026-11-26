from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from ai.llm_client import OllamaError, OllamaTimeoutError

from .models import Course, Enrollment, Lesson, QuizQuestion
from .services import CourseGenerationError, CourseGenerator


def valid_course_data():
    return {
        'title': 'Secure Coding',
        'description': 'A practical secure coding course.',
        'lessons': [
            {'title': f'Lesson {index}', 'content': f'Content for lesson {index}.'}
            for index in range(1, 4)
        ],
        'quiz': [
            {
                'question': f'Question {index}?',
                'a': 'Option A',
                'b': 'Option B',
                'c': 'Option C',
                'd': 'Option D',
                'correct': letter,
            }
            for index, letter in enumerate(('A', 'B', 'C', 'D', 'A'), start=1)
        ],
    }


class CourseGeneratorTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username='trainer',
            password='test-password',
        )

    def test_generates_published_course_with_ordered_lessons_and_quiz(self):
        class FakeClient:
            def generate_json(self, **kwargs):
                return valid_course_data()

        course = CourseGenerator(client=FakeClient()).generate_course(
            'Secure coding',
            created_by=self.user,
        )

        self.assertTrue(course.is_published)
        self.assertEqual(course.created_by, self.user)
        self.assertEqual(
            list(course.lessons.order_by('order').values_list('order', flat=True)),
            [1, 2, 3],
        )
        self.assertEqual(course.lessons.count(), 3)
        self.assertEqual(course.questions.count(), 5)
        self.assertEqual(
            list(course.questions.order_by('id').values_list('correct_option', flat=True)),
            ['A', 'B', 'C', 'D', 'A'],
        )

    def test_invalid_generated_structure_does_not_create_partial_course(self):
        data = valid_course_data()
        data['quiz'][0]['correct'] = 'Z'

        class FakeClient:
            def generate_json(self, **kwargs):
                return data

        with self.assertRaises(OllamaError):
            CourseGenerator(client=FakeClient()).generate_course(
                'Secure coding',
                created_by=self.user,
            )

        self.assertEqual(Course.objects.count(), 0)
        self.assertEqual(Lesson.objects.count(), 0)
        self.assertEqual(QuizQuestion.objects.count(), 0)

    def test_correct_answers_are_normalized(self):
        data = valid_course_data()
        for question, answer in zip(data['quiz'], (
            ' a ', 'b', 'Option C', 'The correct answer is option d.', 'Answer: A',
        )):
            question['correct'] = answer

        validated = CourseGenerator._validate_course_data(data)

        self.assertEqual(
            [question['correct'] for question in validated['quiz']],
            ['A', 'B', 'C', 'D', 'A'],
        )

    def test_course_generator_uses_at_least_180_second_timeout(self):
        self.assertGreaterEqual(CourseGenerator().client.timeout, 180)

    def test_unrecognizable_correct_answer_is_a_course_generation_error(self):
        data = valid_course_data()
        data['quiz'][0]['correct'] = 'It depends on the context.'

        with self.assertRaises(CourseGenerationError):
            CourseGenerator._validate_course_data(data)


class StudentCourseApiTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.user = user_model.objects.create_user(username='student', password='test-password')
        self.course = Course.objects.create(
            title='Published course',
            description='Course description',
            is_published=True,
        )
        self.unpublished_course = Course.objects.create(
            title='Draft course',
            description='Not public',
        )
        self.questions = [
            QuizQuestion.objects.create(
                course=self.course,
                question_text=f'Question {index}?',
                option_a='Option A',
                option_b='Option B',
                option_c='Option C',
                option_d='Option D',
                correct_option=letter,
            )
            for index, letter in enumerate(('A', 'B', 'C', 'D', 'A'), start=1)
        ]
        Lesson.objects.create(course=self.course, title='Second lesson', content='Content', order=2)
        Lesson.objects.create(course=self.course, title='First lesson', content='Content', order=1)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_only_published_courses_are_listed(self):
        response = self.client.get(reverse('minds-course-list'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.data], [self.course.pk])

    def test_course_detail_does_not_expose_correct_answers(self):
        response = self.client.get(reverse('minds-course-detail', args=[self.course.pk]))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [lesson['order'] for lesson in response.data['lessons']],
            [1, 2],
        )
        self.assertEqual(len(response.data['questions']), 5)
        self.assertTrue(all('correct_option' not in question for question in response.data['questions']))

    def test_passing_quiz_creates_certificate_and_enrollment(self):
        answers = {
            str(question.pk): question.correct_option
            for question in self.questions[:4]
        }
        response = self.client.post(
            reverse('minds-submit-quiz', args=[self.course.pk]),
            {'answers': answers},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['score'], 80)
        self.assertTrue(response.data['passed'])
        self.assertIsNotNone(response.data['certificate_id'])
        enrollment = Enrollment.objects.get(user=self.user, course=self.course)
        self.assertTrue(enrollment.is_completed)
        self.assertEqual(str(enrollment.certificate_id), response.data['certificate_id'])
        self.assertIsNotNone(enrollment.completed_at)

    def test_unknown_question_is_rejected(self):
        response = self.client.post(
            reverse('minds-submit-quiz', args=[self.course.pk]),
            {'answers': {'999999': 'A'}},
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(Enrollment.objects.exists())


class MyCertificatesApiTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.user = user_model.objects.create_user(username='certified', password='test-password')
        self.other_user = user_model.objects.create_user(username='other', password='test-password')
        self.course = Course.objects.create(
            title='Certified course',
            description='Completed course',
            is_published=True,
        )
        self.completed = Enrollment.objects.create(
            user=self.user,
            course=self.course,
            score=100,
            is_completed=True,
            certificate_id='e0e6ca0c-ec44-40dd-aabb-6edbba2b03a2',
        )
        self.incomplete_course = Course.objects.create(
            title='Incomplete course',
            description='Not completed',
            is_published=True,
        )
        Enrollment.objects.create(
            user=self.user,
            course=self.incomplete_course,
            score=40,
        )
        Enrollment.objects.create(
            user=self.other_user,
            course=self.course,
            score=80,
            is_completed=True,
            certificate_id='8813b7ca-7fb7-43cb-b90e-8ee04e2dd1e4',
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_returns_only_current_users_completed_certificates(self):
        response = self.client.get(reverse('minds-my-certificates'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['course_title'], self.course.title)
        self.assertEqual(response.data[0]['score'], 100)
        self.assertEqual(
            response.data[0]['certificate_id'],
            str(self.completed.certificate_id),
        )
        self.assertEqual(response.data[0]['completed_at'], self.completed.created_at.isoformat())

    def test_requires_authentication(self):
        self.client.force_authenticate(user=None)

        response = self.client.get(reverse('minds-my-certificates'))

        self.assertEqual(response.status_code, 401)


class DeleteCourseApiTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.trainer = user_model.objects.create_user(
            username='trainer',
            password='test-password',
            role='TRAINER',
        )
        self.admin = user_model.objects.create_user(
            username='admin',
            password='test-password',
            role='ADMIN',
        )
        self.student = user_model.objects.create_user(
            username='student',
            password='test-password',
            role='STUDENT',
        )
        self.course = Course.objects.create(
            title='Course to delete',
            description='Course description',
            is_published=True,
        )
        self.lesson = Lesson.objects.create(
            course=self.course,
            title='Lesson',
            content='Lesson content',
        )
        self.question = QuizQuestion.objects.create(
            course=self.course,
            question_text='Question?',
            option_a='A',
            option_b='B',
            option_c='C',
            option_d='D',
            correct_option='A',
        )
        self.enrollment = Enrollment.objects.create(
            user=self.student,
            course=self.course,
        )
        self.client = APIClient()

    def test_trainer_can_delete_course_and_cascaded_records(self):
        self.client.force_authenticate(self.trainer)

        response = self.client.delete(
            reverse('minds-course-detail', args=[self.course.pk]),
        )

        self.assertEqual(response.status_code, 204)
        self.assertFalse(Course.objects.filter(pk=self.course.pk).exists())
        self.assertFalse(Lesson.objects.filter(pk=self.lesson.pk).exists())
        self.assertFalse(QuizQuestion.objects.filter(pk=self.question.pk).exists())
        self.assertFalse(Enrollment.objects.filter(pk=self.enrollment.pk).exists())

    def test_admin_can_delete_unpublished_course(self):
        self.course.is_published = False
        self.course.save(update_fields=['is_published'])
        self.client.force_authenticate(self.admin)

        response = self.client.delete(
            reverse('minds-course-detail', args=[self.course.pk]),
        )

        self.assertEqual(response.status_code, 204)
        self.assertFalse(Course.objects.filter(pk=self.course.pk).exists())

    def test_student_cannot_delete_course(self):
        self.client.force_authenticate(self.student)

        response = self.client.delete(
            reverse('minds-course-detail', args=[self.course.pk]),
        )

        self.assertEqual(response.status_code, 403)
        self.assertTrue(Course.objects.filter(pk=self.course.pk).exists())


class GenerateCourseApiTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username='trainer',
            password='test-password',
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_invalid_model_output_returns_bad_gateway(self):
        with patch(
            'minds.views.CourseGenerator.generate_course',
            side_effect=CourseGenerationError(
                "La réponse correcte de la question 1 doit être A, B, C ou D."
            ),
        ):
            response = self.client.post(
                reverse('minds-generate-course'),
                {'topic': 'Web application security'},
                format='json',
            )

        self.assertEqual(response.status_code, 502)
        self.assertIn('réponse correcte', response.data['detail'])

    def test_ollama_timeout_returns_gateway_timeout(self):
        with patch(
            'minds.views.CourseGenerator.generate_course',
            side_effect=OllamaTimeoutError("L'IA a mis trop de temps à répondre."),
        ):
            response = self.client.post(
                reverse('minds-generate-course'),
                {'topic': 'Web application security'},
                format='json',
            )

        self.assertEqual(response.status_code, 504)
        self.assertEqual(response.data['detail'], "L'IA a mis trop de temps à répondre.")
