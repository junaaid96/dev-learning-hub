from fastapi.testclient import TestClient

from app.main import create_app
from app.store import MemoryStore


class DownStore(MemoryStore):
    def ping(self) -> bool:
        return False


def client(store=None) -> TestClient:
    return TestClient(create_app(store or MemoryStore()))


def test_liveness():
    assert client().get("/healthz/live").json() == {"status": "ok"}


def test_readiness_ok_and_failing():
    assert client().get("/healthz/ready").status_code == 200
    assert client(DownStore()).get("/healthz/ready").status_code == 503


def test_create_and_list_notes():
    c = client()
    r = c.post("/api/notes", json={"text": "  ship it  "})
    assert r.status_code == 201
    assert r.json() == {"id": 1, "text": "ship it"}
    c.post("/api/notes", json={"text": "second"})
    assert [n["id"] for n in c.get("/api/notes").json()] == [1, 2]


def test_validation():
    c = client()
    assert c.post("/api/notes", json={}).status_code == 422
    assert c.post("/api/notes", json={"text": ""}).status_code == 422
    assert c.post("/api/notes", json={"text": "   "}).status_code == 422
    assert c.post("/api/notes", json={"text": "x" * 501}).status_code == 422
