"""Contract tests: one shared test suite that every PaymentGateway implementation must pass.

Run it against the in-memory fake here; in a real project you would also run it against the
provider's sandbox (marked slow/integration) so the fake can never drift from reality."""

from __future__ import annotations

import pytest

from shop.ports import PaymentDeclined
from tests.doubles import FakeGateway


class PaymentGatewayContract:
    """Subclass and provide a `gateway` fixture plus a known-declining token."""

    declining_token = "tok_declined"

    def test_charge_returns_a_reference(self, gateway):
        ref = gateway.charge(1_000, "tok_visa", "c-1")
        assert isinstance(ref, str) and ref

    def test_same_idempotency_key_returns_same_reference(self, gateway):
        assert gateway.charge(1_000, "tok_visa", "c-2") == gateway.charge(1_000, "tok_visa", "c-2")

    def test_different_keys_create_different_charges(self, gateway):
        assert gateway.charge(1_000, "tok_visa", "c-3") != gateway.charge(1_000, "tok_visa", "c-4")

    def test_declined_card_raises(self, gateway):
        with pytest.raises(PaymentDeclined):
            gateway.charge(1_000, self.declining_token, "c-5")


class TestFakeGatewayContract(PaymentGatewayContract):
    @pytest.fixture
    def gateway(self):
        return FakeGateway()
