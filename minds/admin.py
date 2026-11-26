from django.contrib import admin

from .models import Course, Enrollment, Lesson, QuizQuestion


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ('title', 'created_by', 'is_published', 'created_at')
    list_filter = ('is_published', 'created_at')
    search_fields = ('title', 'description', 'created_by__username')
    readonly_fields = ('created_at',)


@admin.register(Lesson)
class LessonAdmin(admin.ModelAdmin):
    list_display = ('title', 'course', 'order')
    list_filter = ('course',)
    search_fields = ('title', 'content', 'course__title')


@admin.register(QuizQuestion)
class QuizQuestionAdmin(admin.ModelAdmin):
    list_display = ('course', 'question_text', 'correct_option')
    list_filter = ('course', 'correct_option')
    search_fields = ('question_text', 'course__title')


@admin.register(Enrollment)
class EnrollmentAdmin(admin.ModelAdmin):
    list_display = ('user', 'course', 'score', 'is_completed', 'certificate_id', 'created_at')
    list_filter = ('is_completed', 'created_at')
    search_fields = ('user__username', 'course__title', 'certificate_id')
    readonly_fields = ('created_at',)
