"""A real adapter: SQLite repository. Tested with integration tests, not mocks."""

from __future__ import annotations

import sqlite3
from datetime import datetime

from .ports import Order

SCHEMA = """
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_email TEXT NOT NULL,
  total INTEGER NOT NULL CHECK (total >= 0),
  status TEXT NOT NULL CHECK (status IN ('paid', 'payment_failed')),
  created_at TEXT NOT NULL,
  payment_ref TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(customer_email);
"""


class SqliteOrderRepository:
    def __init__(self, path: str) -> None:
        self.conn = sqlite3.connect(path)
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(SCHEMA)

    def close(self) -> None:
        self.conn.close()

    def add(self, order: Order) -> Order:
        with self.conn:
            cur = self.conn.execute(
                "INSERT INTO orders (customer_email, total, status, created_at, payment_ref)"
                " VALUES (?, ?, ?, ?, ?)",
                (
                    order.customer_email.lower(),
                    order.total,
                    order.status,
                    order.created_at.isoformat(),
                    order.payment_ref,
                ),
            )
        new_id = cur.lastrowid
        assert new_id is not None
        found = self.get(new_id)
        assert found is not None
        return found

    def get(self, order_id: int) -> Order | None:
        row = self.conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        return self._to_order(row) if row else None

    def by_customer(self, email: str) -> list[Order]:
        rows = self.conn.execute(
            "SELECT * FROM orders WHERE customer_email = ? ORDER BY id", (email.lower(),)
        ).fetchall()
        return [self._to_order(r) for r in rows]

    @staticmethod
    def _to_order(row: sqlite3.Row) -> Order:
        return Order(
            id=row["id"],
            customer_email=row["customer_email"],
            total=row["total"],
            status=row["status"],
            created_at=datetime.fromisoformat(row["created_at"]),
            payment_ref=row["payment_ref"],
        )
