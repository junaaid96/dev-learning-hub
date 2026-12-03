# 3. Docker Compose

Compose describes a multi-container application in one YAML file (`compose.yml`) and runs it with one command. It is the standard way to give every developer the same local stack (API + database + cache + queue) and to run integration/smoke tests in CI.

## The example stack

```yaml
# example-app/compose.yml
services:
  api:
    build:
      context: .
      args:
        APP_VERSION: local
    ports:
      - "${API_PORT:-8000}:8000"
    environment:
      REDIS_URL: redis://cache:6379/0     # "cache" resolves via Compose's internal DNS
      LOG_LEVEL: INFO
    depends_on:
      cache:
        condition: service_healthy        # wait until the healthcheck passes, not just "started"
    restart: unless-stopped

  cache:
    image: valkey/valkey:8-alpine
    command: ["valkey-server", "--appendonly", "yes"]
    volumes:
      - cache-data:/data                  # named volume: survives container re-creation
    healthcheck:
      test: ["CMD", "valkey-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5

volumes:
  cache-data:
```

```mermaid
flowchart LR
  H[Host :8000] --> API[api container :8000]
  subgraph net["default network: example-app_default"]
    API -- "redis://cache:6379" --> C[cache container :6379]
  end
  C --- V[(volume cache-data)]
```

## Everyday commands

```bash
docker compose up --build            # build and start in the foreground (Ctrl+C stops)
docker compose up -d --wait          # detached; wait until services are healthy
docker compose ps                    # status and health
docker compose logs -f api           # follow logs of one service
docker compose exec api sh           # shell in a running service
docker compose run --rm api pytest   # one-off command in a new container
docker compose restart api
docker compose down                  # stop and remove containers + network (keeps volumes)
docker compose down -v               # … and delete volumes (fresh database next time)
docker compose config                # print the fully resolved configuration
```

`smoke_test.sh` uses exactly these: `up -d --build --wait`, curl checks, `restart api` to prove data persists in the volume, `exec -T api id -un` to prove the non-root user, and `down -v` in a `trap` for cleanup.

## A realistic full-stack dev environment

```yaml
services:
  web:
    build: ./frontend
    ports: ["5173:5173"]
    volumes: ["./frontend/src:/app/src"]          # bind mount → hot reload
    environment: { VITE_API_URL: http://localhost:8080 }

  api:
    build: ./backend
    ports: ["8080:8080"]
    env_file: .env                                 # local, git-ignored
    environment:
      DATABASE_URL: postgresql://app:app@db:5432/app
    depends_on:
      db: { condition: service_healthy }
    develop:
      watch:                                       # `docker compose watch`
        - action: sync
          path: ./backend/src
          target: /app/src
        - action: rebuild
          path: ./backend/pyproject.toml

  db:
    image: postgres:18
    environment: { POSTGRES_USER: app, POSTGRES_PASSWORD: app, POSTGRES_DB: app }
    volumes:
      - pgdata:/var/lib/postgresql
      - ./db/init.sql:/docker-entrypoint-initdb.d/init.sql:ro    # runs on first start only
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U app -d app"]
      interval: 5s
      retries: 10

  mailpit:                                         # catches all outgoing email in dev
    image: axllent/mailpit
    ports: ["8025:8025"]
    profiles: ["mail"]                             # only with --profile mail

volumes:
  pgdata:
```

## Key concepts

| Feature | What it does |
|---|---|
| **Networks** | each project gets a default network; services reach each other by service name. Only `ports:` are exposed to the host. |
| **Named volumes vs bind mounts** | named volumes for data (DB files), bind mounts for source code during development |
| **Healthchecks + `depends_on: condition: service_healthy`** | start order based on readiness, not just process start |
| **Profiles** | optional services (`--profile mail`, `--profile monitoring`) |
| **Variable interpolation** | `${API_PORT:-8000}` from the shell or a `.env` file next to compose.yml |
| **Override files** | `compose.override.yml` is merged automatically (dev settings); `-f compose.yml -f compose.prod.yml` for others |
| **`docker compose watch`** | sync files / rebuild on change without bind-mount performance problems on macOS |

Note: the top-level `version:` key is obsolete; Compose v2 ignores it.

## Compose in production?

Compose works well on a **single host** (small apps, internal tools, a VPS) together with `restart:` policies and a reverse proxy (Caddy/Traefik/NGINX) for TLS. It doesn't schedule across multiple machines, self-heal nodes, or do rolling updates with traffic shifting; for that, use a managed platform (Render, Fly.io, Railway, Cloud Run, ECS) or Kubernetes (chapter 5).

## Exercises

1. Add a PostgreSQL 18 service to the example stack with a healthcheck, and make `api` wait for it.
2. Your API container starts before the database is ready and crashes. Give two fixes.
3. Why can the API reach `cache:6379`, but your laptop can't connect to `localhost:6379`?

::: details Solutions
1. Add a `db` service (`image: postgres:18`, env vars, `pgdata:/var/lib/postgresql` volume, `pg_isready` healthcheck) and `depends_on: { db: { condition: service_healthy } }` under `api`.
2. `depends_on` with `condition: service_healthy` and a proper healthcheck; and make the app retry its DB connection at startup with backoff (needed anyway in production, where dependencies restart independently).
3. The cache publishes no `ports:`; it's only reachable on the Compose network by service name. Add `ports: ["127.0.0.1:6379:6379"]` if you need host access.
:::

## Interview questions

::: details What is Docker Compose used for?
Defining and running multi-container applications declaratively, mostly for local development, CI integration tests and simple single-host deployments.
:::

::: details depends_on vs healthchecks?
Plain depends_on only orders container start; with `condition: service_healthy` Compose waits for the dependency's healthcheck to pass.
:::
