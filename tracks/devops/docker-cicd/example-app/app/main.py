"""Notes API: configuration from environment variables (12-factor), health endpoints for
orchestrators, structured JSON logs to stdout."""

from __future__ import annotations

import json
import logging
import os
import sys

from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel, Field

from .store import MemoryStore, NoteStore, RedisStore

VERSION = os.getenv("APP_VERSION", "dev")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        return json.dumps(
            {
                "level": record.levelname,
                "msg": record.getMessage(),
                "logger": record.name,
                "version": VERSION,
            }
        )


handler = logging.StreamHandler(sys.stdout)
handler.setFormatter(JsonFormatter())
log = logging.getLogger("notes")
log.addHandler(handler)
log.setLevel(os.getenv("LOG_LEVEL", "INFO"))


def make_store() -> NoteStore:
    url = os.getenv("REDIS_URL")
    return RedisStore(url) if url else MemoryStore()


class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)


def create_app(store: NoteStore | None = None) -> FastAPI:
    app = FastAPI(title="Notes API", version=VERSION)
    app.state.store = store or make_store()

    @app.get("/healthz/live")
    def live() -> dict:
        return {"status": "ok"}

    @app.get("/healthz/ready")
    def ready(response: Response) -> dict:
        if not app.state.store.ping():
            response.status_code = 503
            return {"status": "unavailable"}
        return {"status": "ready", "version": VERSION}

    @app.get("/api/notes")
    def list_notes() -> list[dict]:
        return app.state.store.list()

    @app.post("/api/notes", status_code=201)
    def add_note(note: NoteIn) -> dict:
        if note.text.strip() == "":
            raise HTTPException(422, "text must not be blank")
        saved = app.state.store.add(note.text.strip())
        log.info("note created id=%s", saved["id"])
        return saved

    return app


app = create_app()
