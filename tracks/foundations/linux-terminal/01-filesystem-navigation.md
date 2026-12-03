# 1. Filesystem & navigation

## Everything is a file, in one tree

Linux has a single directory tree starting at `/`. Disks, USB drives and network shares are **mounted** somewhere inside it. Devices (`/dev/sda`), processes (`/proc/1234`) and kernel settings (`/sys`) also appear as files.

| Path | Contains | Example |
|---|---|---|
| `/` | root of everything | |
| `/home/<user>` | users' personal files (`~`) | `/home/junaid/projects` |
| `/root` | the root user's home | |
| `/etc` | system configuration (text files) | `/etc/nginx/nginx.conf`, `/etc/hosts` |
| `/var` | variable data: logs, caches, spools, databases | `/var/log/syslog`, `/var/lib/postgresql` |
| `/usr` | installed programs and libraries (read-only in principle) | `/usr/bin/python3` |
| `/usr/local`, `/opt` | software you installed manually | `/opt/myapp` |
| `/bin`, `/sbin` | essential commands (symlinks into `/usr` on modern distros) | `/bin/ls` |
| `/tmp` | temporary files, often cleared on reboot | |
| `/dev` | device files | `/dev/null`, `/dev/urandom` |
| `/proc`, `/sys` | virtual files exposing kernel and process info | `/proc/cpuinfo`, `/proc/meminfo` |
| `/mnt`, `/media` | mount points | |
| `/srv` | data served by this machine | |

## Moving around

```bash
pwd                      # where am I?            /home/junaid
ls -lah                  # long listing, all files (dotfiles), human sizes
cd /var/log              # absolute path (starts with /)
cd ../lib                # relative path: .. = parent, . = here
cd ~                     # home (also just `cd`)
cd -                     # back to the previous directory
tree -L 2                # directory tree, 2 levels (install `tree`)
```

Reading `ls -l`:

```text
-rw-r--r--  1 junaid staff  1.2K Dec  3 10:15 notes.md
drwxr-xr-x  5 junaid staff   160 Dec  3 09:00 projects
lrwxrwxrwx  1 junaid staff    18 Dec  3 09:01 current -> releases/2026-12-03
│└┬┘└┬┘└┬┘  │ │      │       │    │             │
│ │  │  │   │ owner  group   size modified      name (-> symlink target)
│ │  │  │   └ hard-link count
│ user group other permissions (chapter 2)
└ type: - file, d directory, l symlink, c/b device, s socket, p pipe
```

## Files and directories

```bash
mkdir -p app/{src,tests,docs}      # -p creates parents; {a,b} is brace expansion
touch app/src/main.py              # create empty file / update its timestamp
cp -r app app-backup               # copy recursively (-a also preserves perms, times, links)
mv notes.md docs/                  # move or rename
rm file.txt                        # delete (no recycle bin!)
rm -r old-dir/                     # delete a directory tree
rm -ri old-dir/                    # ask before each file
cat file | less                    # page through (q to quit, /pattern to search)
head -n 20 file; tail -n 50 file   # first / last lines
tail -f /var/log/nginx/access.log  # follow a growing log (Ctrl-C to stop)
file mystery.bin                   # identify file type by content
stat notes.md                      # inode, size, permissions, timestamps
```

::: danger rm is forever
There is no undo. Be careful with variables and globs: `rm -rf "$DIR"/` with an empty `$DIR` becomes `rm -rf /`. In scripts use `set -u` and `${DIR:?}` (chapter 6). `rm -rf /` itself is refused by GNU rm unless you add `--no-preserve-root`.
:::

## Globbing (wildcards the shell expands)

| Pattern | Matches |
|---|---|
| `*` | any characters (not a leading `.`) |
| `?` | exactly one character |
| `[abc]`, `[0-9]` | one character from the set/range |
| `{jpg,png}` | brace expansion (generates words; not a glob) |
| `**` | any depth (bash: `shopt -s globstar`; zsh: default) |

```bash
ls *.log                 # all .log files here
ls report-202?-*.csv     # report-2025-…, report-2026-…
cp img/*.{jpg,png} out/  # both extensions
echo **/*.py             # every Python file below here (globstar)
```

The **shell** expands globs before the command runs: `rm *.txt` receives a list of filenames. Quote patterns you want the command itself to see: `find . -name '*.txt'`.

## Finding things

```bash
find . -name '*.py' -not -path './.venv/*'          # by name, excluding a dir
find /var/log -type f -mtime -1                      # files modified in the last 24 h
find . -type f -size +100M                           # files bigger than 100 MB
find . -name '*.tmp' -delete                         # delete matches (test without -delete first!)
find . -type f -name '*.sh' -exec chmod +x {} +      # run a command on matches ({} + batches them)
locate nginx.conf                                    # fast, uses a prebuilt index (updatedb)
which python3; type ll                               # where a command comes from / alias or builtin?
grep -rn "TODO" src/                                 # search file contents recursively (chapter 3)
rg "TODO" src/                                       # ripgrep: faster, respects .gitignore
fd '\.py$'                                           # fd: a friendlier find
```

## Links

| | Hard link (`ln a b`) | Symbolic link (`ln -s target link`) |
|---|---|---|
| Points to | the same inode (same data) | a path (a tiny file containing the path) |
| Survives deleting the original | ✅ data stays until the last link is removed | ❌ becomes a dangling link |
| Across filesystems / to directories | ❌ | ✅ |
| Typical use | rare (backups, dedup) | `current -> releases/v42` for atomic deploys, versioned binaries |

```bash
ln -sfn releases/2026-12-03 current   # switch the "current" release atomically (-n: treat link as file)
readlink -f current                    # resolve to the final absolute path
```

## Disk usage

```bash
df -h                    # free space per mounted filesystem
du -sh *                 # size of each item here
du -h --max-depth=1 /var | sort -h      # biggest directories under /var (GNU)
ncdu /                   # interactive explorer (install ncdu)
lsblk                    # block devices and partitions
mount | column -t        # what is mounted where
```

A disk can also be "full" when it runs out of **inodes** (millions of tiny files): check with `df -i`. And deleting a log that a process still holds open does not free space until the process closes it: find them with `lsof | grep deleted`.

## Exercises

1. Create `~/lab/{logs,data,bin}` in one command and a file `~/lab/logs/app-2026-12-01.log`.
2. Find all `.log` files under `/var/log` larger than 10 MB modified in the last 7 days.
3. Show the 5 largest directories inside your home folder.

::: details Solutions
```bash
mkdir -p ~/lab/{logs,data,bin} && touch ~/lab/logs/app-2026-12-01.log
sudo find /var/log -type f -name '*.log' -size +10M -mtime -7
du -sh ~/* 2>/dev/null | sort -rh | head -5
```
:::

## Interview questions

::: details What is the difference between an absolute and a relative path?
An absolute path starts at `/` and is the same from anywhere. A relative path is resolved from the current working directory (`..` parent, `.` current).
:::

::: details Hard link vs soft link?
A hard link is another directory entry for the same inode (same data; survives deleting the original; same filesystem only). A symlink is a separate file containing a path; it breaks if the target moves or is deleted.
:::

::: details The disk is full but du doesn't show large files. Why?
Deleted files still held open by a process (`lsof +L1`), files hidden under a mount point, or inode exhaustion (`df -i`). Restart/HUP the process or truncate the file instead of deleting.
:::

::: details What is /proc?
A virtual filesystem generated by the kernel exposing process (`/proc/<pid>/`) and system information (`/proc/meminfo`, `/proc/cpuinfo`). Tools like ps and top read it.
:::
