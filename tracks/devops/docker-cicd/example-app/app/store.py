"""Storage behind an interface: Redis in containers, in-memory for tests and quick local runs."""

from __future__ import annotations

import itertools
import json
from typing import Protocol


class NoteStore(Protocol):
    def add(self, text: str) -> dict: ...
    def list(self) -> list[dict]: ...
    def ping(self) -> bool: ...


class MemoryStore:
    def __init__(self) -> None:
        self._ids = itertools.count(1)
        self._notes: list[dict] = []

    def add(self, text: str) -> dict:
        note = {"id": next(self._ids), "text": text}
        self._notes.append(note)
        return note

    def list(self) -> list[dict]:
        return list(self._notes)

    def ping(self) -> bool:
        return True


class RedisStore:
    def __init__(self, url: str) -> None:
        import redis  # imported lazily so tests don't need a Redis server

        self.r = redis.Redis.from_url(url, decode_responses=True, socket_timeout=2)

    def add(self, text: str) -> dict:
        note = {"id": int(self.r.incr("notes:seq")), "text": text}
        self.r.rpush("notes", json.dumps(note))
        return note

    def list(self) -> list[dict]:
        return [json.loads(n) for n in self.r.lrange("notes", 0, -1)]

    def ping(self) -> bool:
        try:
            return bool(self.r.ping())
        except Exception:  # noqa: BLE001 - any failure means "not ready"
            return False
