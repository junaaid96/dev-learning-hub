# 5. TDD & property-based testing

## Test-driven development

TDD is a design technique as much as a testing technique: write a failing test, make it pass in the simplest way, then clean up.

```mermaid
flowchart LR
  R["🔴 Red<br/>write a small failing test"] --> G["🟢 Green<br/>simplest code that passes"]
  G --> F["🔵 Refactor<br/>remove duplication, improve names"]
  F --> R
```

### Worked example: `slugify`

Requirement: turn titles into URL slugs. `"Café Déjà Vu!  2026"` → `"cafe-deja-vu-2026"`.

**Cycle 1, red.**

```python
def test_lowercases_and_joins_words_with_hyphens():
    assert slugify("Hello World") == "hello-world"
```

`NameError: slugify is not defined`. Good: the test fails for the right reason.

**Green.** The simplest thing:

```python
def slugify(text):
    return text.lower().replace(" ", "-")
```

**Cycle 2, red.** Punctuation and repeated spaces:

```python
def test_strips_punctuation_and_collapses_separators():
    assert slugify("  Hello,   World!  ") == "hello-world"
```

Fails: `'--hello,---world!--'`. **Green** with a regex:

```python
import re

def slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
```

**Cycle 3, red.** Accents: `slugify("Café Déjà Vu")` returns `"caf-d-j-vu"`. **Green** by normalizing unicode first:

```python
ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
```

**Cycle 4.** Maximum length 60 without a trailing hyphen. **Refactor**: extract nothing yet; the function is 4 lines. The final version is `examples/src/shop/textutil.py`.

Each step was tiny, every behaviour has a test, and the tests describe the requirements.

### When TDD shines, when it doesn't

| Shines | Less useful |
|---|---|
| business rules with clear inputs/outputs | exploratory spikes and prototypes (throw away, then TDD the real thing) |
| bug fixes (reproduce first) | UI layout and visual design |
| algorithms and parsers | thin glue code over a framework |
| designing an API from the caller's side | when requirements are completely unknown |

**Bug-fix rule even without TDD:** first write a test that reproduces the bug and fails, then fix it. The bug can never silently return.

## Property-based testing

Example-based tests check the cases you thought of. **Property-based tests** state a rule that must hold for *all* inputs; the library generates hundreds of random inputs, including nasty ones (empty strings, huge numbers, unicode, NaN), and when a test fails it **shrinks** the input to the smallest failing example.

```python
from hypothesis import given, strategies as st

@given(st.text())
def test_rle_round_trip(s):
    assert rle_decode(rle_encode(s)) == s
```

### Kinds of properties

| Property | Idea | Example in `tests/test_properties.py` |
|---|---|---|
| **Round trip** | decode(encode(x)) == x | RLE, JSON serialize/parse, compress/decompress |
| **Invariant** | something always true about the output | `0 <= discount <= subtotal`; total never negative |
| **Idempotence** | f(f(x)) == f(x) | `slugify(slugify(s)) == slugify(s)`; sorting; normalizing |
| **Metamorphic** | how the output changes when input changes | reordering items doesn't change the quote; bigger percentage → bigger or equal discount |
| **Oracle** | compare with a simple, slow, obviously correct version | your optimized search vs a linear scan |
| **No crash** | arbitrary input never raises unexpectedly | parsers, input validation |

### Shrinking in action

Suppose `discount()` forgot to cap flat coupons at the subtotal. Hypothesis would report:

```text
Falsifying example: test_discount_is_never_negative_or_more_than_subtotal(
    items=[LineItem(sku='0', unit_price=0, quantity=1)],
    coupon=Coupon(code='A', percent_off=0, amount_off=1, min_subtotal=0),
)
```

From thousands of random carts, it found the *minimal* counter-example: a free item with a 0.01 coupon. That's far easier to debug than a random 20-item cart.

Hypothesis remembers failing examples in `.hypothesis/` and replays them first. Add fixed regression cases with `@example(...)`.

### Other languages

```ts
// fast-check with Vitest
import fc from 'fast-check';
it('reverse twice is identity', () => {
  fc.assert(fc.property(fc.array(fc.integer()), (xs) => {
    expect([...xs].reverse().reverse()).toEqual(xs);
  }));
});
```

```java
// jqwik (JUnit 5 engine)
@Property
void discountNeverExceedsSubtotal(@ForAll @IntRange(min = 0, max = 10_000_000) int subtotal,
                                  @ForAll @IntRange(min = 0, max = 100) int percent) {
    assertThat(Pricing.discount(subtotal, Coupon.percent(percent))).isBetween(0, subtotal);
}
```

## Mutation testing: are the tests any good?

Coverage says code was *executed*; it doesn't say a wrong result would be *detected*. Mutation testing changes your code in small ways (`>=` → `>`, `+` → `-`, return `None`) and re-runs the tests. A surviving mutant means no test noticed.

| Language | Tool |
|---|---|
| Java | PIT (pitest) |
| JS/TS | Stryker |
| Python | mutmut, cosmic-ray |

```text
shop/pricing.py:69  `discounted_subtotal >= FREE_SHIPPING_THRESHOLD` → `>`   KILLED by test_shipping_boundaries[...-1-0]
shop/pricing.py:65  `min(raw, sub)` → `raw`                                    KILLED by test_discount[capped]
```

The boundary tests in chapter 2 exist precisely to kill these mutants. Run mutation testing occasionally (nightly) on core modules; it is slow.

## Exercises

1. TDD a `FizzBuzz`-style `price_label(amount)` that returns `"FREE"` for 0, `"৳ 12.50"` for 1250, and raises for negative values. Write the tests first, in order.
2. Write two properties for a function `merge_sorted(a, b)` that merges two sorted lists.
3. A teammate says "we have 95% coverage, so our tests are great." How do you respond?

::: details Solutions
1. Tests in order: `price_label(0) == "FREE"`; `price_label(1250) == "৳ 12.50"`; `price_label(5) == "৳ 0.05"` (padding); `price_label(123456789) == "৳ 1,234,567.89"` (grouping, if required); `pytest.raises(ValueError)` for `-1`. Implement each minimally, refactor once formatting logic repeats.
2. Output is sorted (`all(x <= y for x, y in pairwise(out))`); output is a permutation of the inputs (`sorted(a + b) == out`, which is an oracle); `len(out) == len(a) + len(b)`.
3. Coverage shows what code ran, not whether assertions would catch bugs; 95% can include tests without meaningful asserts. Look at mutation score for critical modules, at whether boundaries and error paths are tested, and at the escaped-defect rate.
:::

## Interview questions

::: details What is TDD?
Writing a failing test before the code, making it pass with the simplest implementation, then refactoring, in short cycles (red-green-refactor).
:::

::: details What is property-based testing?
Testing general rules over many generated inputs instead of hand-picked examples, with automatic shrinking of failures to minimal cases (Hypothesis, fast-check, jqwik, QuickCheck).
:::

::: details What is mutation testing?
Automatically introducing small faults into code and checking whether tests fail; the percentage of killed mutants measures test effectiveness better than line coverage.
:::
