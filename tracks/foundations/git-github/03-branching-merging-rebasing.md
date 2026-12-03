# 3. Branching, merging & rebasing

Branches let you work on several things in isolation. Sooner or later you combine them, and Git offers two philosophies: **merge** (preserve history as it happened) and **rebase** (rewrite it as if it happened in sequence).

## Fast-forward vs three-way merge

**Fast-forward:** `main` has not moved since you branched, so Git just slides the pointer forward. No new commit.

```mermaid
flowchart LR
  A((A)) --> B((B)) --> C((C)) --> D((D))
  M["main (before)"] -.-> B
  M2["main (after) = feature"] -.-> D
```

**Three-way merge:** both branches have new commits. Git finds the **merge base** (common ancestor), compares both tips to it, and creates a **merge commit** with two parents.

```mermaid
gitGraph
  commit id: "A"
  commit id: "B"
  branch feature
  commit id: "C"
  commit id: "D"
  checkout main
  commit id: "E"
  merge feature id: "M (parents E, D)"
```

```bash
git switch main
git merge feature            # fast-forward if possible, otherwise a merge commit
git merge --no-ff feature    # always create a merge commit (keeps "this was a feature" visible)
git merge --ff-only feature  # refuse unless fast-forward is possible (safe for pulls)
git merge --squash feature   # stage all of feature's changes as ONE new commit (no merge link)
```

## Merge conflicts

A conflict happens when both sides changed **the same lines** (or one side deleted a file the other modified) relative to the merge base. Git stops and asks you to decide. Run [`labs/02_merge_conflict.sh`](labs/02_merge_conflict.sh):

```text
<<<<<<< HEAD
price=120
||||||| base          ← shown with merge.conflictStyle=zdiff3: the original
price=100
=======
price=90
>>>>>>> discount
```

The common-ancestor section (`|||||||`) tells you *what each side changed*: main raised the price 100 → 120, the branch discounted 100 → 90. Without the base you are guessing.

Resolving step by step:

```bash
git status                       # lists "both modified" files
# edit the file: keep one side, both, or write something new; delete all markers
git add price.txt                # mark as resolved
git commit                       # completes the merge (or: git rebase --continue / git cherry-pick --continue)

git merge --abort                # bail out and return to the pre-merge state
git checkout --ours  path        # take our version entirely (during merge: HEAD)
git checkout --theirs path       # take theirs entirely
git mergetool                    # open a 3-way merge tool (VS Code, IntelliJ, meld)
```

::: warning ours/theirs flip during a rebase
During a rebase, Git replays *your* commits on top of the target, so `--ours` is the branch you are rebasing **onto** (e.g. main) and `--theirs` is your commit being replayed. Read the conflict labels instead of trusting the words.
:::

How to get fewer conflicts: small, short-lived branches; merge/rebase main into your branch often; agree on formatters (Prettier, Spotless, Black) so whitespace never conflicts; avoid mass reformatting mixed with real changes.

## Rebase

`git rebase main` takes the commits on your branch that are not on main, and **replays them one by one on top of main's tip**, producing new commits.

```mermaid
flowchart LR
  subgraph Before
    A1((A)) --> B1((B)) --> E1((E main))
    B1 --> C1((C)) --> D1((D feature))
  end
  subgraph After["After git rebase main"]
    A2((A)) --> B2((B)) --> E2((E main)) --> C2((C′)) --> D2((D′ feature))
  end
```

From [`labs/03_rebase.sh`](labs/03_rebase.sh):

```text
Before:                        After rebase:
* 1d383f6 Validate login       * 336bdfa Validate login
* 67d17b2 Add login form       * 231bf6e Add login form
| * 0d510b7 Add docs           * 0d510b7 Add docs
|/                             * bd0e797 Initial
* bd0e797 Initial
```

Note the new ids (`336bdfa` ≠ `1d383f6`): same changes, new commits.

### Merge vs rebase

| | Merge | Rebase |
|---|---|---|
| History | true, branching graph | linear, as if written in sequence |
| Rewrites commits? | no | yes (new ids) |
| Safe on shared branches? | yes | **no**: never rebase commits others have based work on |
| Conflicts | resolved once, in the merge commit | resolved per replayed commit (`rerere` helps) |
| `git bisect` / reading `log` | harder with many merge commits | easy |
| Typical use | integrating a PR into main | updating your own feature branch with main; cleaning up before a PR |

**The golden rule:** rebase *your own, unpushed or unshared* work; merge shared history. If you must rebase a branch you already pushed (your own PR branch), push with `git push --force-with-lease`, which refuses if someone else pushed in the meantime (plain `--force` would silently delete their commits).

### Interactive rebase: rewrite your branch before review

```bash
git rebase -i main          # or HEAD~5
```

```text
pick   231bf6e Add login form
fixup  9a8b7c6 fix typo            # melt into the previous commit, discard message
reword 336bdfa Validate login      # change the message
squash 4d5e6f7 more validation     # melt in, combine messages
drop   7f8e9d0 debug logging       # delete the commit
edit   1a2b3c4 Add rate limiter    # stop here so you can split or amend it
```

Autosquash workflow (the lab automates it):

```bash
git commit --fixup 231bf6e         # creates "fixup! Add login form"
git rebase -i --autosquash main    # the fixup is moved and marked automatically
```

## Cherry-pick

Copy one commit onto your current branch (new id, same change). Classic use: back-port a hotfix to a release branch.

```bash
git switch release/1.4
git cherry-pick -x a1b2c3d     # -x appends "(cherry picked from commit a1b2c3d)"
git cherry-pick main~3..main   # a range
```

Overusing cherry-pick between long-lived branches creates duplicate commits and confusing conflicts; prefer merging the fix forward.

## Branch naming

| Prefix | Example |
|---|---|
| `feat/` or `feature/` | `feat/order-csv-export` |
| `fix/` | `fix/payment-timeout-128` |
| `chore/`, `docs/`, `refactor/`, `test/` | `chore/upgrade-spring-boot-4.1` |
| `release/`, `hotfix/` (Git Flow) | `release/2.3.0` |

Lowercase, hyphens, include the ticket number if your team uses a tracker.

## Real-world scenarios

**"My PR is 40 commits behind main and has conflicts."**

```bash
git fetch origin
git rebase origin/main        # resolve conflicts commit by commit, git rebase --continue
# or, if the branch is shared with teammates: git merge origin/main
git push --force-with-lease
```

**"I committed to main by mistake (not pushed)."**

```bash
git branch feat/oops          # keep the commits on a new branch
git reset --hard origin/main  # move main back
git switch feat/oops
```

**"I need one commit from a colleague's unmerged branch."**

```bash
git fetch origin
git cherry-pick origin/feat/shared-util~2
```

## Exercises

1. Run `labs/02_merge_conflict.sh` and modify it so the resolution keeps both prices as `price=120` and `discount=10%`.
2. Explain why `git pull` on a branch where you and a colleague both committed can create a merge commit, and how to avoid it.
3. You squash-merged a PR on GitHub. Why does `git branch -d feature` then refuse to delete your local branch?

::: details Solutions
1. Replace the resolution line with `printf 'price=120\ndiscount=10%%\n' > price.txt` before `git add`.
2. Both branches have new commits, so `pull` (fetch + merge) performs a three-way merge. Use `git pull --rebase` (or `pull.rebase=true`) to replay your local commits on top of the remote instead.
3. A squash merge creates a brand-new commit on main; your branch's commits are not ancestors of main, so Git thinks they are unmerged. Use `git branch -D feature` after confirming the PR merged (or `git fetch --prune` + a cleanup script).
:::

## Interview questions

::: details Merge vs rebase: when do you use each?
Rebase to keep your own local/feature branch up to date and tidy before review (linear history). Merge to integrate shared branches, since it does not rewrite published commits. Never rebase commits others depend on.
:::

::: details What is a fast-forward merge?
When the target branch has no commits that the source lacks, Git just moves the target pointer forward to the source tip; no merge commit is created.
:::

::: details How do you resolve a merge conflict?
Open the conflicted files, understand both changes (zdiff3 shows the base), edit to the correct result, remove the markers, run tests, `git add` the files and `git commit` (or `--continue`). Abort with `git merge --abort` if needed.
:::

::: details What does --force-with-lease do?
Force-pushes only if the remote branch still points where your local remote-tracking ref says it does, so you don't overwrite commits someone else pushed since your last fetch.
:::

::: details What is cherry-pick and when is it useful?
Applying the change from a specific commit onto the current branch as a new commit. Useful for back-porting fixes to release branches or rescuing a commit from an abandoned branch.
:::
