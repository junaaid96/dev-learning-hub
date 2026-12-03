# 15 · Design Patterns, the Pythonic Way

| Pattern | Problem it solves | Pythonic form | Project |
|---|---|---|---|
| Strategy | swap an algorithm | pass an object or simply a function | 09 pricing, 12 discounts |
| Command | turn actions into objects | class with `execute`, kept in a dict registry | 15 |
| Repository | hide storage details | class with `add/get/list` over SQL/JSON | 03, 07, 13 |
| Observer | notify listeners of events | list of callbacks | 12 low-stock alerts |
| Composite | treat a group like an item | object holding children with same interface | 12 `BestOf` discount |
| Factory | choose which class to build | `@classmethod` or dict of classes | 03 `Task.from_dict`, 15 `GameState.load` |
| State | behaviour depends on state | enum + transitions, or state objects | 11 ride status, 13 bookings |
| Pipeline | chain transformations | generators | 10 Log Analyzer |
| Singleton | one shared instance | just use a module | — |

Many classic patterns shrink to a few lines in Python because functions are first-class objects. Use a pattern when it removes a real `if/elif` tangle, not to show it off.

## Patterns in code

### Strategy: a function is enough

```python
from collections.abc import Callable
from decimal import Decimal

Pricing = Callable[[int], Decimal]          # hours parked -> fee


def hourly(hours: int) -> Decimal:
    return Decimal("40") * hours


def capped_daily(hours: int) -> Decimal:
    return min(Decimal("40") * hours, Decimal("250"))


def night_flat(hours: int) -> Decimal:
    return Decimal("100")


PRICING: dict[str, Pricing] = {"hourly": hourly, "daily": capped_daily, "night": night_flat}


def fee(plan: str, hours: int) -> Decimal:
    return PRICING[plan](hours)


assert fee("daily", 9) == Decimal("250")      # capped
assert fee("hourly", 3) == Decimal("120")
```

Adding a plan means adding a function and one dict entry: no `if/elif` chain to edit.

### Observer: callbacks

```python
from collections import defaultdict
from collections.abc import Callable

Handler = Callable[[dict], None]


class EventBus:
    def __init__(self) -> None:
        self._subs: defaultdict[str, list[Handler]] = defaultdict(list)

    def subscribe(self, event: str, handler: Handler) -> None:
        self._subs[event].append(handler)

    def publish(self, event: str, payload: dict) -> None:
        for handler in self._subs[event]:
            handler(payload)


alerts: list[str] = []
bus = EventBus()
bus.subscribe("stock.low", lambda p: alerts.append(f"Reorder {p['sku']} (left: {p['qty']})"))
bus.publish("stock.low", {"sku": "MUG", "qty": 2})
assert alerts == ["Reorder MUG (left: 2)"]
```

### State: an enum plus allowed transitions

```python
from enum import StrEnum


class Ride(StrEnum):
    REQUESTED = "requested"
    ACCEPTED = "accepted"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


ALLOWED = {
    Ride.REQUESTED: {Ride.ACCEPTED, Ride.CANCELLED},
    Ride.ACCEPTED: {Ride.IN_PROGRESS, Ride.CANCELLED},
    Ride.IN_PROGRESS: {Ride.COMPLETED},
}


def transition(current: Ride, new: Ride) -> Ride:
    if new not in ALLOWED.get(current, set()):
        raise ValueError(f"cannot go from {current} to {new}")
    return new


assert transition(Ride.REQUESTED, Ride.ACCEPTED) is Ride.ACCEPTED
```

A table of transitions is easy to read, test and draw:

```mermaid
stateDiagram-v2
  [*] --> requested
  requested --> accepted
  requested --> cancelled
  accepted --> in_progress
  accepted --> cancelled
  in_progress --> completed
  completed --> [*]
  cancelled --> [*]
```

### Repository: hide storage behind a small interface

```python
from typing import Protocol


class TaskRepo(Protocol):
    def add(self, title: str) -> int: ...
    def all(self) -> list[tuple[int, str]]: ...


class InMemoryTaskRepo:
    def __init__(self) -> None:
        self._rows: list[tuple[int, str]] = []

    def add(self, title: str) -> int:
        self._rows.append((len(self._rows) + 1, title))
        return len(self._rows)

    def all(self) -> list[tuple[int, str]]:
        return list(self._rows)
```

The JSON and SQLite versions in projects 03 and 13 implement the same two methods, so services and tests never change when storage does.

## When not to use a pattern

| Temptation | Simpler Python |
|---|---|
| Singleton class with `__new__` tricks | a module-level object |
| Abstract factory hierarchy | a dict mapping names to classes or functions |
| Visitor for a small, closed set of types | `match` statement with class patterns |
| Builder for an object with 4 fields | a `@dataclass` with defaults and keyword arguments |

## Exercises

1. Replace this with Strategy: `if kind == "student": return price * 0.8 elif kind == "senior": return price * 0.7 else: return price`.
2. Extend the ride state machine with `driver_arrived` between `accepted` and `in_progress`. Which lines change?

::: details Solutions
1. `DISCOUNTS = {"student": Decimal("0.8"), "senior": Decimal("0.7")}` and `return price * DISCOUNTS.get(kind, Decimal("1"))`, or a dict of functions if rules get more complex than a multiplier.
2. Add `DRIVER_ARRIVED` to the enum; change `ALLOWED[ACCEPTED]` to `{DRIVER_ARRIVED, CANCELLED}` and add `ALLOWED[DRIVER_ARRIVED] = {IN_PROGRESS, CANCELLED}`. `transition()` itself does not change (Open/Closed).
:::

## Interview questions

::: details Which design patterns are built into Python?
Iterator (iteration protocol and generators), Decorator (`@decorator` syntax for function wrapping), Context manager (resource acquisition/release), Strategy and Command via first-class functions, Singleton via modules.
:::

::: details Strategy vs State?
Both swap behaviour behind one interface. Strategy is chosen by the caller (pricing plan); State changes itself as the object moves through a lifecycle (ride status), and transitions are part of the model.
:::
