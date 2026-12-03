# 1. Containers & images

## What problem containers solve

| Without containers | With containers |
|---|---|
| "Install Python 3.13, PostgreSQL client libs, set these 9 env vars…" | `docker run ghcr.io/me/app:1.4.2` |
| dev, CI and prod differ subtly | the same image runs everywhere |
| one VM per app to avoid conflicts | dozens of isolated apps per host |
| rollback = reinstall old version | run the previous image tag |

## What a container really is

A container is **a normal Linux process** with restricted views and limits, not a mini VM:

| Kernel feature | Isolates / limits |
|---|---|
| **Namespaces** | what the process can see: PID (own process tree), NET (own network stack), MNT (own filesystem view), UTS (hostname), IPC, USER (uid mapping), CGROUP |
| **cgroups v2** | how much it can use: CPU, memory, I/O, number of processes |
| **Union filesystem (overlayfs)** | layered read-only image + thin writable layer |
| **seccomp, capabilities, AppArmor/SELinux** | which system calls and privileges are allowed |

```mermaid
flowchart TB
  subgraph VM["Virtual machines"]
    direction TB
    h1[Hardware] --> hv[Hypervisor] --> g1[Guest OS + libs + App A]
    hv --> g2[Guest OS + libs + App B]
  end
  subgraph CT["Containers"]
    direction TB
    h2[Hardware] --> os[Host Linux kernel] --> rt[Container runtime: containerd / runc]
    rt --> c1[libs + App A]
    rt --> c2[libs + App B]
  end
```

| | VM | Container |
|---|---|---|
| Boot time | tens of seconds | milliseconds to ~1 s |
| Size | GBs | MBs to hundreds of MBs |
| Isolation | strong (separate kernel) | process-level (shared kernel) |
| Density | ~10s per host | ~100s per host |

On macOS and Windows, Docker Desktop, OrbStack or Colima run a small Linux VM to provide that kernel.

**The ecosystem:** Docker (CLI + BuildKit + Compose), **containerd** and **runc** (the runtime Kubernetes uses), Podman (daemonless, rootless), the **OCI** standards for images and runtimes, so images built by any tool run on any runtime.

## Images and layers

An image is a stack of read-only layers plus metadata (entrypoint, env, exposed ports). Each Dockerfile instruction that changes files creates a layer, identified by a content hash.

```text
$ docker history notes-smoke-api --format '{{.Size}}\t{{.CreatedBy}}'
0B      CMD ["uvicorn" "app.main:app" "--host" "0.0.…
0B      HEALTHCHECK {Test:[CMD python -c import urll…
0B      USER app
52.4MB  COPY --chown=app:app /app /app          ← our venv + code (multi-stage copy)
41kB    RUN groupadd --system app && useradd …
43.8MB  RUN … (python:3.13-slim installs Python)
…       (Debian trixie slim base layers)
```

- Layers are **shared**: ten images based on `python:3.13-slim` store the base once.
- Layers are **cached** during builds: unchanged instructions are reused (chapter 2 exploits this).
- A running container adds a thin **writable layer**; it disappears with the container. Persistent data goes in **volumes**.

### Tags and digests

```text
ghcr.io/junaaid96/notes-api:1.4.2                 ← tag (mutable pointer)
ghcr.io/junaaid96/notes-api@sha256:9f86d08…       ← digest (immutable content hash)
```

Tags can be moved (`latest` especially), so production deployments should reference an immutable tag (git SHA, semver) or the digest. Multi-architecture images (amd64 + arm64) share one tag via a manifest list.

### Registries

Docker Hub, GitHub Container Registry (ghcr.io), Amazon ECR, Google Artifact Registry, Azure ACR, self-hosted Harbor. Pull rate limits apply to anonymous Docker Hub pulls: authenticate in CI or mirror base images.

## The essential CLI

```bash
# images
docker build -t notes-api:dev .                 # build from ./Dockerfile
docker images                                   # list
docker pull valkey/valkey:8-alpine
docker tag notes-api:dev ghcr.io/me/notes-api:1.0.0 && docker push ghcr.io/me/notes-api:1.0.0
docker image prune                              # remove dangling images

# containers
docker run -d --name api -p 8080:8000 -e LOG_LEVEL=DEBUG notes-api:dev
docker ps                                        # running containers (-a for all)
docker logs -f api                               # follow stdout/stderr
docker exec -it api sh                           # shell inside (if the image has one)
docker stats                                     # live CPU/memory per container
docker inspect api | jq '.[0].State.Health'      # health status
docker stop api && docker rm api                 # SIGTERM, then SIGKILL after 10 s

# resources
docker run --memory 256m --cpus 0.5 --pids-limit 100 --read-only --tmpfs /tmp notes-api:dev
docker system df                                 # disk usage by images, containers, volumes, cache
```

### Port mapping, volumes, networks

```bash
docker run -p 127.0.0.1:8080:8000 …     # host 8080 → container 8000, only on localhost
docker volume create pgdata
docker run -v pgdata:/var/lib/postgresql postgres:18          # named volume (managed by Docker)
docker run -v "$PWD/app:/app/app" …                            # bind mount (live code in dev)
docker network create shop
docker run --network shop --name cache valkey/valkey:8-alpine
docker run --network shop -e REDIS_URL=redis://cache:6379 notes-api:dev   # DNS by container name
```

## Exercises

1. Run PostgreSQL 18 in a container with a named volume, a password from an env var, and port 5432 bound only to localhost. Connect with `psql`.
2. Why does the data disappear when you `docker rm` a container that wrote to `/data` without a volume?
3. Your app runs fine with `docker run` but `docker stop` takes exactly 10 seconds every time. Why?

::: details Solutions
1. `docker run -d --name pg -e POSTGRES_PASSWORD="$PGPASS" -v pgdata:/var/lib/postgresql -p 127.0.0.1:5432:5432 postgres:18` then `psql -h localhost -U postgres`. (PostgreSQL 18 images store data under `/var/lib/postgresql/18/docker`, so mount the parent `/var/lib/postgresql`.)
2. Writes go to the container's writable layer, which is deleted with the container. Use a named volume or bind mount.
3. The main process isn't receiving or handling SIGTERM (often because a shell-form `CMD` makes `/bin/sh` PID 1, which doesn't forward signals), so Docker waits 10 s and sends SIGKILL. Use exec-form `CMD ["uvicorn", …]`, or `--init`/tini, and handle SIGTERM gracefully.
:::

## Interview questions

::: details Container vs virtual machine?
A container is an isolated process sharing the host kernel (namespaces + cgroups), lightweight and fast to start; a VM virtualizes hardware and runs its own kernel, offering stronger isolation at higher cost.
:::

::: details What is an image layer?
A read-only filesystem diff produced by a build instruction, content-addressed, shared between images and cached between builds.
:::

::: details Why shouldn't you deploy with the latest tag?
It's mutable and ambiguous: you can't tell what's running, rollbacks are unreliable, and nodes may pull different versions. Use immutable tags or digests.
:::
