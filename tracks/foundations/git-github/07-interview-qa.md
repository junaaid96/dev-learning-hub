# 7. Interview questions & scenarios

## Fundamentals

::: details 1. What is version control and why use Git?
A system that records changes to files over time so you can review history, collaborate, branch, and restore earlier states. Git is distributed (full history locally, fast, offline), has cheap branching, strong integrity via hashing and is the industry standard.
:::

::: details 2. What are the three states/areas of a file in Git?
Modified in the working directory, staged in the index, committed in the repository.
:::

::: details 3. What is a commit hash and how is it computed?
A SHA-1 (or SHA-256) hash of the commit object: tree id, parent ids, author/committer with timestamps and the message. Any change produces a different hash.
:::

::: details 4. What is the difference between a branch and a tag?
Both are refs to commits. A branch moves forward as you commit; a tag stays fixed (annotated tags also store tagger, date, message and an optional signature).
:::

::: details 5. What does git clone do?
Copies the whole repository (all objects and refs), creates remote-tracking branches under `origin/`, and checks out the default branch.
:::

::: details 6. What is origin?
The default name for the remote you cloned from. It is just a name; you can rename it or add others (e.g. `upstream`).
:::

::: details 7. git fetch vs git pull vs git push?
fetch downloads new commits and updates remote-tracking refs. pull = fetch + merge/rebase into the current branch. push uploads local commits and updates the remote branch (refused if not a fast-forward unless forced).
:::

::: details 8. What is a detached HEAD?
HEAD points directly at a commit instead of a branch; new commits are not on any branch and can be lost when you switch (recover via reflog or create a branch).
:::

::: details 9. How does .gitignore work?
Lists patterns of untracked files Git should ignore. It does not affect already-tracked files (use `git rm --cached`).
:::

::: details 10. What is git stash?
Saves uncommitted changes onto a stack and cleans the working tree, so you can switch context and re-apply them later with `stash pop`/`apply`.
:::

## Branching & integration

::: details 11. Merge vs rebase?
Merge combines histories with a merge commit (non-destructive). Rebase replays commits onto a new base for a linear history (rewrites commits). Rebase only unshared work.
:::

::: details 12. What is a fast-forward merge?
When the target has no new commits, the branch pointer just moves forward; no merge commit.
:::

::: details 13. What causes merge conflicts?
Both branches changed the same lines (or one modified and the other deleted a file) relative to their merge base.
:::

::: details 14. What is interactive rebase used for?
Rewriting local history: squashing, reordering, rewording, editing, splitting or dropping commits before sharing.
:::

::: details 15. What is cherry-pick?
Applying a specific commit's changes onto the current branch as a new commit.
:::

::: details 16. What does git merge --squash do?
Stages the combined changes of a branch as a single set of changes to commit, without recording a merge relationship.
:::

::: details 17. What is the merge base?
The best common ancestor of two commits; Git compares both tips against it in a three-way merge (`git merge-base a b`).
:::

## Undo & recovery

::: details 18. reset vs revert vs restore?
restore changes files (working tree/index). reset moves the branch pointer (soft/mixed/hard). revert adds a new commit undoing an old one (safe for shared history).
:::

::: details 19. How do you undo the last commit but keep the changes?
`git reset --soft HEAD~1` (staged) or `git reset HEAD~1` (unstaged).
:::

::: details 20. How do you recover a deleted branch?
Find its last commit in `git reflog` (or the "Deleted branch x (was abc123)" message) and `git branch x abc123`.
:::

::: details 21. How do you find which commit introduced a bug?
`git bisect` with good/bad marks or `git bisect run <test>`; `git log -S` / `git blame` for narrower questions.
:::

::: details 22. How do you change the message of an older commit?
`git rebase -i <commit>^`, mark it `reword`. If already pushed to a shared branch, don't, unless the team agrees to a force push.
:::

## Collaboration & process

::: details 23. What is a pull request and what makes a good one?
A proposal to merge a branch with review and CI. Good PRs are small, focused, well described (what/why/how/testing), have tests and pass CI.
:::

::: details 24. What is --force-with-lease?
A safer force push that fails if the remote branch moved since your last fetch.
:::

::: details 25. Trunk-based vs Git Flow vs GitHub Flow?
Trunk: tiny branches merged to main daily, flags for unfinished work. GitHub Flow: feature branch → PR → main → deploy. Git Flow: develop/main plus feature/release/hotfix branches for scheduled releases.
:::

::: details 26. What are CODEOWNERS?
A file mapping paths to owners who are automatically requested for review, and whose approval can be required by branch rules.
:::

::: details 27. How would you set up branch protection?
Require PRs, approvals, code-owner review, passing status checks, up-to-date branches or a merge queue, conversation resolution, signed commits optionally; block force pushes and deletions.
:::

::: details 28. What is Conventional Commits and why use it?
A commit message convention (`type(scope): description`, `!`/`BREAKING CHANGE` for majors) that makes history readable and enables automatic SemVer releases and changelogs.
:::

::: details 29. How do you handle large binary files?
Git LFS (pointers in Git, content on an LFS server); avoid committing build artefacts; consider partial clones and sparse checkout for huge repos.
:::

::: details 30. Monorepo vs polyrepo?
Monorepo: atomic cross-project changes, shared tooling, needs scoped CI and ownership rules. Polyrepo: independent lifecycles and permissions, harder cross-repo changes.
:::

## Scenario drills

**S1. "I pushed a commit with an API key to a public repo 10 minutes ago."**

::: details What do you do?
1. Revoke/rotate the key immediately (bots scrape GitHub within minutes). 2. Check the provider's logs for abuse. 3. Remove it from the code and history (`git filter-repo`), force-push, ask collaborators to re-clone. 4. Enable secret scanning push protection and a pre-commit secret scanner (gitleaks).
:::

**S2. "main is broken after someone's merge and we deploy in an hour."**

::: details What do you do?
Revert the offending merge via a PR (`git revert -m 1 <merge-sha>`), let CI pass, deploy. Then fix forward on a branch, and investigate why CI did not catch it (missing test? no merge queue?).
:::

**S3. "My feature branch has 25 messy commits and the reviewer asks for a clean history."**

::: details What do you do?
`git fetch && git rebase -i origin/main`, squash/fixup into a few logical commits with good messages, run tests, `git push --force-with-lease`. Or agree to squash-merge.
:::

**S4. "Two developers keep conflicting in the same file every day."**

::: details What do you do?
Smaller, shorter-lived branches; integrate main daily; split the file by responsibility (often a sign it does too much); agree on formatting tooling; communicate who works on what; consider pairing.
:::

**S5. "I need to work on a hotfix but I'm in the middle of a big change."**

::: details What do you do?
`git stash push -u -m wip` (or a WIP commit) and switch, or better `git worktree add ../hotfix main` to get a second checkout without touching the current one.
:::
