"""Real `git commit` runs through .githooks/pre-commit.

Run: python3 -I scripts/test_pre_commit.py
Violating strings are assembled at runtime so this file passes its own check.
"""
import os
import shutil
import subprocess
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEAKING_COMMIT = "d65eec4"  # pushed a real Tailscale IPv4 and IPv6 in docs/plan*.md


def run(cwd, *args, check=True):
    return subprocess.run(args, cwd=cwd, capture_output=True, text=True, check=check)


class Repo:
    def __init__(self, path):
        self.path = path
        for rel in (".githooks/pre-commit", "scripts/check_public_safety.py", "scripts/check_doc_codes.py"):
            os.makedirs(os.path.join(path, os.path.dirname(rel)), exist_ok=True)
            shutil.copy2(os.path.join(ROOT, rel), os.path.join(path, rel))
        self.git("config", "core.hooksPath", ".githooks")
        self.git("config", "user.name", "t")
        self.git("config", "user.email", "t@example.com")

    def git(self, *args, check=True):
        return run(self.path, "git", *args, check=check)

    def head(self):
        return self.git("rev-parse", "HEAD", check=False).stdout.strip()

    def commit(self, rel, text):
        os.makedirs(os.path.join(self.path, os.path.dirname(rel)), exist_ok=True)
        with open(os.path.join(self.path, rel), "w", encoding="utf-8") as f:
            f.write(text)
        self.git("add", rel)
        before = self.head()
        r = self.git("commit", "-q", "-m", "x", check=False)
        return r.returncode == 0 and self.head() != before, r.stderr


class TempRepos(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp)

    def fresh(self):
        path = os.path.join(self.tmp, "r")
        run(self.tmp, "git", "init", "-q", path)
        return Repo(path)


class PublicSafety(TempRepos):
    def test_replayed_leaking_commit_is_rejected(self):
        path = os.path.join(self.tmp, "clone")
        run(self.tmp, "git", "clone", "-q", "--no-checkout", ROOT, path)
        run(path, "git", "checkout", "-q", f"{LEAKING_COMMIT}^")
        repo = Repo(path)
        repo.git("cherry-pick", "--no-commit", LEAKING_COMMIT)
        before = repo.head()
        r = repo.git("commit", "-q", "-m", "replay", check=False)
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(repo.head(), before)
        self.assertIn("docs/plan.md:41", r.stderr)
        self.assertIn("docs/plan-review.md:106", r.stderr)

    def test_each_kind_of_leak_is_rejected(self):
        leaks = {
            "tailscale ipv4": "100." + "101.7.8",
            "lan ipv4": "192." + "168.0.42",
            "public ipv4": "url http://" + "93.184." + "216.34" + ":8765",
            "tailscale ipv6": "[fd7a:115c:a1e0::" + "1234:abcd]",
            "tailnet": "myhost." + "tail9f3c2" + ".ts.net",
            "github": "gh" + "p_" + "A" * 36,
            "openai": "s" + "k-proj-" + "b" * 48,
            "hf": "h" + "f_" + "c" * 34,
            "tskey": "tskey" + "-auth-" + "kXYZ1234567890",
            "bearer": "Authorization: Bear" + "er " + "d" * 40,
            "private key": "-----BEGIN " + "OPENSSH PRIVATE KEY-----",
        }
        repo = self.fresh()
        self.assertTrue(repo.commit("seed.md", "seed\n")[0])
        for name, leak in leaks.items():
            with self.subTest(name):
                ok, err = repo.commit("leak.md", f"line {name}: {leak}\n")
                self.assertFalse(ok, err)
                self.assertIn("leak.md:1", err)
                repo.git("reset", "-q", "--hard")

    def test_placeholders_and_untouched_lines_pass(self):
        repo = self.fresh()
        text = (
            "http://127.0.0.1:8765 0.0.0.0 100.64.0.10 10.0.0.20 [fd7a:115c:a1e0::10] 100.64.0.0/10 "
            "https://myhost.tailnet-example.ts.net *.ts.net Bearer <token> v4.5.7 1.2.3.4.5\n"
        )
        ok, err = repo.commit("ok.md", text)
        self.assertTrue(ok, err)

    def test_tracked_tree_is_clean(self):
        r = run(ROOT, "python3", "-I", "scripts/check_public_safety.py", "--all", check=False)
        self.assertEqual(r.returncode, 0, r.stderr)


class DocCodes(TempRepos):
    def test_old_plan_and_task_file_are_rejected(self):
        repo = self.fresh()
        old_plan = run(ROOT, "git", "show", f"{LEAKING_COMMIT}:docs/plan.md").stdout
        safe_plan = "\n".join(l for l in old_plan.splitlines() if "100." not in l and "fd7a" not in l)
        ok, err = repo.commit("docs/plan.md", safe_plan)
        self.assertFalse(ok, err)
        self.assertIn("docs/plan.md:", err)
        self.assertIn("'R" + "0'", err)
        repo.git("reset", "-q", "--hard")
        ok, err = repo.commit("docs/tasks/" + "R" + "0.md", "khung dự án\n")
        self.assertFalse(ok, err)
        self.assertIn("file name has a code", err)

    def test_each_kind_of_code_is_rejected(self):
        codes = ["R" + "0", "S" + "1", "F" + "1b", "F" + "12", "E" + "8", "D" + "12", "Q" + "6", "p" + "7-remote"]
        repo = self.fresh()
        self.assertTrue(repo.commit("seed.md", "seed\n")[0])
        for code in codes:
            with self.subTest(code):
                ok, err = repo.commit("docs/x.md", f"xem {code} ở đây\n")
                self.assertFalse(ok, err)
                self.assertIn(f"docs/x.md:1: '{code}", err)
                repo.git("reset", "-q", "--hard")

    def test_chip_name_does_not_hide_plan_codes(self):
        repo = self.fresh()
        ok, err = repo.commit("docs/hardware.md", "Mac M1 Pro (Apple M1 Pro)\n")
        self.assertTrue(ok, err)
        ok, err = repo.commit("docs/hardware.md", "Mac M1 Pro: xem M1\n")
        self.assertFalse(ok, err)
        self.assertEqual(err.count("'M1'"), 1, err)

    def test_archive_and_plain_text_pass(self):
        repo = self.fresh()
        ok, err = repo.commit("docs/archive/old.md", "R" + "0 S" + "1 p" + "7-remote\n")
        self.assertTrue(ok, err)
        ok, err = repo.commit("docs/ok.md", "p95 p50 2× v4.5.7 IPv6 MV3 Chrome 137 1e−9 PR #2 q4 0x7f.1\n")
        self.assertTrue(ok, err)
        ok, err = repo.commit("notes.txt", "S" + "1 in a non-doc file\n")
        self.assertTrue(ok, err)

    def test_working_tree_docs_are_clean(self):
        r = run(ROOT, "python3", "-I", "scripts/check_doc_codes.py", "--all", check=False)
        self.assertEqual(r.returncode, 0, r.stdout)


if __name__ == "__main__":
    unittest.main()
