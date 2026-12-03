# 6. Shell scripting

Shell scripts glue tools together: deploy steps, backups, CI jobs, container entrypoints. They are also easy to get subtly wrong. This chapter teaches the safe subset of bash, using [`scripts/backup.sh`](scripts/backup.sh) and [`scripts/log_report.sh`](scripts/log_report.sh) as worked examples.

## Skeleton of a safe script

```bash
#!/usr/bin/env bash
# deploy.sh: what it does, usage, examples
set -euo pipefail             # strict mode (see below)
IFS=$'\n\t'                   # optional: split only on newlines/tabs

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

log() { printf '%s %s\n' "$(date +%T)" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }

main() {
  [[ $# -eq 1 ]] || die "usage: $0 <environment>"
  local env="$1"
  log "deploying to $env"
}

main "$@"
```

| Option | Effect | Without it |
|---|---|---|
| `set -e` | exit when a command fails | the script happily continues after `cd /wrong/dir` and runs `rm -rf *` in the wrong place |
| `set -u` | error on unset variables | `rm -rf "$BUILD_DIR/"` becomes `rm -rf /` if the variable is empty |
| `set -o pipefail` | a pipeline fails if any part fails | `curl … \| tar x` "succeeds" even when curl got a 404 |

`set -e` has exceptions (commands in `if` conditions, `&&`/`||` lists, subshells in some contexts), so still check important results explicitly.

## Variables and quoting

```bash
name="Rahim"                  # no spaces around =
echo "Hello, $name"           # double quotes: variables expand
echo 'Hello, $name'           # single quotes: literal
files="my report.txt"
rm $files                     # BUG: word-splits into "my" and "report.txt"
rm "$files"                   # correct: always quote expansions
today=$(date +%F)             # command substitution
count=$(( 3 + 4 * 2 ))        # arithmetic → 11
echo "${name:-Anonymous}"     # default if unset/empty
: "${API_URL:?API_URL must be set}"   # fail fast with a message
echo "${#name}"               # length → 5
file="report.final.csv"
echo "${file%.csv}"           # strip suffix → report.final
echo "${file##*.}"            # extension → csv
echo "${file/final/v2}"       # replace → report.v2.csv
```

**Rule:** quote every `"$variable"` and `"$(command)"` unless you specifically want word splitting and globbing.

Arrays (bash):

```bash
servers=(web-1 web-2 "web 3")
for s in "${servers[@]}"; do echo "$s"; done   # quoted [@] keeps "web 3" intact
echo "${#servers[@]}"                          # 3
```

## Conditions

```bash
if [[ -f config.yml ]]; then echo "file exists"; fi
if [[ -d "$dir" && -w "$dir" ]]; then …; fi
if [[ "$env" == prod* ]]; then …; fi             # glob match
if [[ "$version" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then …; fi   # regex match
if (( count > 10 )); then …; fi                  # arithmetic
if grep -q "ERROR" app.log; then …; fi           # any command's exit status
if ! command -v jq >/dev/null; then die "jq is required"; fi
```

| Test | True when |
|---|---|
| `-e path` / `-f` / `-d` / `-L` | exists / regular file / directory / symlink |
| `-r` / `-w` / `-x` | readable / writable / executable |
| `-s file` | exists and is non-empty |
| `-z "$s"` / `-n "$s"` | empty / non-empty string |
| `a -nt b` | a is newer than b |

Prefer `[[ … ]]` (bash) over `[ … ]` (POSIX): no word-splitting surprises, supports `&&`, `==` globs and `=~`.

```bash
case "$1" in
  start|up)   start_server ;;
  stop)       stop_server ;;
  -h|--help)  usage ;;
  *)          die "unknown command: $1" ;;
esac
```

## Loops

```bash
for f in *.log; do gzip "$f"; done
for i in {1..5}; do echo "attempt $i"; done
for (( i = 0; i < 3; i++ )); do echo "$i"; done
while IFS= read -r line; do echo "→ $line"; done < hosts.txt   # read a file line by line safely
find . -name '*.tmp' -print0 | while IFS= read -r -d '' f; do rm -- "$f"; done
```

A retry loop with exponential backoff (very common in deploy/CI scripts):

```bash
retry() {  # retry <attempts> <command...>
  local n=1 max="$1"; shift
  until "$@"; do
    (( n >= max )) && { log "failed after $n attempts: $*"; return 1; }
    log "attempt $n failed, retrying in $(( 2 ** n ))s"
    sleep $(( 2 ** n )); (( n++ ))
  done
}
retry 5 curl -fsS http://localhost:8080/health
```

## Functions, exit codes and traps

```bash
cleanup() { rm -rf "$TMP_DIR"; }
TMP_DIR="$(mktemp -d)"
trap cleanup EXIT              # runs on normal exit, error, or Ctrl-C (INT) / TERM
trap 'log "interrupted"; exit 130' INT
```

- `return N` from a function, `exit N` from the script; `0` success, `1` general error, `2` misuse; `64`–`78` from `sysexits.h` (e.g. `64` usage, `66` no input, as used by `log_report.sh`).
- Use `local` for function variables.
- Print errors to **stderr** (`>&2`) so stdout stays clean for piping.

## Patterns from the track's scripts

| Pattern | Where | Why |
|---|---|---|
| `mkdir "$LOCK"` as a lock | `backup.sh` | `mkdir` is atomic: two cron runs cannot both win |
| write to `.partial`, then `mv` | `backup.sh` | readers never see a half-written file (rename is atomic on one filesystem) |
| `trap '…' EXIT` | both | temp files and locks are always cleaned up |
| validate args, `exit 64` on usage errors | `log_report.sh` | callers (cron, CI) can tell misuse from failure |
| read stdin **or** a file | `log_report.sh` | composable in pipelines |
| threshold → exit status | `log_report.sh` (`MAX_5XX_PERCENT`) | turns a report into an alert/CI gate |

## Lint and test your scripts

- **ShellCheck** catches quoting bugs, unused variables and portability issues: `shellcheck scripts/*.sh` (editor plugins too). Treat its warnings as errors.
- **shfmt** formats scripts consistently.
- Test with plain assertion scripts like [`scripts/run_tests.sh`](scripts/run_tests.sh), or with **bats-core** for larger suites.

## When not to use bash

Once a script grows past ~100–200 lines, needs data structures, JSON handling, error recovery or unit tests, rewrite it in Python (or Go). Bash is great glue and a poor application language.

## Exercises

1. Write `wait-for.sh host port [timeout]` that waits until a TCP port accepts connections (useful in container entrypoints), exiting 1 on timeout.
2. Fix the bugs: `for f in $(ls *.txt); do mv $f backup/$f; done`.
3. Make a script print a clear error and stop if `DATABASE_URL` is not set.

::: details Solutions
```bash
#!/usr/bin/env bash
# 1. wait-for.sh
set -euo pipefail
host="${1:?host}"; port="${2:?port}"; timeout="${3:-30}"
for (( i = 0; i < timeout; i++ )); do
  if (exec 3<>"/dev/tcp/$host/$port") 2>/dev/null; then echo "$host:$port is up"; exit 0; fi
  sleep 1
done
echo "timeout waiting for $host:$port" >&2; exit 1
```
2. Parsing `ls` breaks on spaces and special characters, and unquoted variables split. Use a glob and quotes: `for f in *.txt; do mv -- "$f" "backup/$f"; done` (`--` protects names starting with `-`).
3. `: "${DATABASE_URL:?DATABASE_URL is not set}"` near the top (with `set -u` as a backup).
:::

## Interview questions

::: details What does set -euo pipefail do?
-e exits on command failure, -u errors on unset variables, -o pipefail makes a pipeline fail if any command in it fails (not just the last).
:::

::: details Why should you quote variables in bash?
Unquoted expansions undergo word splitting and glob expansion, so values with spaces, empty values or `*` break commands or do something dangerous.
:::

::: details What is the shebang line?
`#!` followed by an interpreter path on the first line; the kernel uses it to run the script. `#!/usr/bin/env bash` finds bash on the PATH for portability.
:::

::: details How do you make sure a temp file is deleted even if the script fails?
Create it with mktemp and register `trap 'rm -f "$tmp"' EXIT`.
:::

::: details $@ vs $*?
Quoted `"$@"` expands to each argument as a separate word (preserving spaces); `"$*"` joins all arguments into one string. Almost always use `"$@"`.
:::
