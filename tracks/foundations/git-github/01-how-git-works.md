# 1. How Git works

If you understand four ideas, everything else in Git follows: **snapshots**, **content addressing**, **pointers**, and **the three areas**.

## Idea 1: commits are snapshots, not diffs

Each commit records the complete state of the project (as a tree of files), plus metadata and a link to its parent commit(s). Git *shows* you diffs by comparing two snapshots on the fly. Unchanged files are not copied again: they are reused by reference (idea 2).

```mermaid
flowchart LR
  C3["commit c3<br/>'Validate login'"] --> C2["commit c2<br/>'Add login'"] --> C1["commit c1<br/>'Initial'"]
  C3 -.-> T3[tree] --> B1["blob: app.js v2"]
  T3 --> B2["blob: README (same as c1)"]
```

## Idea 2: everything is content-addressed

Git is a key–value store. The key of every object is the SHA-1 hash of its content (SHA-256 repositories are supported since Git 2.29 and are planned to become the default in Git 3.0). Four object types:

| Object | Contains | Analogy |
|---|---|---|
| **blob** | file contents (no name!) | a file's bytes |
| **tree** | list of (mode, name, blob/tree id) | a directory listing |
| **commit** | tree id, parent id(s), author, committer, message | a labelled snapshot |
| **tag** (annotated) | object id, tagger, message, optional signature | a named, signed release |

Run [`labs/01_objects.sh`](labs/01_objects.sh) to see real objects:

```text
commit 5c1f…
    tree 8d3a…
    author Lab User <lab@example.com> 1764763200 +0600
    committer Lab User <lab@example.com> 1764763200 +0600

    Add hello
tree   8d3a…
    100644 blob 8d0e41234f24b6da002d962a26c2495ea16a425f	hello.txt
blob   8d0e41234f24b6da002d962a26c2495ea16a425f
    hello git
```

Consequences of content addressing:

- **Integrity:** change one byte anywhere in history and every hash after it changes. You cannot silently tamper with a commit.
- **Deduplication:** two identical files (or the same file in 1 000 commits) are one blob.
- **Commit ids depend on everything:** content, parent, author, *timestamp*. That is why rebasing (new parents) or amending (new content/time) produces **new commits with new ids**.

```bash
git cat-file -t HEAD          # commit
git cat-file -p HEAD          # pretty-print the commit object
git cat-file -p HEAD^{tree}   # the root tree
git hash-object README.md     # the blob id this file would get
```

## Idea 3: branches, tags and HEAD are just pointers

- A **branch** is a file in `.git/refs/heads/` containing one commit id. Committing on a branch moves the pointer forward. Creating a branch costs 41 bytes, so branch freely.
- A **tag** is a pointer that does not move (`v1.4.0`).
- **HEAD** is the pointer to "where you are": normally a *symbolic ref* to a branch (`ref: refs/heads/main`). If HEAD points directly to a commit you are in **detached HEAD** state: new commits belong to no branch and become unreachable when you switch away (the reflog can still save them).
- **Remote-tracking branches** (`origin/main`) are your local, read-only memory of where the remote's branches were at your last `fetch`.

```mermaid
flowchart LR
  HEAD((HEAD)) --> main[main]
  main --> C3((c3))
  feature[feature] --> C5((c5))
  originmain[origin/main] --> C2((c2))
  C5 --> C4((c4)) --> C2
  C3 --> C2 --> C1((c1))
  tag[v1.0] --> C1
```

## Idea 4: the three areas

```mermaid
flowchart LR
  WD["Working directory<br/>(your files)"] -- "git add" --> IDX["Staging area / index<br/>(the next commit)"]
  IDX -- "git commit" --> REPO["Repository<br/>(.git: commits)"]
  REPO -- "git switch / restore" --> WD
  IDX -- "git restore --staged" --> WD
```

| Area | What it is | Commands that read it |
|---|---|---|
| Working directory | normal files you edit | `git status`, `git diff` (vs index) |
| Index (staging area) | a proposed snapshot for the next commit | `git diff --staged` (vs HEAD) |
| Repository | committed history in `.git/` | `git log`, `git show` |

The index is what lets you commit **part** of your changes (`git add -p`), so one messy afternoon can become three clean, reviewable commits.

## What is inside `.git/`

```text
.git/
├── HEAD              # "ref: refs/heads/main"
├── config            # repo settings, remotes
├── objects/          # all blobs, trees, commits, tags (loose + packfiles)
├── refs/heads/       # local branches
├── refs/remotes/     # remote-tracking branches
├── refs/tags/        # tags
├── index             # the staging area (binary)
├── logs/             # the reflog: where every ref has been
└── hooks/            # client-side hook samples
```

## Distributed: every clone is a full repository

Your clone has the entire history. Commit, branch, diff, log and blame work offline and instantly. "Central" servers like GitHub are a team convention, not a technical requirement. `fetch` downloads objects you do not have; `push` uploads yours and asks the remote to move a branch pointer (refused if that would lose commits, unless forced).

## Common misconceptions

| Myth | Reality |
|---|---|
| "Git stores diffs." | It stores snapshots; packfiles delta-compress them for storage, but that is an implementation detail. |
| "Deleting a branch deletes its commits." | It deletes a pointer. Commits stay until garbage collection removes unreachable objects (after the reflog expires, 30–90 days by default). |
| "`git pull` is a download." | It is `git fetch` **plus** `git merge` (or rebase). Fetch is the safe download. |
| "Rebase edits commits." | Commits are immutable; rebase creates new commits and moves the branch pointer. |

## Exercises

1. In a scratch repo, create a commit, then run `find .git/objects -type f`. How many objects were created for a commit with one file in the root directory? Why?
2. Make two branches point at the same commit. How much disk space did the second branch cost?
3. Check out a commit by id, make a commit, then switch back to `main`. Where is that commit now and how do you keep it?

::: details Solutions
1. Three: one blob (the file), one tree (the root directory), one commit.
2. One small file in `.git/refs/heads/` containing a 40-hex-character id (plus newline), i.e. 41 bytes; packed refs can be even smaller.
3. It is unreachable from any branch (Git warns you when switching). It still exists and is listed in `git reflog`; save it with `git branch keep-it <sha>` before garbage collection removes it.
:::

## Interview questions

::: details What is the difference between Git and GitHub?
Git is a distributed version-control tool that runs locally. GitHub is a hosting service built around Git that adds collaboration features: pull requests, code review, issues, Actions CI/CD, security scanning and permissions.
:::

::: details What does a commit contain?
A pointer to a tree (full snapshot), zero or more parent commit ids, author and committer (name, email, timestamp) and a message. Its id is the hash of all of that.
:::

::: details What is HEAD? What is detached HEAD?
HEAD is the reference to the currently checked-out commit, usually via a branch name. Detached HEAD means HEAD points to a commit directly, so new commits are not on any branch.
:::

::: details Why does rebasing change commit hashes?
A commit's hash covers its parent id. Rebasing gives commits new parents, so Git must create new commits with new hashes; the old ones still exist until garbage-collected.
:::
