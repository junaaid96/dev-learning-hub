"""Run: python3 -m unittest -v   (from this folder)"""

import unittest

from capacity import CASE_STUDIES, Estimate, human_bytes, human_count
from consistent_hash import HashRing, moved_fraction_modulo, moved_fraction_ring


class CapacityTest(unittest.TestCase):
    def test_qps_maths(self):
        e = Estimate("t", dau=86_400, writes_per_user_per_day=1, reads_per_write=10, object_bytes=1)
        self.assertEqual(e.write_qps, 1)
        self.assertEqual(e.read_qps, 10)
        self.assertEqual(e.peak_read_qps, 30)

    def test_storage(self):
        e = Estimate("t", dau=1_000, writes_per_user_per_day=1, reads_per_write=1,
                     object_bytes=1_000, retention_years=1, replication=3)
        self.assertEqual(e.storage_per_day, 1e6)
        self.assertEqual(e.storage_total, 365e6)
        self.assertEqual(e.storage_replicated, 1_095e6)

    def test_url_shortener_numbers_used_in_docs(self):
        url = CASE_STUDIES[0]
        self.assertAlmostEqual(url.write_qps, 38.2, places=1)
        self.assertAlmostEqual(url.read_qps, 3_819, delta=1)
        self.assertEqual(human_bytes(url.storage_total), "3.0 TB")

    def test_formatting(self):
        self.assertEqual(human_bytes(1_500), "1.5 KB")
        self.assertEqual(human_count(2_500_000), "2.5M")
        self.assertEqual(Estimate("t", 1, 1, 1, 1).servers_needed(5_000), 1)

    def test_reports_render(self):
        for e in CASE_STUDIES:
            self.assertIn("Read QPS", e.report())


class HashRingTest(unittest.TestCase):
    def setUp(self):
        self.keys = [f"k{i}" for i in range(20_000)]
        self.ring = HashRing([f"n{i}" for i in range(4)], vnodes=200)

    def test_lookup_is_deterministic(self):
        self.assertEqual(self.ring.node_for("user:42"), self.ring.node_for("user:42"))

    def test_load_is_roughly_balanced(self):
        counts = {}
        for k in self.keys:
            n = self.ring.node_for(k)
            counts[n] = counts.get(n, 0) + 1
        self.assertEqual(len(counts), 4)
        for c in counts.values():
            self.assertLess(abs(c - 5_000) / 5_000, 0.25)

    def test_adding_a_node_moves_few_keys_compared_to_modulo(self):
        ring_moved = moved_fraction_ring(self.keys, self.ring, "n4")
        mod_moved = moved_fraction_modulo(self.keys, 4, 5)
        self.assertLess(ring_moved, 0.30)
        self.assertGreater(mod_moved, 0.70)

    def test_empty_ring_raises(self):
        with self.assertRaises(LookupError):
            HashRing().node_for("x")


if __name__ == "__main__":
    unittest.main()
