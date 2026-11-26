import docker
import time
import requests
from docker.errors import DockerException, NotFound


class LabRunnerError(Exception):
    """Raised when a lab container cannot be started or stopped."""


class LabRunner:
    def __init__(self, client=None):
        try:
            self.client = client or docker.from_env()
        except DockerException as exc:
            raise LabRunnerError(f"Impossible de se connecter à Docker : {exc}") from exc

    @staticmethod
    def _container_name(lab, user_id=None, resource_type="lab"):
        suffix = f"-user-{user_id}" if user_id is not None else ""
        return f"krypton-{resource_type}-{lab.pk}{suffix}"

    def start_lab(self, lab, user_id=None, resource_type="lab"):
        if not lab.docker_image:
            raise LabRunnerError("Aucune image Docker n'est configurée pour ce laboratoire.")
        if resource_type not in {"lab", "ctf"}:
            raise LabRunnerError("Type de ressource Docker invalide.")

        name = self._container_name(lab, user_id, resource_type)
        try:
            try:
                container = self.client.containers.get(name)
            except NotFound:
                container = None

            if container is None:
                self.client.images.pull(lab.docker_image)
                labels = {f"krypton.{resource_type}_id": str(lab.pk)}
                if user_id is not None:
                    labels["krypton.user_id"] = str(user_id)
                
                # We expose all ports dynamically and let Docker assign host ports
                container = self.client.containers.run(
                    lab.docker_image,
                    name=name,
                    detach=True,
                    mem_limit="512m",
                    nano_cpus=500_000_000,
                    pids_limit=128,
                    ports={
                        "3000/tcp": ("127.0.0.1", None),
                        "80/tcp": ("127.0.0.1", None),
                    },
                    labels=labels,
                    cap_drop=["ALL"],
                    security_opt=["no-new-privileges:true"],
                    restart_policy={"Name": "no"},
                )
            else:
                container.reload()
                if container.status != "running":
                    container.start()

            # Wait for the container to boot up (especially for Juice Shop)
            print(f"Waiting for {name} to be ready...")
            time.sleep(8) 
            
            container.reload()
            network_settings = container.attrs.get("NetworkSettings") or {}
            ports = (network_settings.get("Ports") or {})
            
            host_port = None
            # Juice Shop serves on 3000; prefer it when an image exposes both.
            for port_key in ["3000/tcp", "80/tcp"]:
                if ports.get(port_key):
                    host_port = ports[port_key][0]["HostPort"]
                    break
            
            if not host_port:
                try:
                    container.remove(force=True)
                except DockerException as exc:
                    raise LabRunnerError(
                        f"Le conteneur n'a pas publié de port HTTP et n'a pas pu être supprimé : {exc}"
                    ) from exc
                raise LabRunnerError("Le conteneur n'a publié aucun port pour le service HTTP.")
                
            return f"http://localhost:{host_port}"
            
        except LabRunnerError:
            raise
        except DockerException as exc:
            raise LabRunnerError(f"Impossible de démarrer le laboratoire : {exc}") from exc
        except (KeyError, IndexError, TypeError) as exc:
            raise LabRunnerError("Docker n'a pas retourné de port HTTP valide.") from exc

    def stop_lab(self, lab, user_id=None, resource_type="lab"):
        if resource_type not in {"lab", "ctf"}:
            raise LabRunnerError("Type de ressource Docker invalide.")
        name = self._container_name(lab, user_id, resource_type)
        try:
            container = self.client.containers.get(name)
        except NotFound:
            return
        except DockerException as exc:
            raise LabRunnerError(f"Impossible de trouver le conteneur du laboratoire : {exc}") from exc

        try:
            container.reload()
            if container.status == "running":
                container.stop(timeout=10)
            container.remove()
        except NotFound:
            return
        except DockerException as exc:
            raise LabRunnerError(f"Impossible d'arrêter le laboratoire : {exc}") from exc