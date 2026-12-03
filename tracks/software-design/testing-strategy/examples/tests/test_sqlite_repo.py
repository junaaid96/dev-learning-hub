"""Integration tests: the real SQLite adapter against a real (temporary) database file."""

from __future__ import annotations

import sqlite3
from datetime import UTC, datetime

import pytest

from shop.orders import OrderService
from shop.ports import Order
from shop.pricing import LineItem
from shop.sqlite_repo import SqliteOrderRepository
from tests.doubles import FakeGateway, FixedClock, SpyMailer

pytestmark = pytest.mark.integration

WHEN = datetime(2026, 12, 3, 10, 30, tzinfo=UTC)


@pytest.fixture
def db(tmp_path):
    repo = SqliteOrderRepository(str(tmp_path / "shop.db"))
    yield repo
    repo.close()


def make_order(**overrides) -> Order:
    defaults = {
        "id": None,
        "customer_email": "a@example.com",
        "total": 1_000,
        "status": "paid",
        "created_at": WHEN,
        "payment_ref": "ch_1",
    }
    return Order(**(defaults | overrides))


def test_round_trip_preserves_all_fields(db):
    saved = db.add(make_order(customer_email="Mixed@Case.com"))

    assert saved.id is not None
    assert db.get(saved.id) == saved
    assert saved.customer_email == "mixed@case.com"
    assert saved.created_at == WHEN  # timezone survives the ISO-8601 round trip


def test_by_customer_is_case_insensitive_and_ordered(db):
    db.add(make_order(payment_ref="ch_1"))
    db.add(make_order(customer_email="other@example.com", payment_ref="ch_2"))
    db.add(make_order(customer_email="A@EXAMPLE.COM", total=2_000, payment_ref="ch_3"))

    assert [o.total for o in db.by_customer("a@example.com")] == [1_000, 2_000]


def test_database_constraints_reject_bad_data(db):
    with pytest.raises(sqlite3.IntegrityError):
        db.add(make_order(total=-1))
    with pytest.raises(sqlite3.IntegrityError):
        db.add(make_order(status="shipped"))
    db.add(make_order(payment_ref="dup"))
    with pytest.raises(sqlite3.IntegrityError):  # UNIQUE payment_ref guards double-recording
        db.add(make_order(payment_ref="dup"))


def test_get_missing_returns_none(db):
    assert db.get(999) is None


def test_service_with_real_repository(db):
    """A broader integration test: real repo + fake external gateway."""
    service = OrderService(db, FakeGateway(), SpyMailer(), FixedClock(WHEN))
    service.checkout("int@example.com", [LineItem("X", 9_000, 1)], "tok_visa", "k")
    assert service.lifetime_value("int@example.com") == 9_000 + 1_350
