# 5. Networking tools

When "the API is down", the cause is often the network: DNS, a firewall, a closed port, TLS, a proxy. These tools let you narrow it down layer by layer.

## Debug from the bottom up

```mermaid
flowchart TB
  A["1 Is the host reachable?<br/>ping, ip route"] --> B["2 Does the name resolve?<br/>dig, getent hosts"]
  B --> C["3 Is the port open?<br/>nc -zv, ss -ltn on the server"]
  C --> D["4 Does TLS work?<br/>openssl s_client, curl -v"]
  D --> E["5 Does the app answer correctly?<br/>curl -i, logs"]
```

## Addresses, interfaces and routes

```bash
ip -br addr                 # interfaces and IPs (brief)
ip route                    # routing table; "default via 192.168.1.1" is the gateway
hostname -I                 # this machine's IPs
cat /etc/resolv.conf        # DNS servers
cat /etc/hosts              # static name overrides (checked before DNS by default)
```

| Range | Meaning |
|---|---|
| `127.0.0.0/8`, `::1` | loopback (this machine only) |
| `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` | private networks (RFC 1918) |
| `0.0.0.0` (in a listen address) | all interfaces |
| `/24` CIDR | 256 addresses (e.g. 10.0.1.0–10.0.1.255) |

A server listening on `127.0.0.1:8000` is reachable only from the same machine (or container!). Listen on `0.0.0.0` to accept external traffic, which is the #1 "works locally, not in Docker" bug.

## DNS

```bash
dig example.com +short              # A records
dig AAAA example.com +short         # IPv6
dig MX gmail.com +short             # mail servers
dig CNAME www.github.com +short
dig @1.1.1.1 example.com            # ask a specific resolver
dig +trace example.com              # follow the delegation from the root servers
getent hosts api.internal           # resolve like applications do (includes /etc/hosts)
```

| Record | Maps | Example |
|---|---|---|
| A / AAAA | name → IPv4 / IPv6 | `api.example.com → 203.0.113.10` |
| CNAME | name → another name | `www → example.netlify.app` |
| MX | domain → mail server | |
| TXT | arbitrary text | SPF, DKIM, domain verification |
| NS | zone → authoritative servers | |

DNS answers are cached for their **TTL**; lower the TTL (e.g. to 60 s) a day before a migration so changes propagate quickly.

## Ports and connections

```bash
ss -ltnp                    # listening TCP sockets with process (sudo for all)
ss -tn state established    # current connections
ss -s                       # summary (count of TIME-WAIT etc.)
nc -zv db.internal 5432     # is the port open from here?
nc -l 9000                  # quick listener for testing
telnet host 25              # legacy, but still handy
```

Well-known ports: 22 SSH, 53 DNS, 80 HTTP, 443 HTTPS, 5432 PostgreSQL, 3306 MySQL, 6379 Redis, 27017 MongoDB, 9092 Kafka. Ports below 1024 need root or `CAP_NET_BIND_SERVICE`.

## curl: the HTTP Swiss army knife

```bash
curl -i https://api.github.com                       # include response headers
curl -sS -o /dev/null -w '%{http_code} %{time_total}s\n' https://example.com
curl -v https://example.com 2>&1 | grep -E '^(\*|<|>)'   # TLS handshake + headers
curl -X POST https://httpbin.org/post \
     -H 'Content-Type: application/json' \
     -d '{"name":"Rahim","city":"Dhaka"}'
curl -u user:pass https://api.example.com/private    # basic auth
curl -H "Authorization: Bearer $TOKEN" https://api.example.com/me
curl -L https://bit.ly/x                             # follow redirects
curl --retry 3 --retry-all-errors -fsS https://example.com/health   # -f: fail on HTTP >= 400
curl --resolve api.example.com:443:203.0.113.10 https://api.example.com   # test a server before DNS points to it
```

Timing breakdown, great for "why is it slow?":

```bash
curl -o /dev/null -sS -w 'dns %{time_namelookup}  connect %{time_connect}  tls %{time_appconnect}  ttfb %{time_starttransfer}  total %{time_total}\n' https://example.com
```

## TLS certificates

```bash
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates
# subject=CN=example.com   issuer=... Let's Encrypt   notAfter=Feb 28 ...
```

Expired certificates and missing intermediate certificates are two of the most common outages. Automate renewal (certbot, Caddy, cloud load balancers) and alert on `notAfter`.

## SSH

```bash
ssh-keygen -t ed25519 -C "junaid@laptop"       # creates ~/.ssh/id_ed25519 (private, 600) and .pub
ssh-copy-id deploy@203.0.113.10                # append your public key to the server's authorized_keys
ssh deploy@203.0.113.10
ssh -J bastion.example.com deploy@10.0.1.5     # jump through a bastion host
ssh -L 5433:localhost:5432 deploy@db-host      # local port forward: localhost:5433 → db-host's postgres
```

```text
# ~/.ssh/config
Host prod
  HostName 203.0.113.10
  User deploy
  IdentityFile ~/.ssh/id_ed25519
  ProxyJump bastion
Host bastion
  HostName bastion.example.com
  User junaid
```

Now `ssh prod` just works. Server hardening basics in `/etc/ssh/sshd_config`: `PasswordAuthentication no`, `PermitRootLogin no`, keys only, plus fail2ban or a VPN/zero-trust access instead of exposing port 22 publicly.

## Copying files

```bash
scp app.tar.gz prod:/opt/releases/                         # simple copy over SSH
rsync -avz --delete ./site/ prod:/var/www/site/            # sync: only changed files, delete removed ones
rsync -avz --dry-run ...                                   # preview first!
```

Trailing slash matters in rsync: `site/` copies the contents, `site` copies the directory itself.

## Firewalls

```bash
sudo ufw default deny incoming     # Ubuntu's simple firewall
sudo ufw allow OpenSSH
sudo ufw allow 443/tcp
sudo ufw enable && sudo ufw status verbose
sudo nft list ruleset              # the underlying nftables rules
```

In the cloud, **security groups** / firewall rules do the same at the network edge. Allow only what is needed: 443 from the internet, 5432 only from the app subnet.

## Exercises

1. Your app on a VM listens on port 8000 but `curl http://VM_IP:8000` from your laptop times out. List what you check, in order.
2. Measure DNS, connect, TLS and time-to-first-byte for `https://github.com`.
3. Create an SSH config entry `staging` that connects as `ubuntu` to `10.0.2.15` through the bastion `bastion.example.com`.

::: details Solutions
1. On the VM: `ss -ltnp | grep 8000` (is it listening, and on `0.0.0.0` not `127.0.0.1`?) → `curl localhost:8000` (does the app answer?) → host firewall (`ufw status`, `nft list ruleset`) → cloud security group/NACL → from the laptop `nc -zv VM_IP 8000` → any proxy/NAT in between.
2. `curl -o /dev/null -sS -w 'dns %{time_namelookup} connect %{time_connect} tls %{time_appconnect} ttfb %{time_starttransfer}\n' https://github.com`
3.
```text
Host staging
  HostName 10.0.2.15
  User ubuntu
  ProxyJump bastion.example.com
```
:::

## Interview questions

::: details What happens when you type a URL and press Enter? (network part)
DNS resolution (browser/OS cache → resolver → root → TLD → authoritative), TCP handshake (or QUIC for HTTP/3), TLS handshake (certificate validation, key exchange), HTTP request, server processing, response, rendering. See the HTTP track for the rest.
:::

::: details What is the difference between 127.0.0.1 and 0.0.0.0 for a server?
Binding to 127.0.0.1 accepts only local connections; binding to 0.0.0.0 accepts connections on all interfaces.
:::

::: details How do you check if a remote port is open?
`nc -zv host port`, `curl -v telnet://host:port`, or `nmap -p port host` (with permission); on the server, `ss -ltnp`.
:::

::: details Why use SSH keys instead of passwords?
Keys are not guessable or brute-forceable like passwords, the private key never leaves your machine, and they can be restricted and revoked per key. Disable password auth on servers.
:::
