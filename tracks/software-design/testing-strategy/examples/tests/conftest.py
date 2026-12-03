from __future__ import annotations

from datetime import UTC, datetime

import pytest

from shop.orders import OrderService
from shop.pricing import LineItem
from tests.doubles import FakeGateway, FixedClock, InMemoryOrderRepository, SpyMailer

NOW = datetime(2026, 12, 3, 10, 30, tzinfo=UTC)


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock(NOW)


@pytest.fixture
def repo() -> InMemoryOrderRepository:
    return InMemoryOrderRepository()


@pytest.fixture
def gateway() -> FakeGateway:
    return FakeGateway()


@pytest.fixture
def mailer() -> SpyMailer:
    return SpyMailer()


@pytest.fixture
def service(repo, gateway, mailer, clock) -> OrderService:
    return OrderService(repo=repo, gateway=gateway, mailer=mailer, clock=clock)


@pytest.fixture
def cart() -> list[LineItem]:
    # Test data builder in its simplest form: a realistic default cart.
    return [LineItem("BOOK-DDIA", 3_200, 1), LineItem("MUG", 450, 2)]
