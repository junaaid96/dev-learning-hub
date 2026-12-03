#!/usr/bin/env bash
# Lab 1: look inside .git. Blobs, trees, commits and refs are just files.
source "$(dirname "$0")/lib.sh"
new_repo
step "Create a commit and inspect the objects it produced"
commit_file hello.txt "hello git" "Add hello"
commit=$(git rev-parse HEAD)
tree=$(git cat-file -p "$commit" | awk '/^tree/ {print $2}')
blob=$(git cat-file -p "$tree" | awk '{print $3}')
echo "commit $commit"; git cat-file -p "$commit" | sed 's/^/    /'
echo "tree   $tree";   git cat-file -p "$tree"   | sed 's/^/    /'
echo "blob   $blob";   git cat-file -p "$blob"   | sed 's/^/    /'
check "the commit object points to a tree" test "$(git cat-file -t "$tree")" = tree
check "file content is stored as a blob" test "$(git cat-file -p "$blob")" = "hello git"
check "the blob id is the SHA-1 of 'blob <size>\\0<content>'" \
  test "$blob" = "$(printf 'blob 10\0hello git\n' | shasum -a 1 | cut -d' ' -f1)"
step "A branch is a 41-byte file containing a commit id"
git branch feature
check "refs/heads/feature contains the commit id" test "$(git rev-parse refs/heads/feature)" = "$commit"
check "HEAD is a symbolic ref to main" test "$(git symbolic-ref HEAD)" = refs/heads/main
step "Identical content is stored once"
cp hello.txt copy.txt && git add copy.txt && git commit -q -m "Copy"
check "both paths share one blob" test "$(git rev-parse HEAD:hello.txt)" = "$(git rev-parse HEAD:copy.txt)"
