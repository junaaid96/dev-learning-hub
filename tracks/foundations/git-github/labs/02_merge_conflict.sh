#!/usr/bin/env bash
# Lab 2: create, inspect and resolve a merge conflict.
source "$(dirname "$0")/lib.sh"
new_repo
commit_file price.txt "price=100" "Initial price"
git switch -q -c discount
commit_file price.txt "price=90" "Discount to 90"
git switch -q main
commit_file price.txt "price=120" "Raise to 120"
step "Merge discount into main: both sides changed the same line"
if git merge -q discount 2>/dev/null; then echo "unexpected clean merge"; exit 1; fi
cat price.txt | sed 's/^/    /'
check "git reports price.txt as unmerged" test "$(git diff --name-only --diff-filter=U)" = price.txt
check "conflict markers are present" grep -q '^<<<<<<< HEAD' price.txt
step "Resolve: the business decided on 110"
echo "price=110" > price.txt
git add price.txt
git commit -q --no-edit
check "merge commit has two parents" test "$(git rev-list --parents -n1 HEAD | wc -w | tr -d ' ')" = 3
check "resolved content committed" test "$(git show HEAD:price.txt)" = "price=110"
