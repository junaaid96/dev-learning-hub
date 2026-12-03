"""Application service: orchestrates pricing, payment, persistence and email.

All collaborators are injected, so tests can control them (dependency injection).
"""

from __future__ import annotations

from dataclasses import replace

from .ports import Clock, Mailer, Order, OrderRepository, PaymentDeclined, PaymentGateway
from .pricing import Coupon, LineItem, PricingError, quote


class CheckoutError(Exception):
    pass


class OrderService:
    def __init__(
        self,
        repo: OrderRepository,
        gateway: PaymentGateway,
        mailer: Mailer,
        clock: Clock,
    ) -> None:
        self.repo = repo
        self.gateway = gateway
        self.mailer = mailer
        self.clock = clock

    def checkout(
        self,
        email: str,
        items: list[LineItem],
        card_token: str,
        idempotency_key: str,
        coupon: Coupon | None = None,
    ) -> Order:
        if "@" not in email:
            raise CheckoutError("invalid email")
        if not items:
            raise CheckoutError("cart is empty")
        try:
            total = quote(items, coupon).total
        except PricingError as exc:  # pragma: no cover - LineItem validates earlier
            raise CheckoutError(str(exc)) from exc

        order = Order(
            id=None,
            customer_email=email,
            total=total,
            status="payment_failed",
            created_at=self.clock.now(),
        )
        try:
            ref = self.gateway.charge(total, card_token, idempotency_key)
        except PaymentDeclined:
            saved = self.repo.add(order)
            self.mailer.send(email, "Payment failed", f"We could not charge {total / 100:.2f}.")
            return saved

        saved = self.repo.add(replace(order, status="paid", payment_ref=ref))
        self.mailer.send(email, f"Order #{saved.id} confirmed", f"Total: {total / 100:.2f}")
        return saved

    def lifetime_value(self, email: str) -> int:
        return sum(o.total for o in self.repo.by_customer(email) if o.status == "paid")
