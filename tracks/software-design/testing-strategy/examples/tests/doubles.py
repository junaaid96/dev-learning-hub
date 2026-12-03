"""Hand-written test doubles. Each kind is named after Gerard Meszaros' taxonomy."""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from datetime import datetime

from shop.ports import Order, PaymentDeclined


class DummyMailer:
    """Dummy: passed in only to satisfy the signature; never expected to be used meaningfully."""

    def send(self, to: str, subject: str, body: str) -> None:
        pass


class FixedClock:
    """Stub: returns canned answers (here: a fixed time) so tests are deterministic."""

    def __init__(self, at: datetime) -> None:
        self.at = at

    def now(self) -> datetime:
        return self.at


class DecliningGateway:
    """Stub that always declines."""

    def charge(self, amount: int, token: str, idempotency_key: str) -> str:
        raise PaymentDeclined("card declined")


@dataclass
class SpyMailer:
    """Spy: records calls so the test can assert on them afterwards."""

    sent: list[tuple[str, str, str]] = field(default_factory=list)

    def send(self, to: str, subject: str, body: str) -> None:
        self.sent.append((to, subject, body))


@dataclass
class FakeGateway:
    """Fake: a working, simplified implementation (honours idempotency keys like Stripe does)."""

    charges: dict[str, tuple[int, str]] = field(default_factory=dict)
    decline_tokens: set[str] = field(default_factory=lambda: {"tok_declined"})

    def charge(self, amount: int, token: str, idempotency_key: str) -> str:
        if token in self.decline_tokens:
            raise PaymentDeclined(token)
        if idempotency_key in self.charges:
            return self.charges[idempotency_key][1]
        ref = f"ch_{len(self.charges) + 1:04d}"
        self.charges[idempotency_key] = (amount, ref)
        return ref


@dataclass
class InMemoryOrderRepository:
    """Fake repository: fast, real behaviour, no database."""

    rows: dict[int, Order] = field(default_factory=dict)

    def add(self, order: Order) -> Order:
        saved = replace(order, id=len(self.rows) + 1, customer_email=order.customer_email.lower())
        self.rows[saved.id] = saved  # type: ignore[index]
        return saved

    def get(self, order_id: int) -> Order | None:
        return self.rows.get(order_id)

    def by_customer(self, email: str) -> list[Order]:
        return [o for o in self.rows.values() if o.customer_email == email.lower()]
