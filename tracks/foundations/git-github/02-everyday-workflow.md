# 2. Everyday workflow

## One-time setup

```bash
git config --global user.name  "Md. Junaidul Islam"
git config --global user.email "you@example.com"        # must match your GitHub email to link commits
git config --global init.defaultBranch main
git config --global pull.rebase true                    # pull = fetch + rebase (linear history)
git config --global rebase.autoStash true               # stash/unstash automatically around rebases
git config --global fetch.prune true                    # delete remote-tracking refs for deleted branches
git config --global push.autoSetupRemote true           # first `git push` sets upstream automatically
git config --global rerere.enabled true                 # remember conflict resolutions and reuse them
git config --global diff.algorithm histogram            # more readable diffs
git config --global merge.conflictStyle zdiff3          # show the common ancestor in conflicts

# useful aliases
git config --global alias.lg "log --oneline --graph --decorate --all"
git config --global alias.st "status -sb"
git config --global alias.undo "reset --soft HEAD~1"
```

Authenticate to GitHub with **SSH keys** (`ssh-keygen -t ed25519`) or the **GitHub CLI** (`gh auth login`, which configures HTTPS credentials). Passwords are not accepted for Git over HTTPS. You can also sign commits with your SSH key (`git config --global gpg.format ssh`) to get the "Verified" badge.

## The loop you will run hundreds of times a day

```mermaid
flowchart LR
  A[git switch -c feature/x] --> B[edit files]
  B --> C[git status / git diff]
  C --> D[git add -p]
  D --> E[git commit]
  E --> B
  E --> F[git push]
  F --> G[open pull request]
```

```bash
git switch main && git pull                 # start from the latest main
git switch -c feat/order-export             # one branch per change
# ... edit ...
git status -sb                              # what changed?
git diff                                    # unstaged changes
git add -p                                  # stage hunk by hunk (y/n/s(plit)/e(dit))
git diff --staged                           # review exactly what will be committed
git commit                                  # opens your editor for a proper message
git push                                    # first push creates origin/feat/order-export
```

## What makes a good commit

**Atomic:** one logical change per commit (a refactor and a feature are two commits). The build and tests pass at every commit, which keeps `git bisect` and `git revert` useful.

**Well described:** the diff shows *what* changed; the message explains *why*.

```text
feat(orders): export orders as CSV for accounting

Accounting downloads orders monthly and re-types them into their ERP.
Add GET /orders/export?month=2026-11 that streams CSV with the columns
their import template expects. Large months are streamed, not buffered.

Closes #128
```

| Rule | Why |
|---|---|
| Subject ≤ ~50–72 chars, imperative mood ("add", not "added") | reads like "If applied, this commit will *add CSV export*"; fits in `git log --oneline` and GitHub UIs |
| Blank line, then a body wrapped at ~72 | tools treat the first line as the title |
| Explain why and any trade-offs | future you will not remember |
| Reference issues (`Closes #128`) | GitHub links and auto-closes them |
| Conventional Commits prefix (`feat:`, `fix:`) if the team uses it | enables changelogs and automatic versioning (chapter 6) |

Bad messages you will see in the wild: `fix`, `wip`, `changes`, `asdf`, `final final v2`. Squash them before merging (chapter 3).

## Looking at history

```bash
git log --oneline --graph --all            # the shape of history
git log -p -- src/orders/                  # patches touching a path
git log -S "calculateTax" --oneline        # "pickaxe": commits that added/removed this string
git log --author="Junaid" --since="2 weeks ago"
git show a1b2c3d                           # one commit with its diff
git show HEAD~2:src/app.py                 # a file as it was two commits ago
git blame -w -C src/orders/service.py      # who last changed each line (-w ignore whitespace, -C detect moves)
git diff main...feature                    # what feature changed since it branched (three dots)
git shortlog -sn                           # commits per author
```

Revision syntax: `HEAD~1` (first parent, one back), `HEAD~3`, `HEAD^2` (second parent of a merge), `main..feature` (commits in feature not in main), `@{upstream}` / `@{u}` (the tracking branch), `main@{yesterday}` (reflog-based).

## .gitignore

```gitignore
# dependencies and build output
node_modules/
target/
dist/
__pycache__/
*.pyc

# environment and secrets: never commit these
.env
.env.*
!.env.example

# editor / OS noise
.idea/
.vscode/*
!.vscode/extensions.json
.DS_Store
```

- Patterns apply relative to the `.gitignore` location; `/build` anchors to that directory; `build/` matches directories only; `!` re-includes.
- `.gitignore` does not affect files that are **already tracked**: run `git rm --cached file` first.
- Personal ignores (your editor) go in `~/.config/git/ignore`, not the project file.
- `git check-ignore -v path` explains which rule ignores a file.

::: danger Committed a secret?
Removing it in a new commit is **not enough**: it is still in history and in every clone. Rotate (revoke) the secret immediately, then rewrite history with `git filter-repo` if needed. Enable GitHub **push protection** for secret scanning so it is blocked before it lands.
:::

## Stash: park unfinished work

```bash
git stash push -m "half-done refactor"     # save tracked changes and clean the working tree
git stash push -u -m "with new files"      # include untracked files
git stash list
git stash show -p stash@{1}
git stash pop                              # re-apply the latest and drop it (apply keeps it)
git stash branch rescue-branch stash@{0}   # turn a stash into a branch when pop conflicts
```

For longer interruptions, prefer a WIP commit on a branch or a second working tree:

```bash
git worktree add ../hotfix main            # a second checkout of the same repo in another folder
cd ../hotfix && git switch -c fix/payment-timeout
```

## Large files and big repositories

| Problem | Tool |
|---|---|
| Large binaries (videos, datasets, design files) | **Git LFS**: stores pointers in Git, content on an LFS server |
| Huge monorepo, slow clone | `git clone --filter=blob:none` (partial clone), `git sparse-checkout set apps/web` |
| Very long history you don't need (CI) | `git clone --depth=1` (shallow) |

## Exercises

1. You changed three things in one file: a bug fix, a rename and a debug `print`. Commit only the bug fix.
2. Find the commit that introduced the string `TODO: remove before release` in a repo.
3. You accidentally committed `.env`. It has not been pushed. Remove it from the commit and make sure it is never committed again.

::: details Solutions
1. `git add -p file`, answer `y` for the fix hunk, `n` for the others (use `s` to split, `e` to edit a hunk), then `git commit`. Use `git restore -p file` to throw away the debug print.
2. `git log -S "TODO: remove before release" --oneline` (add `-p` to see the diff).
3. `git rm --cached .env`, add `.env` to `.gitignore`, then `git commit --amend` (the commit is local, so amending is safe). If it had been pushed: rotate the secrets first.
:::

## Interview questions

::: details What is the staging area for?
It holds the exact snapshot of the next commit, letting you build focused commits from a subset of your changes (`git add -p`) and review them (`git diff --staged`) before committing.
:::

::: details git fetch vs git pull?
`fetch` downloads new objects and updates remote-tracking branches without touching your work. `pull` runs fetch and then merges (or rebases) the upstream branch into your current branch.
:::

::: details How do you write a good commit message?
A short imperative subject (≤ ~72 chars), a blank line, then a body explaining why the change was made and any trade-offs, with issue references. One logical change per commit.
:::

::: details How do you stop tracking a file that is already committed?
`git rm --cached <file>`, add it to `.gitignore`, commit. If it contained secrets, rotate them and consider rewriting history.
:::
