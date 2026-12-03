# Linux & Terminal

Servers, containers, CI runners and most cloud machines run Linux, and you control them through a shell. This track teaches the terminal skills backend and DevOps work actually needs: moving around the filesystem, permissions, text processing with pipes, processes and services, networking diagnostics, and writing safe shell scripts.

Two real scripts in [`scripts/`](scripts) tie it together: a **log analyzer** (`log_report.sh`, run on a 300-line nginx log) and a **rotating backup** tool (`backup.sh`). `scripts/run_tests.sh` checks both, and CI runs it on Ubuntu.

```mermaid
flowchart LR
  K[Kernel<br/>processes, memory, files, network] --- S[Shell<br/>bash / zsh]
  S --- U[Utilities<br/>ls, grep, awk, ps, ss, curl]
  U --- P[Pipes & redirection<br/>compose small tools]
  P --- SC[Scripts<br/>automation, cron, CI]
```

## Chapters

| # | Chapter | You will learn |
|---|---|---|
| 1 | [Filesystem & navigation](01-filesystem-navigation.md) | the FHS layout, paths, globbing, find, links, disk usage |
| 2 | [Users, permissions & packages](02-permissions-users-packages.md) | rwx, chmod/chown, umask, sudo, SUID, apt/dnf/brew |
| 3 | [Pipes & text processing](03-pipes-text-processing.md) | stdin/stdout/stderr, redirection, grep, sed, awk, sort, uniq, jq, xargs |
| 4 | [Processes, jobs & services](04-processes-services.md) | ps/top, signals, jobs, systemd, journalctl, cron, resource limits |
| 5 | [Networking tools](05-networking.md) | IP/DNS/ports, curl, ss, dig, ssh & keys, scp/rsync, firewalls |
| 6 | [Shell scripting](06-shell-scripting.md) | variables, quoting, conditionals, loops, functions, strict mode, traps, ShellCheck |
| 7 | [Interview questions](07-interview-qa.md) | 30 questions + troubleshooting scenarios |

## Try the scripts

```bash
cd tracks/foundations/linux-terminal/scripts
./log_report.sh data/access.log          # summary of a sample nginx log
./backup.sh ~/notes /tmp/backups 5       # backup with rotation
./run_tests.sh                           # self-checking tests
```

Sample output of the log analyzer:

```text
Requests: 300   4xx: 33   5xx: 5   5xx rate: 1.67%

== Top 5 client IPs ==
103.4.145.2      91
203.112.72.9     57
45.33.10.1       33

== Latency (seconds, last field) ==
avg 0.105  p50 0.041  p95 0.368  p99 1.458  max 2.845

== Slowest endpoints (avg latency) ==
2.051  POST /api/checkout  (5 req)
0.398  GET /api/search  (20 req)
```

## Where to practise

- **macOS:** the Terminal app runs zsh with BSD tools (`sed -i ''`, `date -v`); `brew install coreutils gnu-sed` gives you GNU versions.
- **Windows:** WSL 2 (`wsl --install`) gives you a real Ubuntu.
- **Anywhere:** `docker run -it --rm ubuntu:24.04 bash` for a disposable Linux box.
