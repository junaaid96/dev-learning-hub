# 7. Interview questions & troubleshooting scenarios

## Quick-fire questions

::: details 1. How do you see the last 100 lines of a log and keep following it?
`tail -n 100 -f /var/log/app.log` (or `journalctl -u app -n 100 -f` for systemd services).
:::

::: details 2. How do you find files modified in the last 24 hours?
`find /path -type f -mtime -1` (or `-mmin -60` for the last hour).
:::

::: details 3. How do you count lines, words and characters in a file?
`wc -l file`, `wc -w file`, `wc -c file` (`wc file` for all three).
:::

::: details 4. What is the difference between > and >>?
`>` truncates and writes; `>>` appends.
:::

::: details 5. How do you search for a string in all files under a directory?
`grep -rn "text" dir/` (or `rg "text" dir/`).
:::

::: details 6. What does chmod 600 do and when do you use it?
Read/write for the owner only. For secrets: SSH private keys, .env files, credentials.
:::

::: details 7. How do you check disk space and find what's using it?
`df -h` for filesystems, `du -sh * | sort -h` or `ncdu` to drill down; `df -i` for inodes.
:::

::: details 8. How do you check memory usage?
`free -h` (watch "available"), `top`/`htop` sorted by memory, `ps aux --sort=-%mem | head`.
:::

::: details 9. What is a process vs a thread?
A process has its own address space and resources; threads share their process's memory and file descriptors but have their own stack and registers. Threads are cheaper to create and communicate via shared memory (needing synchronization).
:::

::: details 10. What is an inode?
The on-disk structure holding a file's metadata (owner, permissions, size, timestamps, data block pointers), but not its name; directory entries map names to inodes.
:::

::: details 11. What is the difference between su and sudo?
`su` switches to another user (needs their password, usually opens a shell). `sudo` runs a single command as another user per the sudoers policy, using your own password, and logs it.
:::

::: details 12. How do you run a command that survives logout?
A systemd service (best), `tmux`/`screen`, or `nohup cmd &` + `disown`.
:::

::: details 13. What is an environment variable and how do you set one?
A key/value inherited by child processes. `export API_URL=https://…` in the shell, `env VAR=x cmd` for one command, `EnvironmentFile=` in systemd, `-e` in Docker.
:::

::: details 14. What does `source script.sh` do differently from `./script.sh`?
`source` (or `.`) runs it in the current shell, so variables and `cd` persist; `./script.sh` runs it in a child process.
:::

::: details 15. How do you schedule a job every 15 minutes?
Cron: `*/15 * * * * /path/job.sh >> /var/log/job.log 2>&1`, or a systemd timer with `OnCalendar=*:0/15`.
:::

::: details 16. What is swap?
Disk space used as overflow memory. It prevents OOM kills briefly but is far slower than RAM; heavy swapping ("thrashing") kills performance.
:::

::: details 17. How do you see which ports are listening?
`ss -ltnp` (TCP) / `ss -lunp` (UDP); `lsof -i -P -n | grep LISTEN`.
:::

::: details 18. What is the difference between TCP and UDP?
TCP: connection-oriented, reliable, ordered, congestion-controlled (HTTP/1.1, HTTP/2, SSH, databases). UDP: connectionless, no delivery guarantees, low overhead (DNS, video, games, QUIC/HTTP/3 builds reliability on top).
:::

::: details 19. What does `curl -I` do?
Sends a HEAD request and shows only the response headers.
:::

::: details 20. How do you compress and extract a directory?
`tar -czf site.tar.gz site/` and `tar -xzf site.tar.gz` (`-t` lists contents; `zstd`/`-I zstd` is faster for large data).
:::

## Troubleshooting scenarios

**T1. "The website is down."** Walk through it.

::: details Answer
1. Reproduce: `curl -sv https://site` from outside: DNS error? connection refused? timeout? TLS error? 5xx?
2. DNS: `dig site +short` matches the expected IP?
3. Server reachable: `ping`/`nc -zv ip 443`; check cloud status and security groups.
4. On the server: `systemctl status nginx app`, `ss -ltnp`, `journalctl -u app --since -15min`, `tail /var/log/nginx/error.log`.
5. Resources: `df -h` (full disk is a classic), `free -h`, `top`, `dmesg -T | tail` (OOM kills).
6. Dependencies: database/Redis reachable? Recent deploy or config change? Roll back if so.
7. Communicate status, fix, then write a blameless post-mortem.
:::

**T2. "The server is very slow."**

::: details Answer
`uptime` (load vs `nproc`), `top`/`htop` (which process: CPU-bound or IO wait `wa`?), `free -h` (swapping?), `iostat -xz 1` (disk saturated?), `ss -s` (connection storms?), app metrics and slow query logs. Fix the hotspot, add capacity, or rate-limit.
:::

**T3. "No space left on device" but `du` totals are small.**

::: details Answer
`df -i` (out of inodes: millions of small files, e.g. sessions/cache), `lsof +L1` (deleted-but-open files, e.g. a rotated log nginx still writes to: reload the process), check other mount points and Docker (`docker system df`, prune images/volumes).
:::

**T4. "Permission denied" when the app writes to /var/lib/myapp.**

::: details Answer
`ls -ld /var/lib/myapp` and `id myapp-user`: wrong owner/group or missing `w`/`x`? `ProtectSystem=strict` in the systemd unit without `ReadWritePaths=`? SELinux context (`ls -Z`, `audit2why`) or AppArmor profile? Read-only filesystem/volume in a container?
:::

**T5. "SSH to the server suddenly fails."**

::: details Answer
`ssh -vvv host` to see where it fails: DNS/host key changed (`known_hosts` warning: verify before removing!), connection refused (sshd down, firewall, fail2ban ban), permission denied (key not in `authorized_keys`, wrong permissions on `~/.ssh` (700) / `authorized_keys` (600), wrong user). Use the cloud console/serial console if you are locked out.
:::
