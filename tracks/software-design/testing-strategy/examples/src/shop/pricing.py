"""Pure pricing logic: the easiest code to unit test (no I/O, no clock, no randomness).

Money is kept in integer minor units (poisha/cents) to avoid float rounding bugs.
"""

from __future__ import annotations

from dataclasses import dataclass


class PricingError(ValueError):
    """Raised for invalid carts or coupons."""


@dataclass(frozen=True)
class LineItem:
    sku: str
    unit_price: int  # minor units, e.g. 1250 = 12.50
    quantity: int

    def __post_init__(self) -> None:
        if self.unit_price < 0:
            raise PricingError("unit_price must be >= 0")
        if self.quantity <= 0:
            raise PricingError("quantity must be > 0")

    @property
    def subtotal(self) -> int:
        return self.unit_price * self.quantity


@dataclass(frozen=True)
class Coupon:
    code: str
    percent_off: int = 0  # 0..100
    amount_off: int = 0  # minor units
    min_subtotal: int = 0

    def __post_init__(self) -> None:
        if not 0 <= self.percent_off <= 100:
            raise PricingError("percent_off must be between 0 and 100")
        if self.amount_off < 0:
            raise PricingError("amount_off must be >= 0")
        if self.percent_off and self.amount_off:
            raise PricingError("use percent_off or amount_off, not both")


FREE_SHIPPING_THRESHOLD = 5_000  # 50.00
SHIPPING_FEE = 600  # 6.00
VAT_PERCENT = 15


def subtotal(items: list[LineItem]) -> int:
    return sum(item.subtotal for item in items)


def discount(sub: int, coupon: Coupon | None) -> int:
    """Discount in minor units, never more than the subtotal. Percentages round half up."""
    if coupon is None or sub < coupon.min_subtotal:
        return 0
    if coupon.percent_off:
        raw = (sub * coupon.percent_off + 50) // 100
    else:
        raw = coupon.amount_off
    return min(raw, sub)


def shipping(discounted_subtotal: int, item_count: int) -> int:
    if item_count == 0 or discounted_subtotal >= FREE_SHIPPING_THRESHOLD:
        return 0
    return SHIPPING_FEE


def vat(amount: int) -> int:
    return (amount * VAT_PERCENT + 50) // 100


@dataclass(frozen=True)
class Quote:
    subtotal: int
    discount: int
    shipping: int
    vat: int

    @property
    def total(self) -> int:
        return self.subtotal - self.discount + self.shipping + self.vat


def quote(items: list[LineItem], coupon: Coupon | None = None) -> Quote:
    sub = subtotal(items)
    disc = discount(sub, coupon)
    ship = shipping(sub - disc, len(items))
    tax = vat(sub - disc)
    return Quote(subtotal=sub, discount=disc, shipping=ship, vat=tax)
