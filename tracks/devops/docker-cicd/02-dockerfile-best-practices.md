# 2. Dockerfile best practices

## From naive to production-ready

```dockerfile
# ❌ naive
FROM python:3.13
COPY . /app
WORKDIR /app
RUN pip install fastapi uvicorn redis
CMD uvicorn app.main:app --host 0.0.0.0
```

Problems: ~1 GB full base image with compilers; **any** code change re-installs all dependencies (cache busted by `COPY .` first); unpinned dependencies; runs as root; shell-form `CMD` breaks signal handling; copies `.git`, `.venv`, secrets and tests into the image.

The example app's Dockerfile fixes each one:

```dockerfile
# syntax=docker/dockerfile:1
# ---- Stage 1: build the virtual environment with uv ----
FROM ghcr.io/astral-sh/uv:0.13-python3.13-trixie-slim AS builder
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=0
WORKDIR /app
COPY pyproject.toml uv.lock ./                       # 1. manifests first (cache-friendly)
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-install-project   # 2. locked deps, no dev tools
COPY app ./app                                       # 3. code last: changes often

# ---- Stage 2: minimal runtime ----
FROM python:3.13-slim-trixie AS runtime              # 4. slim base, no build tools
ARG APP_VERSION=dev
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 APP_VERSION=${APP_VERSION}
RUN groupadd --system app && useradd --system --gid app --no-create-home app
WORKDIR /app
COPY --from=builder --chown=app:app /app /app        # 5. only the built result
USER app                                             # 6. non-root
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/healthz/live').status == 200 else 1)"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]   # 7. exec form
```

## 1. Order instructions for the build cache

Docker reuses a cached layer only if the instruction **and everything before it** are unchanged. Put rarely changing steps first:

```mermaid
flowchart TB
  A["FROM base image<br/>(changes: monthly)"] --> B["COPY lockfile + RUN install deps<br/>(changes: weekly)"] --> C["COPY source code<br/>(changes: every commit)"] --> D["CMD"]
```

Measured on the example app (MacBook, Colima): a code-only change rebuilds in **~3 s** because the dependency layer is reused; `--no-cache` takes ~6 s even with the uv download cache warm, and much longer on a cold CI runner where every wheel must be downloaded. For real apps with hundreds of dependencies the gap is minutes.

`RUN --mount=type=cache` (BuildKit) keeps the package manager's download cache between builds without putting it in the image.

## 2. Multi-stage builds

Build with a heavy image, ship a light one:

| Stack | Builder stage | Runtime stage | Typical final size |
|---|---|---|---|
| Python | `uv` / `python:3.13` + compilers | `python:3.13-slim` (+ venv) | 100–300 MB |
| Node (Next.js standalone) | `node:24` + `npm ci` + `next build` | `node:24-slim` + `.next/standalone` | 150–250 MB |
| Java (Spring Boot) | `eclipse-temurin:25-jdk` + Maven | `eclipse-temurin:25-jre` (or jlink custom JRE) | 200–300 MB |
| Go / Rust | toolchain image | `gcr.io/distroless/static` or `scratch` | 5–30 MB |
| Static frontend (Angular/Vite) | `node:24` build | `nginx:alpine` / `caddy` serving files | 25–60 MB |

```dockerfile
# Spring Boot (see the java-spring-boot track's 06-spring-boot/Dockerfile)
FROM eclipse-temurin:25-jdk AS build
WORKDIR /src
COPY mvnw pom.xml ./
COPY .mvn .mvn
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B dependency:go-offline
COPY src src
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B package -DskipTests \
 && java -Djarmode=tools -jar target/*.jar extract --layers --launcher --destination extracted

FROM eclipse-temurin:25-jre
RUN useradd --system app
WORKDIR /app
COPY --from=build /src/extracted/dependencies/ ./
COPY --from=build /src/extracted/spring-boot-loader/ ./
COPY --from=build /src/extracted/snapshot-dependencies/ ./
COPY --from=build /src/extracted/application/ ./      # only this layer changes per commit
USER app
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "org.springframework.boot.loader.launch.JarLauncher"]
```

```dockerfile
# Node / Next.js (output: 'standalone' in next.config)
FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
RUN npm run build

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
CMD ["node", "server.js"]
```

## 3. Choose the base image deliberately

| Base | Size | Notes |
|---|---|---|
| `python:3.13` (Debian full) | ~1 GB | compilers included; fine for builder stages |
| `python:3.13-slim` | ~120 MB | glibc, minimal packages: good default runtime |
| `python:3.13-alpine` | ~50 MB | musl libc: many Python wheels must compile, subtle differences; use with care |
| `gcr.io/distroless/*`, Chainguard/Wolfi | very small | no shell or package manager: smaller attack surface, harder to debug |
| `scratch` | 0 | for static binaries only |

Pin versions (`python:3.13-slim-trixie`, or a digest for maximum reproducibility) and rebuild regularly to pick up security patches (Renovate/Dependabot can bump base images).

## 4. Security

- **Run as non-root** (`USER app`); the smoke test checks it. Combine with `--read-only`, dropped capabilities (`--cap-drop ALL`) and `no-new-privileges` at runtime.
- **Never bake secrets into images**: every layer is readable by anyone who can pull the image, even if a later layer deletes the file. Pass runtime secrets as env vars/files from the orchestrator; for build-time secrets use BuildKit secret mounts:

```dockerfile
RUN --mount=type=secret,id=npm_token \
    NPM_TOKEN=$(cat /run/secrets/npm_token) npm ci
# docker build --secret id=npm_token,env=NPM_TOKEN .
```

- Use a **`.dockerignore`** (`.git`, `.venv`, `node_modules`, `.env`, tests, docs) to keep images small and avoid leaking files.
- **Scan** images in CI (Trivy, Grype, Docker Scout) and generate SBOMs.

## 5. Processes and signals

- Use **exec form** (`CMD ["uvicorn", …]`) so your app is PID 1 and receives SIGTERM. Shell form (`CMD uvicorn …`) runs `/bin/sh -c`, which doesn't forward signals → 10 s wait → SIGKILL → dropped requests.
- If the app spawns child processes or can't reap zombies, add `--init` (tini).
- One concern per container (web server, worker, cron as separate containers from the same image with different commands).
- Log to **stdout/stderr** (the example uses JSON logs); let the platform collect them.

## 6. ENTRYPOINT vs CMD, ARG vs ENV

| | Purpose |
|---|---|
| `ENTRYPOINT` | the executable that always runs |
| `CMD` | default arguments (or default command), easily overridden: `docker run img pytest` |
| `ARG` | build-time variable (`--build-arg APP_VERSION=…`), not present at runtime unless copied into ENV |
| `ENV` | runtime environment variable baked into the image (no secrets!) |

## Lint your Dockerfile

[hadolint](https://github.com/hadolint/hadolint) catches common mistakes (unpinned versions, `apt-get` without `--no-install-recommends`, missing `USER`):

```bash
docker run --rm -i hadolint/hadolint < Dockerfile
```

## Exercises

1. Reorder this to maximize cache hits: `COPY . .` / `RUN npm ci` / `RUN npm run build` / `FROM node:24`.
2. A colleague added `COPY .env /app/.env` and later `RUN rm /app/.env`. Is the secret gone from the image?
3. Shrink a 1.2 GB Python image that uses `python:3.13` and installs `gcc` for one dependency.

::: details Solutions
1. `FROM node:24` → `WORKDIR /app` → `COPY package.json package-lock.json ./` → `RUN npm ci` → `COPY . .` → `RUN npm run build`, ideally with a slim runtime stage copying only the build output.
2. No. The file remains in the earlier layer and can be extracted with `docker save` or `docker history`/layer tools. Rotate the secret, rebuild without it, and use runtime env/secret mounts instead.
3. Multi-stage: build wheels/venv in `python:3.13` (with gcc), copy the venv into `python:3.13-slim`; add `.dockerignore`; remove dev dependencies; result typically 150–300 MB.
:::

## Interview questions

::: details What is a multi-stage build and why use it?
Several FROM stages in one Dockerfile; build tools live in early stages and only the artefacts are copied into a small final image, reducing size and attack surface.
:::

::: details How do you make Docker builds faster?
Order instructions from least to most frequently changing, copy dependency manifests before code, use BuildKit cache mounts and remote caches (type=gha/registry), and a .dockerignore.
:::

::: details How do you handle secrets during a Docker build?
BuildKit secret mounts (`--mount=type=secret`), never ARG/ENV/COPY, because layers and build args are visible in the image history.
:::
