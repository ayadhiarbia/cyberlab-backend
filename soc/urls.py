from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    AlertViewSet,
    IncidentViewSet,
    LogIngestView,
    SecurityEventViewSet,
    SOCDashboardView,
)

router = DefaultRouter()
router.register(r'events', SecurityEventViewSet, basename='events')
router.register(r'alerts', AlertViewSet, basename='alerts')
router.register(r'incidents', IncidentViewSet, basename='incidents')

urlpatterns = [
    path('dashboard/', SOCDashboardView.as_view(), name='soc-dashboard'),
    path('ingest/', LogIngestView.as_view(), name='soc-log-ingest'),
    path('', include(router.urls)),
]
