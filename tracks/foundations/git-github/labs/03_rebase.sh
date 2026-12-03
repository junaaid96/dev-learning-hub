#!/usr/bin/env bash
# Lab 3: rebase a feature branch onto an updated main, then squash with an autosquash fixup.
source "$(dirname "$0")/lib.sh"
new_repo
commit_file app.txt "v1" "Initial"
git switch -q -c feature
commit_file login.txt "login form" "Add login form"
commit_file validate.txt "validation rules" "Validate login"
git switch -q main
commit_file readme.txt "docs" "Add docs"
step "Before: history has diverged"
git log --oneline --graph --all | sed 's/^/    /'
git switch -q feature
git rebase -q main
step "After rebase: feature sits on top of main, linear history"
git log --oneline --graph --all | sed 's/^/    /'
check "main is an ancestor of feature" git merge-base --is-ancestor main feature
check "no merge commits on feature" test "$(git rev-list --merges main..feature | wc -l | tr -d ' ')" = 0
step "Fix a typo in an earlier commit with --fixup and autosquash"
first=$(git rev-list --reverse main..feature | head -1)
printf '%s\n' "login form (typo fix)" > login.txt && git add login.txt
git commit -q --fixup "$first"
GIT_SEQUENCE_EDITOR=: git rebase -q -i --autosquash main
check "still exactly two feature commits" test "$(git rev-list --count main..feature)" = 2
check "fixup content survived" grep -q "typo fix" login.txt
