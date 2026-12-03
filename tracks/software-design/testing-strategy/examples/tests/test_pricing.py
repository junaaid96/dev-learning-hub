"""Unit tests: pure functions, many cases, milliseconds each."""

from __future__ import annotations

import pytest

from shop.pricing import (
    FREE_SHIPPING_THRESHOLD,
    SHIPPING_FEE,
    Coupon,
    LineItem,
    PricingError,
    discount,
    quote,
    shipping,
    vat,
)


def test_quote_for_a_typical_cart():
    # Arrange
    items = [LineItem("BOOK-DDIA", 3_200, 1), LineItem("MUG", 450, 2)]
    # Act
    q = quote(items)
    # Assert
    assert q.subtotal == 4_100
    assert q.discount == 0
    assert q.shipping == SHIPPING_FEE  # 41.00 < 50.00 threshold
    assert q.vat == 615  # 15% of 4100
    assert q.total == 4_100 + 600 + 615


@pytest.mark.parametrize(
    ("sub", "coupon", "expected"),
    [
        (10_000, None, 0),
        (10_000, Coupon("TEN", percent_off=10), 1_000),
        (999, Coupon("TEN", percent_off=10), 100),  # 99.9 rounds half-up to 100
        (10_000, Coupon("FLAT500", amount_off=500), 500),
        (300, Coupon("FLAT500", amount_off=500), 300),  # never more than the subtotal
        (4_999, Coupon("BIG", percent_off=20, min_subtotal=5_000), 0),  # below minimum
        (5_000, Coupon("BIG", percent_off=20, min_subtotal=5_000), 1_000),  # boundary: exactly min
        (10_000, Coupon("ALL", percent_off=100), 10_000),
    ],
    ids=["none", "10pct", "rounding", "flat", "capped", "below-min", "at-min", "100pct"],
)
def test_discount(sub, coupon, expected):
    assert discount(sub, coupon) == expected


@pytest.mark.parametrize(
    ("amount", "count", "expected"),
    [
        (FREE_SHIPPING_THRESHOLD - 1, 1, SHIPPING_FEE),  # boundary value analysis:
        (FREE_SHIPPING_THRESHOLD, 1, 0),  # just below, at, and above the threshold
        (FREE_SHIPPING_THRESHOLD + 1, 1, 0),
        (0, 0, 0),  # empty cart ships nothing
    ],
)
def test_shipping_boundaries(amount, count, expected):
    assert shipping(amount, count) == expected


def test_coupon_discount_can_remove_free_shipping():
    # 52.00 qualifies for free shipping, but after a 10% coupon (46.80) it no longer does.
    q = quote([LineItem("KB", 5_200, 1)], Coupon("TEN", percent_off=10))
    assert q.discount == 520
    assert q.shipping == SHIPPING_FEE


@pytest.mark.parametrize(("amount", "expected"), [(0, 0), (100, 15), (10, 2), (3, 0), (4, 1)])
def test_vat_rounds_half_up(amount, expected):
    assert vat(amount) == expected


@pytest.mark.parametrize(
    "kwargs",
    [
        {"percent_off": 101},
        {"percent_off": -1},
        {"amount_off": -5},
        {"percent_off": 10, "amount_off": 100},
    ],
)
def test_invalid_coupons_are_rejected(kwargs):
    with pytest.raises(PricingError):
        Coupon("BAD", **kwargs)


@pytest.mark.parametrize(("price", "qty"), [(-1, 1), (100, 0), (100, -2)])
def test_invalid_line_items_are_rejected(price, qty):
    with pytest.raises(PricingError, match="must be"):
        LineItem("X", price, qty)
