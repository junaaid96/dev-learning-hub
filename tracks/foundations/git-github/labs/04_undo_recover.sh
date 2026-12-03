#!/usr/bin/env bash
# Lab 4: undo safely (restore, revert, reset) and recover "lost" commits with the reflog.
source "$(dirname "$0")/lib.sh"
new_repo
commit_file notes.txt "one" "One"
commit_file notes.txt "two" "Two"
commit_file notes.txt "three" "Three"
step "Discard an uncommitted edit with git restore"
echo "oops" > notes.txt
git restore notes.txt
check "working tree back to HEAD" test "$(cat notes.txt)" = three
step "Undo a pushed commit with git revert (adds a new commit)"
git revert --no-edit HEAD >/dev/null
check "content is back to 'two'" test "$(cat notes.txt)" = two
check "history grew to 4 commits" test "$(git rev-list --count HEAD)" = 4
step "Hard reset away two commits, then recover them from the reflog"
git reset -q --hard HEAD~2
check "now at commit 'Two'" test "$(git log -1 --format=%s)" = Two
lost=$(git reflog --format='%h %gs' | awk '/revert|Revert/ {print $1; exit}')
git reset -q --hard "$lost"
check "the revert commit is back" test "$(git log -1 --format=%s)" = 'Revert "Three"'
step "Recover a deleted branch"
git switch -q -c experiment && commit_file exp.txt "idea" "Experiment"
tip=$(git rev-parse HEAD)
git switch -q main && git branch -q -D experiment
git branch experiment "$(git reflog --format=%H | grep -m1 "$tip")"
check "branch restored at the same commit" test "$(git rev-parse experiment)" = "$tip"
