from django.urls import path

from .views import (
    CourseDetailView,
    CourseListView,
    GenerateCourseView,
    MyCertificatesView,
    SubmitQuizView,
)

urlpatterns = [
    path('generate/', GenerateCourseView.as_view(), name='minds-generate-course'),
    path('courses/', CourseListView.as_view(), name='minds-course-list'),
    path('courses/<int:pk>/', CourseDetailView.as_view(), name='minds-course-detail'),
    path('my-certificates/', MyCertificatesView.as_view(), name='minds-my-certificates'),
    path(
        'courses/<int:pk>/submit-quiz/',
        SubmitQuizView.as_view(),
        name='minds-submit-quiz',
    ),
]
