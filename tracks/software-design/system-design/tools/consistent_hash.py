"""Consistent hashing with virtual nodes, and a comparison with naive modulo sharding.

    python3 consistent_hash.py
"""

from __future__ import annotations

import bisect
import hashlib
from collections import Counter


def _h(key: str) -> int:
    return int.from_bytes(hashlib.md5(key.encode()).digest()[:8], "big")  # noqa: S324 (not crypto)


class HashRing:
    def __init__(self, nodes: list[str] | None = None, vnodes: int = 100) -> None:
        self.vnodes = vnodes
        self._ring: list[int] = []
        self._owner: dict[int, str] = {}
        for n in nodes or []:
            self.add(n)

    def add(self, node: str) -> None:
        for i in range(self.vnodes):
            point = _h(f"{node}#{i}")
            bisect.insort(self._ring, point)
            self._owner[point] = node

    def remove(self, node: str) -> None:
        for i in range(self.vnodes):
            point = _h(f"{node}#{i}")
            self._ring.remove(point)
            del self._owner[point]

    def node_for(self, key: str) -> str:
        if not self._ring:
            raise LookupError("empty ring")
        idx = bisect.bisect(self._ring, _h(key)) % len(self._ring)
        return self._owner[self._ring[idx]]


def moved_fraction_modulo(keys: list[str], before: int, after: int) -> float:
    return sum(_h(k) % before != _h(k) % after for k in keys) / len(keys)


def moved_fraction_ring(keys: list[str], ring: HashRing, new_node: str) -> float:
    before = {k: ring.node_for(k) for k in keys}
    ring.add(new_node)
    moved = sum(before[k] != ring.node_for(k) for k in keys)
    ring.remove(new_node)
    return moved / len(keys)


def main() -> None:
    keys = [f"user:{i}" for i in range(100_000)]
    nodes = [f"cache-{i}" for i in range(4)]
    ring = HashRing(nodes, vnodes=200)
    load = Counter(ring.node_for(k) for k in keys)
    print("Keys per node (4 nodes, 200 vnodes):", dict(sorted(load.items())))
    print(f"Adding a 5th node, modulo sharding moves {moved_fraction_modulo(keys, 4, 5):.1%} of keys")
    print(f"Adding a 5th node, consistent hashing moves {moved_fraction_ring(keys, ring, 'cache-4'):.1%}"
          " of keys (ideal: 20%)")


if __name__ == "__main__":
    main()
