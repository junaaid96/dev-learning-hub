# 24 · Python interview Q&A

1. **Mutable vs immutable?** list/dict/set vs int/str/tuple/frozenset. Never use a mutable default argument (`def f(x=[])`); use `None`.
2. **`is` vs `==`?** Identity vs equality.
3. **`*args`, `**kwargs`?** Extra positional / keyword arguments; also unpack when calling.
4. **List vs tuple vs set vs dict?** Ordered mutable / ordered immutable / unique unordered / key → value (insertion ordered since 3.7).
5. **Shallow vs deep copy?** `copy.copy` copies the container; `copy.deepcopy` copies nested objects.
6. **What is the GIL?** A lock letting one thread run Python bytecode at a time; threads help I/O, not CPU. ([21](21_concurrency_and_asyncio.md))
7. **Generator vs list?** Lazy single-pass vs all in memory. ([19](19_iterators_and_generators.md))
8. **Decorator?** A callable wrapping another callable. ([23](23_decorators_and_context_managers.md))
9. **`__new__` vs `__init__`?** Creates the instance vs initialises it.
10. **MRO?** C3 linearisation order for method lookup; `Class.__mro__`; `super()` follows it. ([03](03_inheritance.md))
11. **`@staticmethod` vs `@classmethod`?** No implicit arg vs receives the class (alternate constructors).
12. **`__str__` vs `__repr__`?** Human-readable vs unambiguous/debug.
13. **Dunder methods?** `__len__`, `__eq__`, `__hash__`, `__iter__`, `__enter__`... they make objects work with built-ins.
14. **dataclass vs NamedTuple vs pydantic?** Plain typed class / immutable tuple / runtime validation. ([07](07_dataclasses_and_typing.md))
15. **ABC vs Protocol?** Nominal (must inherit) vs structural. ([05](05_abstraction.md))
16. **How does memory management work?** Reference counting + cyclic garbage collector.
17. **Exceptions best practice?** Catch specific exceptions, custom hierarchy, `raise ... from err`, `finally`/`with` for cleanup. ([08](08_exceptions.md))
18. **`match` statement?** Structural pattern matching (3.10+) on shapes, classes, literals.
19. **Comprehensions vs `map`/`filter`?** Comprehensions are usually clearer; both are lazy only as generator expressions/iterators. ([17](17_functional_programming.md))
20. **Closures?** Inner function capturing outer variables; `nonlocal` to rebind.
21. **async vs threads?** Cooperative single-thread I/O vs OS threads.
22. **How do you package/ship code?** `pyproject.toml`, lock file, wheel; venvs per project. ([22](22_virtual_envs_and_packaging.md))
23. **How do you test?** pytest, fixtures, parametrize, mocks at boundaries, coverage. ([11](11_testing_with_pytest.md))
24. **What's new recently?** 3.11 speed + `TaskGroup` + `ExceptionGroup`; 3.12 PEP 695 generics + f-string grammar; 3.13 new REPL, experimental free-threading and JIT; 3.14 template strings (t-strings), deferred annotations.
25. **What does `if __name__ == "__main__":` do?** Runs code only when the file is executed directly, not when imported.
26. **How are dictionaries implemented?** Hash tables with open addressing; average O(1) lookup; keys must be hashable (immutable `__hash__` consistent with `__eq__`).
27. **Time complexity of common operations?** `list.append` amortized O(1), `list.insert(0, x)` O(n), `x in list` O(n), `x in set/dict` O(1) average, `list.sort` O(n log n) (Timsort), `collections.deque.popleft` O(1).
28. **What is `__slots__`?** Declares fixed attributes, removing the per-instance `__dict__`: less memory, faster attribute access, no dynamic attributes.
29. **Late binding closures gotcha?** `[lambda: i for i in range(3)]` all return 2 because `i` is looked up when called; bind with a default `lambda i=i: i`.
30. **What is a context manager?** An object with `__enter__`/`__exit__` (or `@contextmanager`) guaranteeing cleanup in `with` blocks, even on exceptions. ([23](23_decorators_and_context_managers.md))
31. **`@property` vs a method?** Computed attribute syntax with optional validation on set, without changing the public API. ([02](02_encapsulation.md))
32. **How do you handle configuration and secrets?** Environment variables (12-factor), `.env` only locally, a secret manager in production; never commit secrets.
33. **What is monkey patching and when is it acceptable?** Changing attributes at runtime; acceptable in tests (`monkeypatch` fixture), avoided in production code.
34. **How would you speed up slow Python code?** Measure first (`cProfile`, `py-spy`), pick better algorithms/data structures, use built-ins and vectorized libraries (NumPy/Polars), cache (`functools.cache`), move I/O to async or threads, CPU work to processes, or rewrite hot spots in Rust/C (PyO3, Cython).
35. **Iterator vs iterable?** An iterable returns an iterator from `__iter__`; an iterator also implements `__next__` and is consumed once.
36. **What does `functools.wraps` do?** Copies the wrapped function's name, docstring and signature metadata onto a decorator's wrapper.
37. **`deepcopy` of an object with a cycle?** Works: `deepcopy` keeps a memo dict of already-copied objects.
38. **How do you make a class sortable?** Implement `__lt__` (+ `@functools.total_ordering`) or `@dataclass(order=True)`, or pass `key=` to `sorted`.
39. **Threads vs processes vs asyncio for 10 000 HTTP calls?** asyncio (with `httpx.AsyncClient` and a semaphore) or a thread pool; processes add nothing for I/O-bound work. ([21](21_concurrency_and_asyncio.md))
40. **What is free-threaded Python?** A build without the GIL (PEP 703), experimental in 3.13 and officially supported (still optional) since 3.14, so threads can run Python code in parallel on multiple cores; some C extensions still need updates.

## Coding drills (with answers)

::: details Reverse words in a sentence, keeping single spaces
```python
def reverse_words(s: str) -> str:
    return " ".join(reversed(s.split()))

assert reverse_words("  hello   big world ") == "world big hello"
```
:::

::: details Most common word (case-insensitive, ignoring punctuation)
```python
import re
from collections import Counter

def most_common_word(text: str) -> str:
    words = re.findall(r"[a-z']+", text.lower())
    return Counter(words).most_common(1)[0][0]

assert most_common_word("The cat. The dog! the END") == "the"
```
:::

::: details Flatten an arbitrarily nested list with a generator
```python
from collections.abc import Iterable, Iterator

def flatten(items: Iterable) -> Iterator:
    for x in items:
        if isinstance(x, list):
            yield from flatten(x)
        else:
            yield x

assert list(flatten([1, [2, [3, [4]], 5]])) == [1, 2, 3, 4, 5]
```
:::

::: details LRU cache from scratch with OrderedDict
```python
from collections import OrderedDict

class LRUCache:
    def __init__(self, capacity: int) -> None:
        self.capacity, self.data = capacity, OrderedDict()

    def get(self, key):
        if key not in self.data:
            return None
        self.data.move_to_end(key)
        return self.data[key]

    def put(self, key, value) -> None:
        self.data[key] = value
        self.data.move_to_end(key)
        if len(self.data) > self.capacity:
            self.data.popitem(last=False)

c = LRUCache(2); c.put("a", 1); c.put("b", 2); c.get("a"); c.put("c", 3)
assert c.get("b") is None and c.get("a") == 1
```
:::
