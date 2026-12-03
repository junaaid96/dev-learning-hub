# 16 · Clean Code Habits

- **Names reveal intent:** `available_rooms`, not `lst2`. Booleans read as questions: `is_paid`.
- **Small functions** that do one thing; aim for under ~20 lines.
- **No magic numbers:** `LATE_FEE_PER_DAY = Decimal("0.50")`.
- **Guard clauses** instead of deep nesting: `if not x: return`.
- **Pure core, impure shell:** keep `input`, `print`, files and the clock at the edges.
- **Comments explain *why*.** The code shows *what*. (This repo over-comments on purpose to teach.)
- **Type hints + ruff + mypy** catch whole classes of bugs before you run anything.
- **Write the test first** when fixing a bug, so it can never come back.
- **Delete dead code.** Git remembers it.

Refactoring checklist: duplicated code → extract function; long parameter list → dataclass; type switch → polymorphism; global state → inject a dependency.

## Before and after: one refactoring, step by step

```python
# Before: works, but hard to read, test and change
def calc(d, t):
    r = 0
    for i in d:
        if i["t"] == "book":
            if t > 7:
                r += (t - 7) * 0.5
        else:
            if i["t"] == "dvd":
                if t > 3:
                    r += (t - 3) * 1.0
    return r
```

Problems: cryptic names (`d`, `t`, `r`), magic numbers, floats for money, nested conditionals, and adding "magazine" means editing the loop.

```python
# After
from dataclasses import dataclass
from decimal import Decimal


@dataclass(frozen=True)
class LoanRule:
    free_days: int
    fee_per_day: Decimal


LOAN_RULES: dict[str, LoanRule] = {
    "book": LoanRule(free_days=7, fee_per_day=Decimal("0.50")),
    "dvd": LoanRule(free_days=3, fee_per_day=Decimal("1.00")),
}


def late_fee(item_type: str, days_kept: int) -> Decimal:
    rule = LOAN_RULES.get(item_type)
    if rule is None:
        return Decimal("0")
    overdue_days = max(0, days_kept - rule.free_days)
    return rule.fee_per_day * overdue_days


def total_late_fees(item_types: list[str], days_kept: int) -> Decimal:
    return sum((late_fee(t, days_kept) for t in item_types), Decimal("0"))


assert total_late_fees(["book", "dvd"], 10) == Decimal("8.50")   # 3 × 0.50 + 7 × 1.00
assert total_late_fees(["book"], 7) == Decimal("0")              # boundary: exactly free days
```

What changed, and which habit it applies:

| Change | Habit |
|---|---|
| `calc(d, t)` → `total_late_fees(item_types, days_kept)` | names reveal intent |
| `0.5`, `7` → `LoanRule(free_days=7, fee_per_day=Decimal("0.50"))` | no magic numbers; `Decimal` for money |
| nested `if/else` → table lookup + `max(0, …)` | guard clauses, data over conditionals |
| one function → `late_fee` + `total_late_fees` | small functions that do one thing |
| new item type = one dict entry | open for extension |

## Code review checklist

- [ ] Would a new teammate understand each name without asking?
- [ ] Does each function fit on one screen and do one thing?
- [ ] Are errors handled where they can be handled, and raised with context otherwise?
- [ ] Are side effects (I/O, time, randomness) at the edges and injectable?
- [ ] Is there a test for the behaviour and the edge cases (empty, zero, boundary)?
- [ ] Do `ruff check`, `ruff format --check` and `mypy` pass?

## Exercises

1. Rename and restructure: `def p(u): return u["n"].split()[0].title() if u.get("n") else "there"`.
2. Find three clean-code problems in a function from one of the projects and fix them with tests passing.

::: details Solutions
1. `def first_name(user: dict) -> str:` / `name = user.get("name")` / `if not name: return "there"` / `return name.split()[0].title()`; also rename the key `n` to `name` at the source if you can.
2. Typical finds: long `cli.py` loops (extract command handlers into a dict), repeated formatting code (extract a function), bare `except` (catch the specific exception).
:::
