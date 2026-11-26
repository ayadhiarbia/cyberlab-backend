import pytest
from django.urls import reverse
from rest_framework.test import APIClient
from accounts.models import User

@pytest.mark.django_db
def test_register_user():
    client = APIClient()
    response = client.post('/api/accounts/register/', {
        "username": "teststudent",
        "email": "test@test.com",
        "password": "Test12345!",
        "password_confirm": "Test12345!"
    })
    assert response.status_code == 201
    assert User.objects.filter(username="teststudent").exists()

@pytest.mark.django_db
def test_login_user():
    User.objects.create_user(username="testuser", password="Test12345!")
    client = APIClient()
    response = client.post('/api/accounts/login/', {
        "username": "testuser",
        "password": "Test12345!"
    })
    assert response.status_code == 200
    assert 'access' in response.data

@pytest.mark.django_db
def test_unauthenticated_access_blocked():
    client = APIClient()
    response = client.get('/api/soc/alerts/')
    assert response.status_code == 401

@pytest.mark.django_db
def test_admin_can_list_users():
    admin = User.objects.create_superuser(username="admin", password="admin123", role="ADMIN")
    client = APIClient()
    client.force_authenticate(user=admin)
    response = client.get('/api/accounts/users/')
    assert response.status_code == 200

@pytest.mark.django_db
def test_student_cannot_list_users():
    student = User.objects.create_user(username="student", password="student123", role="STUDENT")
    client = APIClient()
    client.force_authenticate(user=student)
    response = client.get('/api/accounts/users/')
    assert response.status_code == 403