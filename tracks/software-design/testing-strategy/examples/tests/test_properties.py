"""Property-based tests with Hypothesis: state rules that hold for *all* inputs,
let the library generate hundreds of cases and shrink failures to a minimal example."""

from __future__ import annotations

import itertools

from hypothesis import example, given
from hypothesis import strategies as st

from shop.pricing import Coupon, LineItem, discount, quote
from shop.textutil import rle_decode, rle_encode, slugify

items_st = st.lists(
    st.builds(
        LineItem,
        sku=st.text(min_size=1, max_size=8),
        unit_price=st.integers(min_value=0, max_value=1_000_000),
        quantity=st.integers(min_value=1, max_value=100),
    ),
    min_size=1,
    max_size=20,
)
coupon_st = st.one_of(
    st.none(),
    st.builds(Coupon, code=st.just("P"), percent_off=st.integers(0, 100)),
    st.builds(Coupon, code=st.just("A"), amount_off=st.integers(0, 10_000_000)),
)


@given(items_st, coupon_st)
def test_discount_is_never_negative_or_more_than_subtotal(items, coupon):
    q = quote(items, coupon)
    assert 0 <= q.discount <= q.subtotal
    assert q.total >= 0


@given(items_st)
def test_order_of_items_does_not_change_the_quote(items):
    assert quote(items) == quote(list(reversed(items)))


@given(st.integers(0, 10_000_000), st.integers(0, 100), st.integers(0, 100))
def test_bigger_percentage_never_gives_smaller_discount(sub, p1, p2):
    low, high = sorted((p1, p2))
    assert discount(sub, Coupon("L", percent_off=low)) <= discount(
        sub, Coupon("H", percent_off=high)
    )


@given(st.text())
def test_rle_round_trip(s):
    assert rle_decode(rle_encode(s)) == s


@given(st.text())
def test_rle_never_has_adjacent_equal_runs(s):
    pairs = rle_encode(s)
    assert all(a[0] != b[0] for a, b in itertools.pairwise(pairs))
    assert all(n >= 1 for _, n in pairs)


@given(st.text())
@example("Café Déjà Vu!  2026")
@example("---")
def test_slugify_output_is_url_safe_and_idempotent(text):
    slug = slugify(text)
    assert all(c.islower() or c.isdigit() or c == "-" for c in slug)
    assert slug.isascii()
    assert not slug.startswith("-") and not slug.endswith("-")
    assert "--" not in slug
    assert len(slug) <= 60
    assert slugify(slug) == slug  # idempotence


def test_slugify_examples():
    assert slugify("Café Déjà Vu!  2026") == "cafe-deja-vu-2026"
    assert slugify("  Hello, World  ") == "hello-world"
    assert slugify("---") == ""
