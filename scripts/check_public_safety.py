#!/usr/bin/env python3
"""Block tokens, real IPs and tailnet names from entering this public repo.

  check_public_safety.py --staged        lines added in the index (pre-commit hook)
  check_public_safety.py --commit REV    lines added by commit REV
  check_public_safety.py --all           every line of every tracked file
"""
import ipaddress
import re
import subprocess
import sys

PLACEHOLDER_HINT = (
    "dùng placeholder: IP Tailscale 100.64.0.10 hoặc fd7a:115c:a1e0::10, IP LAN 10.0.0.20, "
    "tên máy myhost, tailnet tailnet-example (myhost.tailnet-example.ts.net), token <token>"
)

ALLOWED_IPS = {
    ipaddress.ip_address(a)
    for a in (
        "100.64.0.10",
        "100.64.0.11",
        "10.0.0.20",
        "fd7a:115c:a1e0::10",
        # Example targets in the URL-classification cases of docs/plan.md.
        "192.168.1.5",
        "169.254.10.20",
        "172.32.0.1",
        "8.8.8.8",
    )
}
ALLOWED_NETS = [
    ipaddress.ip_network(n)
    for n in ("127.0.0.0/8", "0.0.0.0/32", "192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24", "2001:db8::/32")
]
ALLOWED_TAILNETS = {"tailnet-example"}

# Vendored TLC output whose JVM version string looks like an IPv4 address.
IGNORED_PATH_PREFIXES = (".agents/skills/statechart/scripts/test/corpus/",)

IPV4 = re.compile(r"(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?:/\d{1,2})?(?!\.?\d)")
TAILSCALE_V6 = re.compile(r"(?i)\bfd7a:115c:a1e0:[0-9a-f:]*[0-9a-f](?:/\d{1,3})?")
TS_NET = re.compile(r"(?i)\b([a-z0-9-]+)\.ts\.net\b")
TOKENS = [
    ("GitHub token", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})")),
    ("OpenAI/Anthropic key", re.compile(r"\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}")),
    ("Hugging Face token", re.compile(r"\bhf_[A-Za-z0-9]{30,}")),
    ("Tailscale auth key", re.compile(r"\btskey-[a-z]+-[A-Za-z0-9-]{10,}")),
    ("AWS access key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_-]{35}")),
    ("Slack token", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}")),
    ("private key", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("Bearer token", re.compile(r"\bBearer\s+[A-Za-z0-9._~+/=-]{20,}")),
]


def ip_violation(text):
    try:
        net = ipaddress.ip_network(text, strict=False)
    except ValueError:
        return False
    if "/" in text:
        if net.network_address != ipaddress.ip_address(text.split("/")[0]):
            return True
        return False
    addr = net.network_address
    return addr not in ALLOWED_IPS and not any(addr in n for n in ALLOWED_NETS)


def violations(line):
    for m in IPV4.finditer(line):
        if ip_violation(m.group(0)):
            yield f"IP thật {m.group(0)}"
    for m in TAILSCALE_V6.finditer(line):
        if ip_violation(m.group(0)):
            yield f"IP Tailscale thật {m.group(0)}"
    for m in TS_NET.finditer(line):
        if m.group(1).lower() not in ALLOWED_TAILNETS:
            yield f"tên tailnet thật {m.group(0)}"
    for name, rx in TOKENS:
        for m in rx.finditer(line):
            yield f"{name} {m.group(0)[:12]}…"


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True, text=True, errors="replace").stdout


def added_lines(diff):
    path, lineno = None, 0
    for raw in diff.splitlines():
        if raw.startswith("+++ "):
            path = raw[6:] if raw.startswith("+++ b/") else None
        elif raw.startswith("@@"):
            lineno = int(re.search(r"\+(\d+)", raw).group(1))
        elif raw.startswith("+") and path:
            yield path, lineno, raw[1:]
            lineno += 1
        elif not raw.startswith("-") and path:
            lineno += 1


def all_lines():
    for path in git("ls-files", "-z").split("\0"):
        if not path:
            continue
        try:
            with open(path, encoding="utf-8") as f:
                for i, line in enumerate(f, 1):
                    yield path, i, line
        except (UnicodeDecodeError, IsADirectoryError, FileNotFoundError):
            continue


def main(argv):
    if argv[:1] == ["--staged"]:
        lines = added_lines(git("diff", "--cached", "-U0", "--no-color", "--no-ext-diff", "--diff-filter=ACMR"))
    elif argv[:1] == ["--commit"] and len(argv) == 2:
        lines = added_lines(git("show", "--format=", "-U0", "--no-color", "--no-ext-diff", "--diff-filter=ACMR", argv[1]))
    elif argv == ["--all"]:
        lines = all_lines()
    else:
        print(__doc__, file=sys.stderr)
        return 2
    found = 0
    for path, lineno, line in lines:
        if path.startswith(IGNORED_PATH_PREFIXES):
            continue
        for v in violations(line):
            print(f"{path}:{lineno}: {v}", file=sys.stderr)
            found += 1
    if found:
        print(f"\nRepo public: {found} chỗ lộ thông tin. Sửa rồi commit lại; {PLACEHOLDER_HINT}.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
