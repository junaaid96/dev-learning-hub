# 3. Pipes & text processing

The Unix philosophy: **small programs that do one thing well, connected by pipes, working on text streams.** Combining a handful of tools answers questions about logs, CSVs and command output in seconds, with no code.

## Streams and redirection

Every process starts with three open file descriptors:

| FD | Name | Default |
|---|---|---|
| 0 | stdin | keyboard |
| 1 | stdout | terminal |
| 2 | stderr | terminal |

```mermaid
flowchart LR
  F[access.log] -- "#lt; file" --> A["grep ' 500 '"]
  A -- "pipe: stdout → stdin" --> B["awk '#123;print $1#125;'"]
  B -- "pipe" --> C["sort #124; uniq -c #124; sort -rn"]
  C -- "#gt; file" --> O[top-error-ips.txt]
  A -. "2#gt; errors.log" .-> E[stderr file]
```

| Syntax | Meaning |
|---|---|
| `cmd > out.txt` | stdout to file (overwrite) |
| `cmd >> out.txt` | append |
| `cmd 2> err.txt` | stderr to file |
| `cmd > all.txt 2>&1` | both to the same file (order matters!) |
| `cmd &> all.txt` | bash shortcut for the line above |
| `cmd < in.txt` | file as stdin |
| `cmd1 \| cmd2` | stdout of cmd1 into stdin of cmd2 |
| `cmd 2>/dev/null` | discard errors |
| `cmd \| tee out.txt` | show **and** save |
| `cmd <<'EOF' … EOF` | here-document (multi-line stdin) |
| `diff <(cmd1) <(cmd2)` | process substitution: compare two commands' output |

Exit status: `0` = success, anything else = failure. `$?` holds the last status; `cmd1 && cmd2` runs cmd2 only on success, `cmd1 || cmd2` only on failure. In a pipeline the status is the last command's, unless `set -o pipefail`.

## The toolbox, with the sample log

All examples use [`scripts/data/access.log`](scripts/data/access.log) (300 nginx lines, response time in the last field):

```text
103.4.145.2 - - [01/Dec/2026:09:00:21 +0600] "GET /api/products/42 HTTP/1.1" 200 595 "-" "Mozilla/5.0 (Macintosh)" 0.02
```

Fields by whitespace: `$1` IP, `$4` time, `$6` method, `$7` path, `$9` status, `$10` bytes, `$NF` latency.

### grep: filter lines

```bash
grep ' 500 ' access.log                     # lines containing " 500 "
grep -c 'POST /api/login' access.log        # count matches            → 56
grep -v '/static/' access.log               # invert: drop static files
grep -E '" (401|403) ' access.log           # extended regex: auth failures
grep -i 'curl' access.log | head -3         # case-insensitive
grep -o '"[A-Z]* [^ ]*' access.log | head   # print only the matching part
grep -rn --include='*.py' 'TODO' src/       # recursive with line numbers
```

### cut, sort, uniq, wc, head: count things

```bash
cut -d' ' -f1 access.log | sort | uniq -c | sort -rn | head -3
#   91 103.4.145.2
#   57 203.112.72.9
#   33 45.33.10.1
awk '{print $9}' access.log | sort | uniq -c | sort -rn
#  234 200
#   28 201
#   24 401
#    8 404
#    5 500
#    1 403
wc -l access.log                            # 300 lines
sort -t, -k3,3n data.csv                    # CSV: sort by 3rd column numerically
sort -u names.txt                           # sort + dedupe
```

`uniq` only collapses **adjacent** duplicates: always `sort` first.

### awk: a tiny language for columns

```bash
# average response time
awk '{ sum += $NF } END { printf "%.3f\n", sum / NR }' access.log            # 0.105

# total bytes per status code
awk '{ bytes[$9] += $10 } END { for (s in bytes) print s, bytes[s] }' access.log | sort

# slow requests (> 1 s) with time and path
awk '$NF > 1 { print $4, $7, $NF }' access.log

# CSV with a header: sum the 3rd column, skipping line 1
awk -F, 'NR > 1 { total += $3 } END { print total }' sales.csv
```

Structure: `pattern { action }`, run for every line; `BEGIN`/`END` blocks run once. Built-ins: `NR` (line number), `NF` (field count), `$0` (whole line), `-F` (field separator), associative arrays.

### sed: stream editing

```bash
sed 's/HTTP\/1.1/H1/' access.log | head -2       # replace first match per line
sed -E 's/[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/x.x.x.x/' access.log   # anonymise IPs
sed -n '10,20p' access.log                       # print lines 10–20
sed '/^#/d; /^$/d' config.ini                     # delete comments and blank lines
sed -i.bak 's/DEBUG=true/DEBUG=false/' .env       # edit in place, keep a backup (portable form)
```

GNU sed (`-i`) and BSD/macOS sed (`-i ''`) differ for in-place edits; `-i.bak` works on both.

### tr, paste, column, xargs

```bash
echo "Hello World" | tr 'a-z' 'A-Z'               # HELLO WORLD
tr -s ' ' < messy.txt                             # squeeze repeated spaces
paste -sd+ numbers.txt | bc                       # sum a column of numbers
column -t -s, data.csv                            # pretty-print a CSV
find . -name '*.log' -print0 | xargs -0 gzip      # run gzip on every match (-0: safe with spaces)
cat urls.txt | xargs -n1 -P4 curl -sO             # download 4 at a time
```

### jq: JSON on the command line

```bash
curl -s https://api.github.com/repos/junaaid96/dev-learning-hub | jq '{stars: .stargazers_count, lang: .language}'
jq -r '.items[] | select(.price > 1000) | .name' products.json
kubectl get pods -o json | jq -r '.items[] | "\(.metadata.name) \(.status.phase)"'
```

## Recipes you will reuse

| Question | One-liner |
|---|---|
| Top 10 IPs hitting the server | `awk '{print $1}' access.log \| sort \| uniq -c \| sort -rn \| head` |
| Requests per minute | `awk '{print substr($4, 2, 17)}' access.log \| uniq -c` |
| All 5xx with path | `awk '$9 >= 500 {print $4, $6, $7}' access.log` |
| Largest files in a tree | `find . -type f -exec du -h {} + \| sort -rh \| head` |
| Unique error messages in app logs | `grep ERROR app.log \| sed -E 's/[0-9]+/N/g' \| sort \| uniq -c \| sort -rn` |
| Lines in A not in B | `comm -23 <(sort a.txt) <(sort b.txt)` |
| Replace a word in all files | `grep -rl 'oldName' src \| xargs sed -i.bak 's/oldName/newName/g'` |
| Watch a command every 2 s | `watch -n2 'ss -tn \| wc -l'` |

The full analyzer, combining these with functions and error handling, is [`scripts/log_report.sh`](scripts/log_report.sh).

## Exercises

Using `scripts/data/access.log`:

1. How many requests came from `curl`?
2. Which path has the most 401 responses?
3. Print the hour with the most requests.

::: details Solutions
```bash
grep -c 'curl/' scripts/data/access.log
awk '$9 == 401 {print $7}' scripts/data/access.log | sort | uniq -c | sort -rn | head -1   # /api/login
awk '{split($4, t, ":"); print t[2]}' scripts/data/access.log | sort | uniq -c | sort -rn | head -1   # 176 09
```
:::

## Interview questions

::: details What does 2>&1 mean?
Redirect file descriptor 2 (stderr) to wherever FD 1 (stdout) currently points. In `cmd > f 2>&1` both go to f; in `cmd 2>&1 > f` stderr goes to the terminal because it was duplicated before stdout was redirected.
:::

::: details How do you find the 10 most frequent IPs in a log?
`awk '{print $1}' access.log | sort | uniq -c | sort -rn | head -10`.
:::

::: details grep vs sed vs awk?
grep filters lines by pattern; sed transforms text (substitute, delete, print ranges); awk processes structured fields with a small language (math, arrays, conditions).
:::

::: details What does xargs do?
Builds and runs command lines from stdin items, e.g. passing filenames from find to another command; `-0` handles names with spaces safely; `-P` runs in parallel.
:::
