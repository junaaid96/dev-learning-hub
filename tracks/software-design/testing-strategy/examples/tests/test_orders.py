"""Service tests with test doubles: fast, deterministic, focused on behaviour."""

from __future__ import annotations

from unittest.mock import Mock

import pytest

from shop.orders import CheckoutError, OrderService
from shop.ports import PaymentDeclined
from shop.pricing import LineItem
from tests.conftest import NOW
from tests.doubles import DecliningGateway, DummyMailer, FixedClock, InMemoryOrderRepository


def test_successful_checkout_saves_a_paid_order_and_emails_customer(service, cart, mailer, gateway):
    order = service.checkout("Rahim@Example.com", cart, "tok_visa", idempotency_key="k-1")

    assert order.id == 1
    assert order.status == "paid"
    assert order.payment_ref == "ch_0001"
    assert order.customer_email == "rahim@example.com"
    assert order.created_at == NOW  # deterministic thanks to the stub clock
    assert gateway.charges["k-1"] == (order.total, "ch_0001")
    assert mailer.sent == [("Rahim@Example.com", "Order #1 confirmed", "Total: 53.15")]


def test_declined_payment_records_failed_order_and_notifies(repo, mailer, clock, cart):
    service = OrderService(repo, DecliningGateway(), mailer, clock)

    order = service.checkout("karim@example.com", cart, "tok_any", idempotency_key="k-2")

    assert order.status == "payment_failed"
    assert order.payment_ref is None
    assert mailer.sent[0][1] == "Payment failed"


def test_retrying_with_same_idempotency_key_charges_once(service, cart, gateway):
    first = service.checkout("a@example.com", cart, "tok_visa", idempotency_key="same")
    second = service.checkout("a@example.com", cart, "tok_visa", idempotency_key="same")

    assert len(gateway.charges) == 1
    assert first.payment_ref == second.payment_ref


@pytest.mark.parametrize(
    ("email", "items", "message"),
    [("not-an-email", [LineItem("X", 100, 1)], "invalid email"), ("a@b.co", [], "cart is empty")],
)
def test_checkout_validates_input_before_charging(email, items, message):
    gateway = Mock()  # a mock lets us assert "was never called"
    service = OrderService(InMemoryOrderRepository(), gateway, DummyMailer(), FixedClock(NOW))

    with pytest.raises(CheckoutError, match=message):
        service.checkout(email, items, "tok_visa", idempotency_key="k")

    gateway.charge.assert_not_called()


def test_gateway_receives_exact_amount_and_key_mock_style(repo, mailer, clock, cart):
    """Interaction test with unittest.mock: verify the outgoing call (use sparingly)."""
    gateway = Mock()
    gateway.charge.return_value = "ch_mock"
    service = OrderService(repo, gateway, mailer, clock)

    order = service.checkout("a@example.com", cart, "tok_visa", idempotency_key="k-9")

    gateway.charge.assert_called_once_with(order.total, "tok_visa", "k-9")


def test_mock_side_effect_simulates_a_decline(repo, mailer, clock, cart):
    gateway = Mock()
    gateway.charge.side_effect = PaymentDeclined("insufficient funds")
    service = OrderService(repo, gateway, mailer, clock)

    assert service.checkout("a@example.com", cart, "t", "k").status == "payment_failed"


def test_lifetime_value_counts_only_paid_orders(service, cart):
    service.checkout("vip@example.com", cart, "tok_visa", "k1")
    service.checkout("vip@example.com", cart, "tok_declined", "k2")  # declined by the fake
    service.checkout("VIP@example.com", [LineItem("TV", 60_000, 1)], "tok_visa", "k3")

    assert service.lifetime_value("vip@example.com") == 5_315 + 69_000
