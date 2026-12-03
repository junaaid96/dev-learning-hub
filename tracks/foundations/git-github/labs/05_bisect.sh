#!/usr/bin/env bash
# Lab 5: find the commit that introduced a bug with git bisect run (binary search over history).
source "$(dirname "$0")/lib.sh"
new_repo
for i in $(seq 1 32); do
  if [ "$i" -ge 23 ]; then val=$((i * 2 + 1)); else val=$((i * 2)); fi   # commit 23 breaks "always even"
  commit_file value.txt "$val" "Change $i"
done
step "32 commits; somewhere the value stopped being even"
cat > test.sh <<'T'
#!/usr/bin/env bash
[ $(( $(cat value.txt) % 2 )) -eq 0 ]
T
chmod +x test.sh
good=$(git rev-list --reverse HEAD | head -1)
git bisect start HEAD "$good" >/dev/null
out=$(git bisect run ./test.sh 2>&1)
culprit=$(git log -1 --format=%s refs/bisect/bad)
git bisect reset >/dev/null 2>&1
echo "    first bad commit: $culprit"
check "bisect found 'Change 23' in ~5 steps instead of 32" test "$culprit" = "Change 23"
