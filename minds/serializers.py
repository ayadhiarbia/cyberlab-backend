from rest_framework import serializers

from .models import Course, Lesson, QuizQuestion


class CourseListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Course
        fields = ('id', 'title', 'description', 'created_at')


class LessonSerializer(serializers.ModelSerializer):
    class Meta:
        model = Lesson
        fields = ('id', 'title', 'content', 'order')


class QuizQuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = QuizQuestion
        fields = (
            'id', 'question_text', 'option_a', 'option_b', 'option_c', 'option_d',
        )


class CourseDetailSerializer(serializers.ModelSerializer):
    lessons = serializers.SerializerMethodField()
    questions = QuizQuestionSerializer(many=True, read_only=True)

    class Meta:
        model = Course
        fields = ('id', 'title', 'description', 'lessons', 'questions')

    def get_lessons(self, course):
        lessons = course.lessons.all().order_by('order')
        return LessonSerializer(lessons, many=True).data
