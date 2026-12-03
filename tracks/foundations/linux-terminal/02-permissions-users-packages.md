# 2. Users, permissions & packages

## Users and groups

Every process runs as a **user** (UID) with one primary **group** and maybe supplementary groups. Files have an owner and a group. `root` (UID 0) bypasses permission checks.

```bash
whoami; id                         # uid=1000(junaid) gid=1000(junaid) groups=1000(junaid),27(sudo),998(docker)
sudo adduser deploy                # create a user (Debian/Ubuntu; useradd -m on others)
sudo usermod -aG docker deploy     # add to a supplementary group (-a = append, don't forget it!)
sudo passwd -l olduser             # lock an account
getent passwd deploy               # user record (from /etc/passwd or LDAP)
su - deploy                        # become another user (needs their password)
sudo -u postgres psql              # run one command as another user
```

Accounts live in `/etc/passwd` (public info), password hashes in `/etc/shadow` (root-only), groups in `/etc/group`. **Service accounts** (`www-data`, `postgres`) have no login shell (`/usr/sbin/nologin`) and run daemons with minimal rights.

## Permission bits

```text
-rwxr-x---  1 deploy www  2048 Dec  3 app.sh
 └┬┘└┬┘└┬┘
  │  │  └── other: ---  (nothing)
  │  └───── group www: r-x (read, execute)
  └──────── owner deploy: rwx (read, write, execute)
```

| Bit | On a file | On a directory |
|---|---|---|
| `r` (4) | read contents | list names (`ls`) |
| `w` (2) | modify contents | create, delete, rename entries inside |
| `x` (1) | execute as a program | enter it (`cd`) and access entries by name |

Note: deleting a file needs `w` on the **directory**, not the file.

### chmod: symbolic and octal

| Octal | Symbolic | Typical use |
|---|---|---|
| `644` | `rw-r--r--` | regular files, configs |
| `600` | `rw-------` | secrets: SSH private keys, `.env` |
| `755` | `rwxr-xr-x` | scripts, directories |
| `700` | `rwx------` | private directories (`~/.ssh`) |
| `775` / `664` | group-writable | shared project dirs/files |
| `777` | everything for everyone | almost never: a security smell |

```bash
chmod 600 ~/.ssh/id_ed25519        # SSH refuses keys readable by others
chmod +x deploy.sh                 # add execute for everyone (respecting umask)
chmod u+x,g-w,o= file              # symbolic: owner +x, group -w, other none
chmod -R g+rwX shared/             # capital X: execute only on dirs (and already-executable files)
chown deploy:www app.sh            # change owner and group
chown -R www-data:www-data /var/www/site
```

### umask

The default permissions for new files are `666 & ~umask` and for directories `777 & ~umask`. With the common umask `022`, files get `644`, dirs `755`. With `077`, files get `600` (private).

### Special bits

| Bit | Octal | Effect | Example |
|---|---|---|---|
| **setuid** | `4000` | executable runs as the file's owner | `/usr/bin/passwd` (writes /etc/shadow as root) |
| **setgid** | `2000` | on a dir: new files inherit the dir's group | shared team folders |
| **sticky** | `1000` | on a dir: only the owner may delete their files | `/tmp` (`drwxrwxrwt`) |

SUID root binaries are a classic privilege-escalation target: audit with `find / -perm -4000 -type f 2>/dev/null`.

### Beyond rwx

- **ACLs** for per-user rules: `setfacl -m u:alice:rw report.csv`, `getfacl report.csv`.
- **Capabilities** grant one root power without full root: `sudo setcap cap_net_bind_service=+ep ./server` lets a non-root server bind port 80.
- **SELinux / AppArmor**: mandatory access control on RHEL / Ubuntu; check `getenforce` or `aa-status` when "permission denied" makes no sense.

## sudo

```bash
sudo apt update                    # run as root, logged in /var/log/auth.log
sudo -i                            # root shell (use sparingly)
sudo visudo                        # edit /etc/sudoers safely (syntax-checked)
# /etc/sudoers.d/deploy: allow one command without a password
deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart myapp
```

Principle of **least privilege**: services as dedicated users, sudo only for specific commands, no shared root password.

## Package management

| Distro family | Tool | Install | Search | Update everything |
|---|---|---|---|---|
| Debian / Ubuntu | `apt` | `sudo apt install nginx` | `apt search nginx` | `sudo apt update && sudo apt upgrade` |
| Fedora / RHEL / Rocky | `dnf` | `sudo dnf install nginx` | `dnf search nginx` | `sudo dnf upgrade` |
| Alpine (containers) | `apk` | `apk add --no-cache curl` | `apk search curl` | `apk upgrade` |
| Arch | `pacman` | `sudo pacman -S nginx` | `pacman -Ss nginx` | `sudo pacman -Syu` |
| macOS | Homebrew | `brew install jq` | `brew search jq` | `brew upgrade` |

```bash
apt show nginx                     # details and dependencies
dpkg -L nginx | head               # files installed by a package
dpkg -S /usr/sbin/nginx            # which package owns this file?
apt list --upgradable
sudo unattended-upgrades --dry-run # automatic security updates (enable on servers!)
```

Language package managers (npm, pip/uv, Maven) install per project; avoid `sudo pip install` into the system Python (modern distros block it: PEP 668 "externally managed environment"). Use a virtualenv/uv or `pipx` for CLI tools.

## Exercises

1. Create a directory `/srv/shared` where members of group `devs` can create files, new files automatically belong to `devs`, and nobody can delete another person's files.
2. A script fails with `Permission denied` when run as `./deploy.sh`. List three possible causes.
3. What permissions does a new file get with umask `027`?

::: details Solutions
```bash
sudo groupadd devs
sudo mkdir -p /srv/shared
sudo chown root:devs /srv/shared
sudo chmod 3775 /srv/shared        # 2000 setgid + 1000 sticky + 775
```
2. Missing execute bit (`chmod +x`); the filesystem is mounted `noexec` (common for /tmp); no `x` on a parent directory; the shebang interpreter is missing (that gives "bad interpreter" instead); SELinux/AppArmor denial.
3. `666 & ~027` = `640` (`rw-r-----`). Directories: `750`.
:::

## Interview questions

::: details Explain chmod 755 and 644.
755: owner rwx, group r-x, others r-x (scripts, directories). 644: owner rw-, group r--, others r-- (regular files).
:::

::: details What does the x bit mean on a directory?
Permission to traverse it: cd into it and access entries by name. Without x you cannot open files inside even if you know their names; r alone only lists names.
:::

::: details What is the sticky bit?
On a directory, it restricts deletion/renaming of files to their owner (or root), even if others have write permission on the directory. Used on /tmp.
:::

::: details What is setuid and why is it risky?
An executable with setuid runs with its owner's privileges. If owned by root and exploitable, it gives attackers root.
:::

::: details Why shouldn't services run as root?
If compromised, the attacker gets full control. A dedicated unprivileged user limits the blast radius; use capabilities or a reverse proxy for privileged ports.
:::
