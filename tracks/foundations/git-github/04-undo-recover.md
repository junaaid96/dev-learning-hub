# 4. Undo & recover anything

The most reassuring fact about Git: **once something is committed, it is almost impossible to lose**. Even after `reset --hard` or deleting a branch, the commits remain in the object database and the **reflog** remembers where they were. Uncommitted work, however, *can* be lost, so commit (or stash) early.

## Which undo command?

```mermaid
flowchart TD
  Q{What do you want to undo?} --> W[Edits in the working tree]
  Q --> S[Something I staged]
  Q --> L["My last local commit(s)"]
  Q --> P["A commit already pushed/shared"]
  Q --> X["A reset / deleted branch / bad rebase"]
  W --> W1["git restore #lt;file#gt;<br/>(or git restore -p)"]
  S --> S1["git restore --staged #lt;file#gt;"]
  L --> L1["git commit --amend (last only)<br/>git reset --soft / --mixed HEAD~n"]
  P --> P1["git revert #lt;sha#gt;<br/>(new commit, history intact)"]
  X --> X1["git reflog → git reset --hard #lt;sha#gt;<br/>or git branch rescue #lt;sha#gt;"]
```

## restore: files, not commits

```bash
git restore app.py                 # discard unstaged edits (irreversible for those edits!)
git restore -p app.py              # discard hunk by hunk
git restore --staged app.py        # unstage, keep the edits
git restore --source=HEAD~3 app.py # bring back the version from 3 commits ago
git clean -nd                      # preview deleting untracked files/dirs; -fd to actually delete
```

(`git restore` and `git switch` replaced the overloaded `git checkout` in Git 2.23. `checkout` still works.)

## amend: fix the last commit

```bash
git add forgotten_file.py
git commit --amend --no-edit       # add to the last commit, keep its message
git commit --amend -m "Better message"
```

Amending creates a new commit. Only amend commits you have not pushed (or push your own branch with `--force-with-lease`).

## reset: move the branch pointer

`git reset <target>` moves the current branch to `<target>`. The mode decides what happens to the index and working tree:

| Mode | Branch pointer | Index (staging) | Working tree | Use for |
|---|---|---|---|---|
| `--soft` | moved | unchanged (changes stay staged) | unchanged | re-do the last commits as one ("squash my last 3") |
| `--mixed` (default) | moved | reset to target (changes unstaged) | unchanged | un-commit and re-stage selectively |
| `--hard` | moved | reset | **reset** (uncommitted edits are lost) | throw away local commits and edits |

```bash
git reset --soft HEAD~3 && git commit -m "feat: add login"   # squash last 3 commits
git reset HEAD~1                                             # undo last commit, keep changes unstaged
git reset --hard origin/main                                 # make my branch identical to the remote
```

## revert: undo a public commit safely

`git revert <sha>` creates a **new commit that applies the inverse** of `<sha>`. History is not rewritten, so it is safe on shared branches like `main`.

```bash
git revert a1b2c3d                 # undo one commit
git revert --no-commit a1b..f6e    # undo a range as one commit
git revert -m 1 <merge-sha>        # undo a whole merged PR (-m 1: keep the main-line parent)
```

::: warning Reverting a merge, then merging the branch again
After `git revert -m 1 <merge>`, Git considers the branch's commits already merged. If you later fix the branch and merge again, only the new commits come in. Revert the revert first (`git revert <revert-sha>`) to bring the original changes back.
:::

## reflog: the safety net

Every time a ref (HEAD or a branch) moves, Git logs it locally in the **reflog**. Entries expire after 90 days (30 days for unreachable commits) by default.

```text
$ git reflog
3f2e1d0 HEAD@{0}: reset: moving to HEAD~2
9c8b7a6 HEAD@{1}: revert: Revert "Three"
5d4c3b2 HEAD@{2}: commit: Three
...
$ git reset --hard HEAD@{1}         # back to before the reset
```

From [`labs/04_undo_recover.sh`](labs/04_undo_recover.sh):

```text
▶ Hard reset away two commits, then recover them from the reflog
  ✔ now at commit 'Two'
  ✔ the revert commit is back
▶ Recover a deleted branch
  ✔ branch restored at the same commit
```

Recover a botched rebase: find the entry just before `rebase (start)` in `git reflog` and `git reset --hard` to it, or use `ORIG_HEAD`, which Git sets before rebases, merges and resets.

```bash
git reset --hard ORIG_HEAD          # undo the last rebase/merge/reset
git branch rescue HEAD@{5}          # or keep the old state on a new branch
git fsck --lost-found               # last resort: find dangling commits/blobs (even stashes you dropped)
```

## bisect: find the commit that broke it

Binary search over history: mark a known-bad and a known-good commit; Git checks out the midpoint; you say good or bad; repeat. 1 000 commits need about 10 steps (log₂ 1000 ≈ 10).

```bash
git bisect start
git bisect bad                     # current commit is broken
git bisect good v2.3.0             # this release worked
# Git checks out a midpoint: test it, then
git bisect good                    # or: git bisect bad / git bisect skip (can't test this one)
# ... until "abc123 is the first bad commit"
git bisect reset                   # return to where you started
```

Fully automatic with a test script that exits 0 for good and 1–127 (except 125 = skip) for bad:

```bash
git bisect start HEAD v2.3.0
git bisect run npm test -- price.spec.ts
```

[`labs/05_bisect.sh`](labs/05_bisect.sh) builds 32 commits with a bug introduced in commit 23 and finds it automatically:

```text
▶ 32 commits; somewhere the value stopped being even
    first bad commit: Change 23
  ✔ bisect found 'Change 23' in ~5 steps instead of 32
```

Bisect works best when every commit builds and passes tests: another reason for atomic commits.

## Rewriting history at scale

| Need | Tool |
|---|---|
| Remove a leaked secret or huge file from all history | `git filter-repo --path secrets.env --invert-paths` (the maintained replacement for `filter-branch` and BFG) |
| Move a project into a subdirectory (this hub did it for 8 repos!) | `git filter-repo --to-subdirectory-filter tracks/x` then merge with `--allow-unrelated-histories` |
| Change author email on old commits | `git filter-repo --mailmap mailmap.txt` |

After rewriting shared history, every collaborator must re-clone or hard-reset, and you must force-push. Coordinate first.

## Exercises

1. You ran `git reset --hard HEAD~3` and realised two of those commits were important. Recover them.
2. A bad commit was merged to `main` three days ago and other commits came after it. Undo it without disrupting your team.
3. You ran `git stash drop` on the wrong stash. Can you get it back?

::: details Solutions
1. `git reflog`, find the entry before the reset (e.g. `HEAD@{1}`), then `git reset --hard HEAD@{1}`; or `git cherry-pick` just the two commits onto the current branch.
2. `git revert <sha>` on main (via a PR), which adds an inverse commit without rewriting history.
3. Usually yes: `git fsck --unreachable | grep commit` lists dangling commits; stashes are commits, so inspect candidates with `git show <sha>` and `git stash apply <sha>`.
:::

## Interview questions

::: details git reset vs git revert?
reset moves the branch pointer (rewriting history) and optionally the index/working tree; use it for local, unshared commits. revert creates a new commit that undoes a previous one; use it for shared history.
:::

::: details soft vs mixed vs hard reset?
All move the branch. soft keeps changes staged; mixed (default) keeps them in the working tree but unstaged; hard discards them from the index and working tree.
:::

::: details What is the reflog?
A local log of every position HEAD and each branch have pointed to. It lets you recover commits "lost" by resets, rebases or deleted branches until the entries expire.
:::

::: details How does git bisect work?
It binary-searches the commit range between a known good and a known bad commit, checking out midpoints for you to test (or running a script), so finding the culprit takes O(log n) steps.
:::

::: details How do you remove a secret that was pushed?
Rotate/revoke it immediately (assume it is compromised). Then optionally purge it from history with git filter-repo, force-push, ask collaborators to re-clone, and contact the host to clear cached views. Enable secret scanning push protection to prevent repeats.
:::
