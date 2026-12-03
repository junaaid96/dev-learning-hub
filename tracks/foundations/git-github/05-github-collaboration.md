# 5. GitHub collaboration

## Remotes

```bash
git remote -v                                    # list remotes
git remote add origin git@github.com:you/app.git
git remote add upstream git@github.com:org/app.git   # the original repo, when you work on a fork
git fetch upstream && git rebase upstream/main       # sync your fork's branch
git push -u origin feat/x                            # publish and track
git push origin --delete feat/x                      # delete a remote branch
```

| Model | Who pushes where | Used by |
|---|---|---|
| **Shared repository** | everyone pushes branches to one repo, merges via PRs | companies, small teams |
| **Fork & pull** | contributors push to their fork and open PRs to the upstream repo | open source |

## The pull request lifecycle

```mermaid
sequenceDiagram
  participant Dev
  participant GH as GitHub
  participant CI as Actions CI
  participant Rev as Reviewer
  Dev->>GH: push branch, open PR (template, linked issue)
  GH->>CI: run checks (lint, test, build, security)
  CI-->>GH: ✅ / ❌ status checks
  GH->>Rev: request review (CODEOWNERS)
  Rev-->>Dev: comments / suggestions / approve
  Dev->>GH: push fixes (CI re-runs)
  GH->>GH: merge queue re-tests on latest main
  GH-->>Dev: merged, branch auto-deleted, issue closed
```

### Writing a PR reviewers love

```markdown
## What
Add CSV export for monthly orders (GET /orders/export?month=YYYY-MM).

## Why
Accounting re-types orders into their ERP every month (#128).

## How
- Streams rows with a cursor, so memory stays flat for large months.
- Columns match the ERP import template (see docs/export-format.md).

## Testing
- Unit tests for the CSV formatter (quotes, commas, unicode names).
- Integration test with Testcontainers PostgreSQL: 10k orders in 1.2 s.

## Screenshots / notes
N/A (API only). Feature-flagged as `orders.csvExport`.
```

Keep PRs **small** (ideally under ~400 changed lines). Review quality collapses on large diffs, and small PRs merge faster with fewer conflicts. Split big work into a stack of PRs, or merge behind a feature flag.

### Reviewing well

| Do | Avoid |
|---|---|
| Review the design and behaviour first, style last (let linters do style) | bikeshedding names while missing a bug |
| Ask questions ("What happens if `month` is empty?") | commands without reasons |
| Use **suggestions** (```` ```suggestion ````) for small fixes | rewriting their PR in comments |
| Label severity: *blocking*, *nit*, *question* | leaving everything ambiguous |
| Approve when it is good enough and safe; follow-ups can be issues | holding PRs for perfection |
| Check tests, edge cases, security, migrations, observability | rubber-stamping with "LGTM" |

### Merge strategies on GitHub

| Button | Result on main | Choose when |
|---|---|---|
| **Create a merge commit** | all PR commits + a merge commit | you value full history; commits are clean |
| **Squash and merge** | one commit per PR | most teams: clean `main`, messy WIP commits disappear |
| **Rebase and merge** | PR commits replayed linearly, no merge commit | commits are curated and each is meaningful |

## Protecting main: rulesets and branch protection

Configure under **Settings → Rules → Rulesets** (the newer, more flexible replacement for classic branch protection rules):

- Require a pull request before merging, with **1–2 approvals** and **code owner review**
- Require **status checks** to pass (CI jobs) and branches to be up to date, or use a **merge queue**
- Require **conversation resolution**, **signed commits**, **linear history** (if squash/rebase only)
- Block force pushes and deletions
- Restrict who can bypass (admins should not routinely bypass)

`CODEOWNERS` routes reviews automatically:

```text
# .github/CODEOWNERS
*                    @junaaid96
/tracks/backend/     @backend-team
/website/            @docs-team
*.sql                @dba-team
```

## GitHub Actions in five minutes

A workflow is YAML in `.github/workflows/`. **Events** trigger **jobs**, which run **steps** on **runners**.

```yaml
name: CI
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read            # least privilege for the GITHUB_TOKEN
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true  # a new push cancels the outdated run
jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node: [22, 24]
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: ${{ matrix.node }}
          cache: npm
      - run: npm ci
      - run: npm test
```

This repository's own [CI workflow](https://github.com/junaaid96/dev-learning-hub/blob/main/.github/workflows/ci.yml) uses path filters so each track's tests run only when that track changes. The [Docker & CI/CD track](../../devops/docker-cicd/04-github-actions-ci.md) goes much deeper (caching, environments, OIDC deploys, reusable workflows).

## Issues, projects and releases

- **Issues** with templates (bug report / feature request), labels (`bug`, `good first issue`, `priority:high`) and **sub-issues** for breaking work down.
- **Projects** boards/tables with custom fields (status, iteration, estimate) and automation.
- **Releases** attach notes and binaries to a tag; "Generate release notes" builds them from merged PRs and labels.
- **Discussions** for Q&A that is not a bug.

## Security features (turn them on)

| Feature | What it does |
|---|---|
| **Dependabot alerts / security updates** | flags vulnerable dependencies and opens fix PRs |
| **Dependabot version updates** (`.github/dependabot.yml`) | regular upgrade PRs; group them to reduce noise |
| **Secret scanning + push protection** | blocks pushes containing API keys and tokens |
| **Code scanning (CodeQL)** | static analysis for injection, XSS, etc. on every PR |
| **Private vulnerability reporting** + `SECURITY.md` | a safe channel for researchers |
| **Signed commits / tags**, **artifact attestations** | prove who built what (supply-chain security) |

## The GitHub CLI

```bash
gh auth login
gh repo create my-app --public --source=. --push
gh pr create --fill --draft           # PR from the current branch
gh pr checkout 42                     # test a colleague's PR locally
gh pr view --web
gh pr merge 42 --squash --delete-branch
gh run watch                          # follow the latest Actions run
gh issue create -t "Bug: export fails for empty month" -l bug
gh release create v1.2.0 --generate-notes
```

## Exercises

1. Write a `CODEOWNERS` file where `@alice` owns `/api/`, `@bob` owns all `*.tsx` files and `@infra` owns `.github/`.
2. Your fork is 30 commits behind upstream and your PR branch conflicts. List the commands to fix it.
3. Design a ruleset for `main` in a 6-person team that deploys on every merge.

::: details Solutions
1.
```text
/api/        @alice
*.tsx        @bob
/.github/    @infra
```
(Later lines take precedence when patterns overlap.)

2. `git remote add upstream <url>` (once) → `git fetch upstream` → `git switch my-branch` → `git rebase upstream/main` (resolve, `git rebase --continue`) → `git push --force-with-lease`.

3. Require PRs with 1 approval + code owners, required CI checks (lint, unit, integration, build, CodeQL), merge queue (so each merge is tested against the latest main), squash merges only, linear history, conversation resolution, no force pushes/deletions, no bypass except an emergency break-glass team, and automatic branch deletion after merge.
:::

## Interview questions

::: details What is a pull request?
A request to merge one branch into another on a hosting platform, bundling the diff, discussion, review approvals and CI status checks. It is the main quality gate in most teams.
:::

::: details Fork vs clone vs branch?
A clone is a local copy of a repository. A branch is a pointer inside a repository. A fork is a server-side copy of someone else's repository under your account, used to contribute when you lack push access.
:::

::: details Squash merge vs merge commit vs rebase merge?
Squash: one commit per PR (clean history, loses individual commits). Merge commit: keeps all commits plus a merge commit (full history). Rebase merge: replays commits linearly without a merge commit.
:::

::: details How do you keep main always deployable?
Protected branch with required PR reviews and CI checks, a merge queue, small PRs, feature flags for unfinished work, automatic deploy with rollback, and post-deploy monitoring.
:::

::: details What is a merge queue?
A GitHub feature that tests each PR merged together with the PRs ahead of it on top of the latest main before actually merging, preventing "green PR, red main" races in busy repos.
:::
