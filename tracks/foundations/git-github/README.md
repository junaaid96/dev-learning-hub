# Git & GitHub

Git is the tool you will use every single working day, and most developers only know a dozen commands by rote. This track builds a **mental model** first (commits are snapshots, branches are pointers), so that rebasing, resolving conflicts and recovering from mistakes stop being scary.

Every chapter has a **self-checking lab script** in [`labs/`](labs) that creates a throwaway repository and walks through the scenario, so you can watch Git's behaviour instead of memorising it. CI runs all labs on every push.

```mermaid
gitGraph
  commit id: "init"
  commit id: "add API"
  branch feature/login
  checkout feature/login
  commit id: "login form"
  commit id: "validation"
  checkout main
  commit id: "hotfix"
  checkout feature/login
  merge main id: "sync main"
  checkout main
  merge feature/login id: "PR #42" tag: "v1.2.0"
```

## Chapters

| # | Chapter | You will learn | Lab |
|---|---|---|---|
| 1 | [How Git works](01-how-git-works.md) | snapshots, blobs/trees/commits, refs, HEAD, the three areas | `01_objects.sh` |
| 2 | [Everyday workflow](02-everyday-workflow.md) | config, staging, good commits, diff/log/blame, .gitignore, stash | |
| 3 | [Branching, merging & rebasing](03-branching-merging-rebasing.md) | fast-forward vs merge commits, conflicts, rebase, interactive rebase, cherry-pick | `02_merge_conflict.sh`, `03_rebase.sh` |
| 4 | [Undo & recover anything](04-undo-recover.md) | restore, reset (soft/mixed/hard), revert, reflog, bisect | `04_undo_recover.sh`, `05_bisect.sh` |
| 5 | [GitHub collaboration](05-github-collaboration.md) | remotes, forks, pull requests, code review, branch protection, Actions, security | |
| 6 | [Team workflows & conventions](06-team-workflows.md) | trunk-based vs GitHub Flow vs Git Flow, Conventional Commits, SemVer, releases, monorepos | |
| 7 | [Interview questions](07-interview-qa.md) | 30 questions with answers + scenario drills | |

## Run the labs

```bash
cd tracks/foundations/git-github
bash labs/run_all.sh          # every lab, self-checking
bash labs/03_rebase.sh        # just one
```

The labs use a temporary directory and ignore your global Git config, so they never touch your real repositories.

## Command cheat sheet

| Task | Command |
|---|---|
| Start / clone | `git init`, `git clone <url>` |
| What changed? | `git status`, `git diff`, `git diff --staged` |
| Save a snapshot | `git add -p` (pick hunks), `git commit` |
| History | `git log --oneline --graph --all`, `git log -p -- path`, `git blame -w path` |
| Branches | `git switch -c feature/x`, `git switch main`, `git branch -d x` |
| Integrate | `git merge feature/x`, `git rebase main`, `git cherry-pick <sha>` |
| Share | `git push -u origin feature/x`, `git pull --rebase`, `git fetch --prune` |
| Undo working changes | `git restore <file>`, `git restore --staged <file>` |
| Undo commits | `git revert <sha>` (public), `git reset --soft HEAD~1` (local) |
| Park work | `git stash push -m "wip"`, `git stash pop` |
| Recover | `git reflog`, `git branch rescue <sha>` |
| Find a bug | `git bisect start; git bisect bad; git bisect good <sha>` |
