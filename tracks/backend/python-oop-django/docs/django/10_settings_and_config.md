# 10 · Settings & 12-factor config

The [12-factor app](https://12factor.net/config) stores config in the **environment**, so the same code runs in dev, CI and production. See [`hub_site/settings.py`](../../projects/16_django_freelance_hub/hub_site/settings.py).

```python
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-only-insecure-key-change-me")
DEBUG = env_bool("DJANGO_DEBUG", True)
ALLOWED_HOSTS = os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost").split(",")
```

- Secrets (keys, DB passwords, API tokens) never go in git. Commit a `.env.example` with fake values; load a local `.env` with `django-environ` or your process manager.
- Split settings (`settings/base.py`, `development.py`, `production.py`) when environments diverge a lot; for small projects env vars + one file is simpler.
- Databases from one URL: `dj-database-url` → `DATABASES = {"default": dj_database_url.config()}`.
- `DEBUG=False` in production, always. Then `ALLOWED_HOSTS` and static files must be set up.
- Logging: configure `LOGGING` to stdout in containers (factor XI: logs are streams).

## Exercises
1. Read `DATABASE_URL` with `dj-database-url` and fall back to SQLite.
2. Add a `LOGGING` dict that logs SQL queries only when `DJANGO_LOG_SQL=1`.

## Solutions

::: details 1. DATABASE_URL with an SQLite fallback
```python
import dj_database_url

DATABASES = {
    "default": dj_database_url.config(
        default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}",
        conn_max_age=600,            # persistent connections (seconds)
        conn_health_checks=True,
    )
}
# DATABASE_URL=postgresql://hub:secret@localhost:5432/hub python manage.py migrate
```
:::

::: details 2. Log SQL only when DJANGO_LOG_SQL=1
```python
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
    "loggers": {
        "django.db.backends": {
            "handlers": ["console"],
            "level": "DEBUG" if os.environ.get("DJANGO_LOG_SQL") == "1" else "WARNING",
            "propagate": False,
        },
    },
}
```
SQL logging also requires `DEBUG=True` (Django only records queries in debug mode).
:::

## A complete environment table

| Variable | Dev | Production | Notes |
|---|---|---|---|
| `DJANGO_SECRET_KEY` | any string | 50+ random chars from a secret store | `python -c "import secrets; print(secrets.token_urlsafe(50))"` |
| `DJANGO_DEBUG` | `1` | `0` | never `1` in production |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | `api.example.com` | comma separated |
| `DATABASE_URL` | unset → SQLite | `postgresql://…` | one URL instead of five settings |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | unset | `https://app.example.com` | needed for cross-origin form posts over HTTPS |
| `REDIS_URL` | unset → local memory cache | `redis://…` | cache + Celery broker |

The [Docker & CI/CD track](../../../../devops/docker-cicd/06-production-checklist.md) has a general production checklist that applies to Django too.
