# 4. Processes, jobs & services

A **process** is a running program with its own PID, memory, open files, environment and user. Servers are just long-running processes, so knowing how to inspect, signal and supervise them is core backend knowledge.

## Inspecting processes

```bash
ps aux | head                       # every process: user, PID, %CPU, %MEM, command
ps -ef --forest                     # parent/child tree (GNU)
pgrep -a nginx                      # PIDs + command lines matching a name
top                                 # live view (press P: by CPU, M: by memory, q: quit)
htop                                # friendlier top (install it)
pstree -p                           # process tree with PIDs
ls -l /proc/1234/fd                 # files a process has open
lsof -i :8080                       # which process uses port 8080?
cat /proc/loadavg                   # 0.42 0.37 0.30 ...: load average (1, 5, 15 min)
free -h                             # memory: total, used, available, swap
vmstat 1 5                          # CPU, memory, IO every second, 5 times
iostat -xz 1                        # disk utilisation (sysstat package)
```

**Load average** is the number of runnable (plus uninterruptibly waiting) tasks. Compare it to the number of CPU cores (`nproc`): load 8 on an 8-core machine is fully busy; load 8 on 2 cores means work is queueing.

**Memory:** Linux uses free RAM for disk cache, so "used" looks high. Watch **available**. If it approaches zero, the **OOM killer** terminates a process (check `dmesg -T | grep -i oom`).

## Process lifecycle and states

```mermaid
stateDiagram-v2
  [*] --> Running: fork() + exec()
  Running --> Sleeping: waits for IO / timer (S)
  Sleeping --> Running: event arrives
  Running --> Stopped: SIGSTOP / Ctrl-Z (T)
  Stopped --> Running: SIGCONT / fg / bg
  Running --> Zombie: exit() but parent hasn't wait()ed (Z)
  Zombie --> [*]: parent reaps it
  Running --> DiskWait: uninterruptible IO (D)
  DiskWait --> Running
```

New processes are created by `fork()` (copy the parent) followed by `exec()` (replace the program). Every process has a parent; PID 1 (`systemd` on most distros, or your app inside a container) adopts orphans and must reap zombies. That is why containers use a tiny init such as `tini` (`docker run --init`).

## Signals

| Signal | Number | Default | Typical meaning |
|---|---|---|---|
| `SIGTERM` | 15 | terminate | "please shut down gracefully" (default of `kill`, `docker stop`, Kubernetes) |
| `SIGINT` | 2 | terminate | Ctrl-C |
| `SIGKILL` | 9 | kill, **cannot be caught** | last resort: no cleanup, no flushed buffers |
| `SIGHUP` | 1 | terminate | terminal closed; many daemons reload config on it |
| `SIGSTOP` / `SIGTSTP` | 19 / 20 | stop | pause (Ctrl-Z sends SIGTSTP) |
| `SIGCONT` | 18 | continue | resume |
| `SIGUSR1/2` | 10/12 | terminate | app-defined (e.g. reopen logs) |

```bash
kill 1234                # SIGTERM
kill -HUP $(pgrep -o nginx)   # reload nginx config (-o: oldest = master)
kill -9 1234             # SIGKILL, only if TERM did not work after a grace period
pkill -f 'python worker.py'
```

**Graceful shutdown** is a production requirement: on SIGTERM, stop accepting new requests, finish in-flight ones, close DB connections, flush logs, exit 0. Docker and Kubernetes send SIGTERM, wait a grace period (10 s / 30 s by default), then SIGKILL.

```python
import signal, sys
def shutdown(signum, frame):
    print("SIGTERM received, draining…", flush=True)
    server.stop_accepting(); server.wait_for_inflight(timeout=20)
    sys.exit(0)
signal.signal(signal.SIGTERM, shutdown)
```

## Jobs: foreground, background, detach

```bash
python long_task.py &          # start in the background; prints [1] 4321
jobs                           # list jobs of this shell
fg %1                          # bring job 1 to the foreground
# Ctrl-Z, then:
bg                             # continue the stopped job in the background
nohup ./export.sh > export.log 2>&1 &   # keep running after you log out
disown %1                      # detach an already-running job from the shell
tmux new -s deploy             # a persistent terminal session: Ctrl-b d to detach, `tmux attach -t deploy` to return
```

For anything that must run reliably, use a service manager instead of `nohup`.

## systemd services

systemd is PID 1 on most distributions: it starts services in order, restarts them when they crash, captures their logs and enforces resource limits.

```ini
# /etc/systemd/system/shopwise-api.service
[Unit]
Description=ShopWise API
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
User=shopwise
Group=shopwise
WorkingDirectory=/opt/shopwise
EnvironmentFile=/etc/shopwise/env          # secrets readable only by root/shopwise (chmod 640)
ExecStart=/opt/shopwise/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
Restart=on-failure
RestartSec=3
TimeoutStopSec=30                           # SIGTERM, then SIGKILL after 30 s
# hardening
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/lib/shopwise
PrivateTmp=true
MemoryMax=512M

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload                 # after editing unit files
sudo systemctl enable --now shopwise-api     # start now and on boot
systemctl status shopwise-api                # state, PID, last log lines
sudo systemctl restart shopwise-api
systemctl list-units --failed
journalctl -u shopwise-api -f                # follow logs
journalctl -u shopwise-api --since "1 hour ago" -p err    # errors only
journalctl --disk-usage
```

## Scheduling: cron and systemd timers

```text
# crontab -e        ┌ minute (0-59)
#                   │ ┌ hour (0-23)
#                   │ │ ┌ day of month (1-31)
#                   │ │ │ ┌ month (1-12)
#                   │ │ │ │ ┌ day of week (0-6, Sun=0)
#                   * * * * *  command
30 2 * * *   /opt/scripts/backup.sh /var/www /backups 14 >> /var/log/backup.log 2>&1
*/5 * * * *  curl -fsS -m 10 https://example.com/health > /dev/null || echo "down" | mail -s alert ops@example.com
0 9 * * 1-5  /opt/scripts/report.sh        # 09:00 on weekdays
```

Cron gotchas: a minimal `PATH` (use absolute paths), no TTY, the machine's time zone, output emailed or lost unless redirected, and overlapping runs (use a lock, like [`backup.sh`](scripts/backup.sh) does, or `flock -n /tmp/job.lock cmd`). **systemd timers** (`OnCalendar=*-*-* 02:30:00`, `Persistent=true` to catch up after downtime) give you logging in journalctl and dependency handling.

## Resource limits

```bash
ulimit -n                     # max open files for this shell (often 1024: too low for busy servers)
ulimit -n 65535               # raise for this shell; permanently via LimitNOFILE= in the unit file
nice -n 10 ./batch.sh         # lower CPU priority (19 = nicest)
renice +5 -p 1234
ionice -c3 rsync ...          # idle IO class for backups
timeout 30s ./flaky-check.sh  # kill after 30 s
```

Containers use **cgroups** for CPU/memory limits and **namespaces** for isolation: the same kernel features systemd uses for `MemoryMax=`.

## Exercises

1. A Python API sometimes hangs at 100% CPU. Which commands do you run to find the PID, see what it is doing and stop it gracefully?
2. Write a cron line that runs `cleanup.sh` at 03:15 on the first day of every month and logs output.
3. Why might `kill -9` on a database server be dangerous?

::: details Solutions
1. `top` / `ps aux --sort=-%cpu | head` to find the PID → `py-spy dump --pid <pid>` (or `strace -p <pid>`, `ls -l /proc/<pid>/fd`) to see what it is doing → `kill <pid>` (SIGTERM), wait, then `kill -9` only if needed. Capture evidence before restarting.
2. `15 3 1 * * /opt/scripts/cleanup.sh >> /var/log/cleanup.log 2>&1`
3. SIGKILL gives no chance to flush buffers, finish writes or release locks cleanly. Databases with a WAL recover, but it causes a slower crash-recovery start, killed in-flight transactions and possibly corrupted non-transactional files. Use the proper stop command.
:::

## Interview questions

::: details SIGTERM vs SIGKILL?
SIGTERM asks a process to terminate and can be caught to shut down gracefully. SIGKILL is handled by the kernel, cannot be caught or ignored, and kills immediately without cleanup.
:::

::: details What is a zombie process?
A process that has exited but whose parent has not yet read its exit status with wait(). It holds only a PID table entry; fix the parent (or kill it so PID 1 adopts and reaps the zombie).
:::

::: details What is load average?
The average number of processes running or waiting for CPU (and uninterruptible IO on Linux) over 1, 5 and 15 minutes. Compare it with the core count.
:::

::: details How do you make a service start on boot and restart on crash?
A systemd unit with `Restart=on-failure` and `WantedBy=multi-user.target`, then `systemctl enable --now name`. In containers, the orchestrator's restart policy does this.
:::

::: details How do you find what is listening on port 8080?
`ss -ltnp | grep :8080` or `lsof -i :8080` (sudo to see other users' processes).
:::
