"""Back-of-the-envelope capacity estimator used throughout the System Design track.

    python3 capacity.py                 # prints the four case-study estimates
    python3 capacity.py --dau 50e6 --writes-per-user 2 --reads-per-write 50 --object-bytes 1000

Standard library only (Python 3.10+).
"""

from __future__ import annotations

import argparse
import math
from dataclasses import dataclass

SECONDS_PER_DAY = 86_400
DAYS_PER_YEAR = 365


def human_bytes(n: float) -> str:
    for unit in ("B", "KB", "MB", "GB", "TB", "PB", "EB"):
        if abs(n) < 1000:
            return f"{n:,.1f} {unit}"
        n /= 1000
    return f"{n:,.1f} ZB"


def human_count(n: float) -> str:
    for unit, size in (("B", 1e9), ("M", 1e6), ("K", 1e3)):
        if n >= size:
            return f"{n / size:,.1f}{unit}"
    return f"{n:,.0f}"


@dataclass(frozen=True)
class Estimate:
    name: str
    dau: float
    writes_per_user_per_day: float
    reads_per_write: float
    object_bytes: float
    retention_years: float = 5
    peak_factor: float = 3
    replication: int = 3
    cache_hot_fraction: float = 0.2  # Pareto: 20% of a day's reads cover most traffic

    @property
    def writes_per_day(self) -> float:
        return self.dau * self.writes_per_user_per_day

    @property
    def write_qps(self) -> float:
        return self.writes_per_day / SECONDS_PER_DAY

    @property
    def read_qps(self) -> float:
        return self.write_qps * self.reads_per_write

    @property
    def peak_read_qps(self) -> float:
        return self.read_qps * self.peak_factor

    @property
    def peak_write_qps(self) -> float:
        return self.write_qps * self.peak_factor

    @property
    def storage_per_day(self) -> float:
        return self.writes_per_day * self.object_bytes

    @property
    def storage_total(self) -> float:
        """Raw data over the retention period, before replication."""
        return self.storage_per_day * DAYS_PER_YEAR * self.retention_years

    @property
    def storage_replicated(self) -> float:
        return self.storage_total * self.replication

    @property
    def read_bandwidth(self) -> float:
        """Average bytes per second served to readers."""
        return self.read_qps * self.object_bytes

    @property
    def cache_memory(self) -> float:
        """Memory to cache the hot fraction of one day's distinct read objects (upper bound)."""
        return self.read_qps * SECONDS_PER_DAY * self.cache_hot_fraction * self.object_bytes

    def servers_needed(self, qps_per_server: float) -> int:
        return max(1, math.ceil(self.peak_read_qps / qps_per_server))

    def report(self) -> str:
        rows = [
            ("Daily active users", human_count(self.dau)),
            ("Writes / day", human_count(self.writes_per_day)),
            ("Write QPS (avg / peak)", f"{self.write_qps:,.0f} / {self.peak_write_qps:,.0f}"),
            ("Read QPS (avg / peak)", f"{self.read_qps:,.0f} / {self.peak_read_qps:,.0f}"),
            ("New storage / day", human_bytes(self.storage_per_day)),
            (
                f"Storage over {self.retention_years:g} years (x{self.replication} replicas)",
                f"{human_bytes(self.storage_total)} ({human_bytes(self.storage_replicated)})",
            ),
            ("Read bandwidth (avg)", f"{human_bytes(self.read_bandwidth)}/s"),
            ("Cache for hot 20% of daily reads", human_bytes(self.cache_memory)),
            ("App servers at 5k peak QPS each", str(self.servers_needed(5_000))),
        ]
        width = max(len(k) for k, _ in rows)
        lines = [f"## {self.name}"] + [f"{k:<{width}}  {v}" for k, v in rows]
        return "\n".join(lines)


CASE_STUDIES = [
    # URL shortener: 100M new links/month ≈ 3.3M/day; 100 reads per write; ~500 B per record.
    Estimate("URL shortener", dau=10e6, writes_per_user_per_day=0.33, reads_per_write=100,
             object_bytes=500, retention_years=5),
    # News feed: 200M DAU; about 10% post once a day (0.1 posts/user/day); ~100 post views per post.
    Estimate("News feed (posts)", dau=200e6, writes_per_user_per_day=0.1, reads_per_write=100,
             object_bytes=1_000, retention_years=5),
    # Chat: 50M DAU x 40 messages/day; each message read ~1.5 times on average (1:1 + small groups).
    Estimate("Chat messages", dau=50e6, writes_per_user_per_day=40, reads_per_write=1.5,
             object_bytes=200, retention_years=2),
    # Rate limiter: 1B API requests/day pass through the limiter; ~100 B of counter state each key.
    Estimate("Rate limiter checks", dau=10e6, writes_per_user_per_day=100, reads_per_write=1,
             object_bytes=100, retention_years=0, replication=1),
]


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    p.add_argument("--dau", type=float)
    p.add_argument("--writes-per-user", type=float, default=1)
    p.add_argument("--reads-per-write", type=float, default=10)
    p.add_argument("--object-bytes", type=float, default=1_000)
    p.add_argument("--years", type=float, default=5)
    a = p.parse_args()
    if a.dau:
        print(Estimate("Custom", a.dau, a.writes_per_user, a.reads_per_write, a.object_bytes,
                       a.years).report())
        return
    print("\n\n".join(e.report() for e in CASE_STUDIES))


if __name__ == "__main__":
    main()
