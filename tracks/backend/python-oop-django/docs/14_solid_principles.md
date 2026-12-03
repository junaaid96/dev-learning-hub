# 14 · SOLID Principles in Python

| Principle | One-liner | In this repo |
|---|---|---|
| **S**ingle Responsibility | one reason to change | 13 Hotel splits domain / repository / service / CLI |
| **O**pen/Closed | add behaviour by adding code, not editing it | 09 pricing strategies, 12 discounts, 15 command registry |
| **L**iskov Substitution | subclasses must work wherever the parent does | 06 account types |
| **I**nterface Segregation | small, focused interfaces | 14 `LinkStore` Protocol has 4 methods |
| **D**ependency Inversion | depend on abstractions, inject concretes | 14 `Shortener(store)`, every `cli.py` takes `ask/say` |

```python
# Before: the report knows about the database AND formatting AND email.
# After: each concern is its own object, wired together at the edge.
report = Report(repo=SqliteExpenseRepo(path), formatter=MarkdownFormatter())
```

Don't apply SOLID ceremonially. A 30-line script needs none of it. Apply it when code starts to hurt to change.

## Worked example: refactoring an expense report step by step

Start with a function that does everything:

```python
import smtplib
import sqlite3


def monthly_report(db_path: str, month: str, email: str) -> None:
    conn = sqlite3.connect(db_path)
    rows = conn.execute(
        "SELECT category, SUM(amount) FROM expenses WHERE strftime('%Y-%m', spent_on) = ? GROUP BY category",
        (month,),
    ).fetchall()
    body = "\n".join(f"- {cat}: {total:.2f}" for cat, total in rows)
    with smtplib.SMTP("localhost") as smtp:
        smtp.sendmail("bot@example.com", email, f"Subject: Expenses {month}\n\n{body}")
```

Three reasons to change (SQL, formatting, delivery) live in one function, and you cannot test it without a database and a mail server.

**After (SRP + DIP):**

```python
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class CategoryTotal:
    category: str
    total: float


class ExpenseRepository(Protocol):          # abstraction the report depends on
    def totals_by_category(self, month: str) -> list[CategoryTotal]: ...


class Formatter(Protocol):
    def render(self, month: str, totals: list[CategoryTotal]) -> str: ...


class Sender(Protocol):
    def send(self, to: str, subject: str, body: str) -> None: ...


class MarkdownFormatter:
    def render(self, month: str, totals: list[CategoryTotal]) -> str:
        lines = [f"# Expenses {month}"] + [f"- {t.category}: {t.total:.2f}" for t in totals]
        grand = sum(t.total for t in totals)
        return "\n".join(lines + [f"\n**Total: {grand:.2f}**"])


class MonthlyReport:
    def __init__(self, repo: ExpenseRepository, formatter: Formatter, sender: Sender) -> None:
        self.repo, self.formatter, self.sender = repo, formatter, sender

    def send(self, month: str, to: str) -> str:
        body = self.formatter.render(month, self.repo.totals_by_category(month))
        self.sender.send(to, f"Expenses {month}", body)
        return body
```

Now each principle shows up concretely:

| Principle | Where |
|---|---|
| SRP | SQL lives in a repository, layout in a formatter, delivery in a sender |
| OCP | add `CsvFormatter` or `SlackSender` without touching `MonthlyReport` |
| LSP | any formatter returns a `str` for the same inputs; none raises for an empty list |
| ISP | `Sender` has one method; the report never sees SMTP details |
| DIP | `MonthlyReport` depends on Protocols; concrete classes are wired in `cli.py` |

And testing becomes trivial:

```python
class FakeRepo:
    def totals_by_category(self, month):
        return [CategoryTotal("food", 120.5), CategoryTotal("rent", 900.0)]


class SpySender:
    def __init__(self):
        self.sent = []

    def send(self, to, subject, body):
        self.sent.append((to, subject, body))


def test_report_renders_totals_and_sends():
    sender = SpySender()
    body = MonthlyReport(FakeRepo(), MarkdownFormatter(), sender).send("2026-11", "me@example.com")
    assert "- food: 120.50" in body and "**Total: 1020.50**" in body
    assert sender.sent[0][:2] == ("me@example.com", "Expenses 2026-11")
```

## Common violations and their smell

| Smell | Violated principle | Fix |
|---|---|---|
| `if isinstance(x, Car) ... elif isinstance(x, Bike)` growing every sprint | OCP | polymorphism or a dict of strategies |
| `class Penguin(Bird)` whose `fly()` raises `NotImplementedError` | LSP | split `Bird` / `FlyingBird`, or composition |
| a `Repository` protocol with 25 methods that every fake must implement | ISP | split into `Reader`, `Writer`, `Searcher` |
| `datetime.now()`, `open()`, `requests.get()` deep inside business logic | DIP | inject a clock, storage, client |
| a "Manager" or "Utils" class touched by every feature | SRP | split by reason to change |

## Exercises

1. `class Square(Rectangle)` overrides `set_width` to also set the height. Which principle breaks, and how would you model it instead?
2. Add a `CsvFormatter` to the example without editing `MonthlyReport`. Which principle did you just use?

::: details Solutions
1. LSP: code that sets width then height on a `Rectangle` expects area = w × h; a `Square` silently changes the other side. Model them as separate immutable value types (or a common `Shape` with `area()`), not an inheritance pair.
2. `class CsvFormatter: def render(self, month, totals): return "category,total\n" + "\n".join(f"{t.category},{t.total:.2f}" for t in totals)`. Open/Closed: behaviour extended by adding a class.
:::

## Interview questions

::: details Explain the Dependency Inversion Principle with a Python example.
High-level policy (MonthlyReport) depends on abstractions (Protocols), and concrete details (SQLite repository, SMTP sender) implement them and are injected at the edge, so business logic can be tested and reused without infrastructure.
:::

::: details Is SOLID still relevant in Python, which has duck typing?
Yes, as design guidance: duck typing and Protocols make DIP and ISP lighter (no interface ceremony), but mixing responsibilities and hard-coding dependencies hurts just as much.
:::
