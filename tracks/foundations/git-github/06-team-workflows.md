# 6. Team workflows & conventions

A branching strategy is a team agreement about how code flows from a laptop to production. The right one depends mostly on **how often you release**.

## The three common strategies

```mermaid
flowchart TB
  subgraph TBD["Trunk-based development"]
    t1[short-lived branches<br/>hours to 2 days] --> t2[main] --> t3[deploy many times a day]
  end
  subgraph GHF["GitHub Flow"]
    g1[feature branch] --> g2[PR + review + CI] --> g3[main = always deployable] --> g4[deploy on merge]
  end
  subgraph GF["Git Flow"]
    f1[feature/*] --> f2[develop] --> f3[release/*] --> f4[main + tag]
    f5[hotfix/*] --> f4
    f5 --> f2
  end
```

| | Trunk-based | GitHub Flow | Git Flow |
|---|---|---|---|
| Long-lived branches | `main` only | `main` only | `main` + `develop` |
| Branch lifetime | hours–2 days | days | days–weeks |
| Release cadence | continuous | continuous / frequent | scheduled versions |
| Unfinished work | **feature flags** | feature flags or not merged | stays on feature branches |
| Merge conflicts | rare, small | moderate | frequent, large |
| Fits | SaaS, high-performing teams (DORA research) | most web apps, open source | versioned products: mobile apps, on-prem software, libraries with multiple supported versions |

**Recommendation for most teams in 2026:** GitHub Flow or trunk-based with feature flags, squash merges, a protected `main` and automatic deploys. Use release branches only when you must support several versions at once.

### Feature flags make trunk-based work possible

```ts
// unfinished checkout redesign ships "dark" to production
if (flags.isEnabled('checkout-v2', { userId })) {
  return renderCheckoutV2();
}
return renderCheckout();
```

Flags decouple **deploy** (code is in production) from **release** (users see it). Roll out to 1% → 10% → 100%, and turn off instantly if errors spike. Delete flags once fully rolled out; stale flags are technical debt.

## Conventional Commits

A lightweight convention for commit (or squash-merge PR) titles:

```text
<type>(<optional scope>): <description>

[optional body]

[optional footer(s)]
```

| Type | Meaning | SemVer effect |
|---|---|---|
| `feat` | new feature | **minor** |
| `fix` | bug fix | **patch** |
| `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore` | no user-facing feature | none (or patch for `perf`) |
| `feat!:` or footer `BREAKING CHANGE:` | incompatible change | **major** |

```text
feat(cart): allow saving a cart for later
fix(payment): retry bKash callbacks on 502 (#311)
refactor(orders)!: rename status 'complete' to 'delivered'

BREAKING CHANGE: API clients must send 'delivered' instead of 'complete'.
```

Tools: **commitlint** (enforce in a hook or CI), **release-please** / **semantic-release** / **changesets** (compute the next version, write the CHANGELOG, tag and publish automatically).

## Semantic Versioning (SemVer)

`MAJOR.MINOR.PATCH`, e.g. `2.7.3`:

| Bump | When | Example |
|---|---|---|
| MAJOR | breaking API change | `2.7.3 → 3.0.0` |
| MINOR | backwards-compatible feature | `2.7.3 → 2.8.0` |
| PATCH | backwards-compatible bug fix | `2.7.3 → 2.7.4` |
| Pre-release | not yet stable | `3.0.0-rc.1` |

`0.y.z` means anything may change. Dependency ranges: `^2.7.3` allows `<3.0.0`, `~2.7.3` allows `<2.8.0`. Lockfiles (`package-lock.json`, `uv.lock`, `pom.xml` with pinned versions) make builds reproducible regardless of ranges.

## Tags and releases

```bash
git tag -a v2.8.0 -m "Saved carts, bKash retries"   # annotated tag (has author, date, message)
git push origin v2.8.0                               # tags are not pushed by default
git tag -l "v2.*"
git describe --tags                                  # e.g. v2.8.0-14-g3f2e1d0 (14 commits after the tag)
```

Prefer annotated (or signed: `-s`) tags for releases; lightweight tags are just pointers.

## Git hooks

Hooks are scripts Git runs at certain moments. Client-side hooks are not shared through the repo automatically, so teams use a manager.

| Hook | Typical use |
|---|---|
| `pre-commit` | format and lint staged files (fast!) |
| `commit-msg` | validate Conventional Commits |
| `pre-push` | run unit tests |

Managers: **pre-commit** (Python, language-agnostic), **Husky + lint-staged** (Node), **Lefthook** (Go, fast, any stack). Keep hooks fast (< a few seconds) and **also** enforce the same checks in CI, since hooks can be skipped with `--no-verify`.

```yaml
# .pre-commit-config.yaml
repos:
  - repo: https://github.com/astral-sh/ruff-pre-commit
    rev: v0.17.6
    hooks:
      - id: ruff
      - id: ruff-format
  - repo: https://github.com/gitleaks/gitleaks
    rev: v8.30.1
    hooks:
      - id: gitleaks          # block committed secrets locally
```

## Monorepo vs polyrepo

This hub is a monorepo: eight separate repositories were merged into one with their histories preserved.

| | Monorepo | Polyrepo |
|---|---|---|
| Atomic cross-project changes | ✅ one PR | ❌ coordinated PRs across repos |
| Shared tooling, CI, standards | ✅ once | duplicated |
| Discoverability | ✅ one place to search | scattered |
| CI cost | needs path filters / affected-only builds | naturally scoped |
| Access control | coarse (CODEOWNERS helps) | per repo |
| Tooling | Nx, Turborepo, Bazel, Gradle, uv/pnpm workspaces | standard |

## Code review culture checklist

- PRs small, described, with tests and screenshots for UI.
- Review within one working day; unblock first, polish later.
- Automate style (formatters, linters) so humans discuss design and correctness.
- Authors respond to every comment (fix, or explain and resolve).
- Celebrate good PRs; criticise code, not people.

## Exercises

1. Your team ships a mobile app every two weeks and must hot-fix the version in the stores while the next one is in progress. Which strategy and why?
2. Classify: `fix(auth): handle expired refresh token`, `feat(api)!: remove v1 endpoints`, `docs: add ADR for caching`. What version bump does each cause from `1.4.2`?

::: details Solutions
1. GitHub Flow on `main` plus short-lived **release branches** (`release/2026.12`) cut for each store submission; hotfixes are merged to main and cherry-picked to the release branch (or Git Flow if the team prefers its structure). Trunk-only does not fit because store builds must be reproducible and patchable.
2. `1.4.3` (patch), `2.0.0` (major), no release (docs only).
:::

## Interview questions

::: details Trunk-based development vs Git Flow?
Trunk-based: everyone integrates small changes into main at least daily, unfinished work hidden behind flags, continuous delivery. Git Flow: long-lived develop/main plus feature/release/hotfix branches for scheduled releases. Trunk-based reduces merge pain and lead time; Git Flow suits versioned products.
:::

::: details What are feature flags and why do they matter?
Runtime switches that enable code paths per user/percentage/environment. They separate deploy from release, enable gradual rollouts and instant kill switches, and let teams merge unfinished work safely.
:::

::: details Explain semantic versioning.
MAJOR.MINOR.PATCH: increment major for breaking changes, minor for backwards-compatible features, patch for backwards-compatible fixes.
:::

::: details What are Git hooks and their limitations?
Scripts triggered by Git events (pre-commit, commit-msg, pre-push). They are local and can be bypassed, so the same checks must run in CI.
:::
