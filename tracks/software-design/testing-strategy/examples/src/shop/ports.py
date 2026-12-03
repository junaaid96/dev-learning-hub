"""Interfaces (ports) the order service depends on. Tests swap in doubles for these."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol


@dataclass(frozen=True)
class Order:
    id: int | None
    customer_email: str
    total: int
    status: str  # "paid" | "payment_failed"
    created_at: datetime
    payment_ref: str | None = None


class PaymentDeclined(Exception):
    pass


class PaymentGateway(Protocol):
    def charge(self, amount: int, token: str, idempotency_key: str) -> str:
        """Charge and return a payment reference. Raises PaymentDeclined."""
        ...


class OrderRepository(Protocol):
    def add(self, order: Order) -> Order: ...
    def get(self, order_id: int) -> Order | None: ...
    def by_customer(self, email: str) -> list[Order]: ...


class Mailer(Protocol):
    def send(self, to: str, subject: str, body: str) -> None: ...


class Clock(Protocol):
    def now(self) -> datetime: ...
