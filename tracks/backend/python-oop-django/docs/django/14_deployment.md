# 14 · Deployment

1. **App server**: `gunicorn hub_site.wsgi --workers 3` (sync) or `uvicorn hub_site.asgi:application` (async). `runserver` is for development only.
2. **Database**: PostgreSQL (`psycopg[binary]`). Run `migrate` as a release step, not at container start on every replica.
3. **Static files**: `collectstatic` into `STATIC_ROOT`, served by `whitenoise` or a CDN. User uploads go to object storage (S3 + `django-storages`).
4. **Config**: env vars (see [10](10_settings_and_config.md)), `DEBUG=0`, `check --deploy` clean.
5. **Reverse proxy / HTTPS**: a load balancer or nginx terminates TLS; set `SECURE_PROXY_SSL_HEADER` if it does.
6. **Workers**: Celery worker + beat as separate processes.
7. **Observability**: logs to stdout, error tracking (Sentry), a `/healthz` view.

## Minimal Dockerfile
Add `gunicorn` (and `psycopg[binary]`) to the `django` dependency group first.
```dockerfile
FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --group django
COPY projects/16_django_freelance_hub/ ./
ENV DJANGO_DEBUG=0 PYTHONUNBUFFERED=1
RUN uv run python manage.py collectstatic --noinput
USER nobody
CMD ["uv", "run", "gunicorn", "hub_site.wsgi", "--bind", "0.0.0.0:8000"]
```
Hosts that run this as-is: Fly.io, Render, Railway, any container platform or a VM.

## The production architecture

```mermaid
flowchart LR
  U[Browser / mobile] --> CDN[CDN<br/>static files]
  U --> LB[Load balancer<br/>TLS termination]
  LB --> G1[gunicorn / uvicorn<br/>Django replica 1]
  LB --> G2[Django replica 2]
  G1 & G2 --> PG[(PostgreSQL)]
  G1 & G2 --> R[(Redis<br/>cache + broker)]
  R --> W[Celery worker]
  B[Celery beat<br/>exactly one] --> R
  G1 & G2 --> S3[(Object storage<br/>user uploads)]
  REL[Release step:<br/>migrate, collectstatic] -.before rollout.-> PG
```

## How many gunicorn workers?

A common starting point is `2 × CPU cores + 1` sync workers, then measure. With 2 vCPUs: 5 workers. Each worker is a separate process (~60–150 MB for a typical Django app), so check memory too. For many slow I/O calls, use `--worker-class gthread --threads 4` or run under ASGI with uvicorn workers.

| Server | Command | Use when |
|---|---|---|
| gunicorn (sync) | `gunicorn hub_site.wsgi -w 5 -b 0.0.0.0:8000 --access-logfile -` | classic request/response apps |
| gunicorn + threads | `… --worker-class gthread --threads 4` | moderate I/O waiting |
| uvicorn (ASGI) | `uvicorn hub_site.asgi:application --workers 4` | async views, WebSockets (Channels), streaming |

## Release checklist

- [ ] `python manage.py check --deploy` passes with production settings
- [ ] migrations are backward compatible with the currently running code (expand → migrate → contract, see [Docker track ch. 5](../../../../devops/docker-cicd/05-deployment-strategies.md))
- [ ] `migrate` runs once per release (a release command / one-off job), not in every container's CMD
- [ ] `collectstatic` ran at build time; static served via WhiteNoise or a CDN with hashed filenames (`ManifestStaticFilesStorage`)
- [ ] health endpoint used by the load balancer; graceful shutdown on SIGTERM
- [ ] error tracking (Sentry) and uptime monitoring configured
- [ ] database backups with point-in-time recovery; a restore tested

## Exercises

1. Your Django container runs `migrate && gunicorn …` as its CMD and you scale to 4 replicas. What can go wrong?
2. Pages load but CSS is missing after setting `DEBUG=0`. Why?

::: details Solutions
1. Four replicas race to run the same migrations at startup (lock waits, failed deploys, or partially applied changes), and every restart re-checks migrations. Run `migrate` once as a release step before rolling out new replicas.
2. With `DEBUG=False` Django no longer serves static files. Run `collectstatic` and serve `STATIC_ROOT` via WhiteNoise (add its middleware) or a CDN/web server.
:::
