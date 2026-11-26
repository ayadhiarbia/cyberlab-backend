from types import SimpleNamespace
from unittest.mock import Mock, patch

from docker.errors import DockerException, NotFound
from django.test import SimpleTestCase

from .docker_manager import LabRunner, LabRunnerError


class LabRunnerTests(SimpleTestCase):
    def setUp(self):
        self.lab = SimpleNamespace(pk=17, docker_image="example/lab:latest")
        self.sleep_patcher = patch("labs.docker_manager.time.sleep")
        self.sleep_patcher.start()

    def tearDown(self):
        self.sleep_patcher.stop()

    def test_ctf_containers_use_a_separate_user_scoped_namespace(self):
        self.assertEqual(
            LabRunner._container_name(self.lab, user_id=23, resource_type='ctf'),
            'krypton-ctf-17-user-23',
        )

    def test_start_pulls_image_and_publishes_http_on_loopback(self):
        client = Mock()
        container = Mock(status="running")
        container.attrs = {
            "NetworkSettings": {
                "Ports": {
                    "80/tcp": [{"HostPort": "49152"}],
                    "3000/tcp": [{"HostPort": "49153"}],
                }
            }
        }
        client.containers.get.side_effect = NotFound("missing")
        client.containers.run.return_value = container

        url = LabRunner(client=client).start_lab(self.lab, user_id=23)

        self.assertEqual(url, "http://localhost:49153")
        client.images.pull.assert_called_once_with(self.lab.docker_image)
        run_options = client.containers.run.call_args.kwargs
        self.assertEqual(run_options["ports"], {
            "3000/tcp": ("127.0.0.1", None),
            "80/tcp": ("127.0.0.1", None),
        })
        self.assertEqual(run_options["mem_limit"], "512m")
        self.assertEqual(run_options["name"], "krypton-lab-17-user-23")
        self.assertEqual(run_options["labels"]["krypton.user_id"], "23")

    def test_start_uses_port_80_when_image_does_not_expose_3000(self):
        client = Mock()
        container = Mock(status="running")
        container.attrs = {
            "NetworkSettings": {
                "Ports": {
                    "80/tcp": [{"HostPort": "49152"}],
                    "3000/tcp": None,
                }
            }
        }
        client.containers.get.side_effect = NotFound("missing")
        client.containers.run.return_value = container

        url = LabRunner(client=client).start_lab(self.lab, user_id=23)

        self.assertEqual(url, "http://localhost:49152")

    def test_start_reuses_a_running_container(self):
        client = Mock()
        container = Mock(status="running")
        container.attrs = {
            "NetworkSettings": {"Ports": {"80/tcp": [{"HostPort": "49153"}]}}
        }
        client.containers.get.return_value = container

        url = LabRunner(client=client).start_lab(self.lab, user_id=23)

        self.assertEqual(url, "http://localhost:49153")
        client.images.pull.assert_not_called()
        client.containers.run.assert_not_called()

    def test_start_removes_a_container_without_an_http_port(self):
        client = Mock()
        container = Mock()
        container.attrs = {"NetworkSettings": {"Ports": {}}}
        client.containers.get.side_effect = NotFound("missing")
        client.containers.run.return_value = container

        with self.assertRaises(LabRunnerError):
            LabRunner(client=client).start_lab(self.lab, user_id=23)

        container.remove.assert_called_once_with(force=True)

    def test_stop_removes_only_the_current_users_container(self):
        client = Mock()
        container = Mock(status="running")
        client.containers.get.return_value = container

        LabRunner(client=client).stop_lab(self.lab, user_id=23)

        client.containers.get.assert_called_once_with("krypton-lab-17-user-23")
        container.stop.assert_called_once_with(timeout=10)
        container.remove.assert_called_once_with()

    @patch("labs.docker_manager.docker.from_env", side_effect=DockerException("offline"))
    def test_docker_connection_errors_are_reported(self, _from_env):
        with self.assertRaises(LabRunnerError):
            LabRunner()
