"""Shared local, Git hook, and CI entry point for project verification."""

import argparse
import html
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import socket
import struct
import subprocess
import sys
import time
import uuid
import zlib


ROOT = Path(__file__).resolve().parents[1]
LOCAL_MONGO = "mongodb://127.0.0.1:27017"
SOURCE_DIRS = {"apps", "packages", "e2e", "scripts", ".github", ".husky"}
SOURCE_ROOT = {
    ".editorconfig", ".env.example", ".gitattributes", ".gitignore", ".npmrc",
    ".nvmrc", ".prettierignore",
    ".prettierrc", ".prettierrc.json", "README.md", "LICENSE", "package.json",
    "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.json", "tsconfig.base.json",
    "commitlint.config.js", "eslint.config.js", "install-hooks.mjs",
    "lint-staged.config.js", "playwright.config.ts", "compose.yml",
    "docker-compose.yml", "compose.yaml",
}
BLOCKED_DIRS = {
    ".agents", ".aws", ".codex", ".media", ".wrangler", "node_modules", "dist", "coverage",
    "test-results", "playwright-report", "__pycache__",
}
SECRET = re.compile(
    rb"-----BEGIN [A-Z ]*PRIVATE KEY-----|"
    rb"(?i:\b(?:CLOUDFLARE_API_TOKEN|CF_API_TOKEN|CLOUDFLARE_API_KEY|CF_API_KEY)"
    rb"[\"']?\s*[:=]\s*[\"']?[a-z0-9_-]{24,})|"
    rb"mongodb(?:\+srv)?://[^/\s:@]+:[^/\s@]+@|"
    rb"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|"
    rb"xkeysib-[A-Za-z0-9-]{25,}|re_[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16})\b"
)


class VerificationError(RuntimeError):
    pass


def git(*args):
    result = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, check=True)
    return result.stdout


def output(*args):
    return git(*args).decode("utf-8", errors="replace").strip()


def pnpm_command():
    package_runner = os.environ.get("npm_execpath", "")
    if Path(package_runner).suffix in {".cjs", ".mjs", ".js"}:
        return ["node", package_runner]
    if Path(package_runner).suffix == ".exe" and Path(package_runner).is_file():
        return [package_runner]
    executable = shutil.which("pnpm.cmd" if os.name == "nt" else "pnpm")
    if not executable:
        raise VerificationError("pnpm is unavailable on PATH.")
    return [executable]


def pnpm(*args, env=None):
    subprocess.run([*pnpm_command(), *args], cwd=ROOT, env=env, check=True)


def test_environment():
    configured = os.environ.get("MVP_TEST_MONGODB_URI", "")
    if configured and not re.fullmatch(
        r"mongodb://(?:localhost|127\.0\.0\.1)(?::27017)?/?", configured
    ):
        raise VerificationError("Verification requires MongoDB on local port 27017.")
    env = {
        **os.environ,
        "MVP_TEST_MONGODB_URI": LOCAL_MONGO,
        "MONGODB_URI": LOCAL_MONGO,
        "MONGODB_DATABASE": "oboe_schema_verify_test",
        "BETTER_AUTH_SECRET": "local-verification-only-not-a-production-secret",
        "EMAIL_API_KEY": "",
        "EMAIL_FROM": "",
        "BREVO_API_KEY": "",
        "BREVO_FROM": "",
        "EMAIL_PROVIDER": "resend",
        "R2_ACCOUNT_ID": "",
        "R2_ACCESS_KEY_ID": "",
        "R2_SECRET_ACCESS_KEY": "",
        "R2_BUCKET_NAME": "",
        "R2_PUBLIC_BASE_URL": "",
        "WEB_ORIGIN": "http://localhost:5173",
        "BETTER_AUTH_URL": "http://localhost:3000",
        "VITE_API_BASE_URL": "http://localhost:3000",
    }
    env.pop("NODE_ENV", None)
    return env


def check_environment(with_browser=False):
    if sys.version_info < (3, 12):
        raise VerificationError("Use Python 3.12 or newer.")
    node = subprocess.check_output(["node", "--version"], text=True).strip()
    if int(node.removeprefix("v").split(".")[0]) not in (24, 25, 26):
        raise VerificationError("Use a supported Node.js version (24–26).")
    expected = json.loads((ROOT / "package.json").read_text("utf-8"))["packageManager"]
    version = subprocess.check_output([*pnpm_command(), "--version"], text=True).strip()
    if f"pnpm@{version}" != expected:
        raise VerificationError(f"Use {expected}; found pnpm@{version}.")
    if with_browser:
        try:
            with socket.create_connection(("127.0.0.1", 27017), timeout=3):
                pass
        except OSError as error:
            raise VerificationError("Start local MongoDB with pnpm db:start.") from error
        subprocess.run(
            ["node", "--input-type=module", "-e",
             "import { existsSync } from 'node:fs';"
             "import { chromium } from '@playwright/test';"
             "if (!existsSync(chromium.executablePath())) {"
             " console.error('Install Chromium: pnpm exec playwright install chromium');"
             " process.exit(1); }"],
            cwd=ROOT, check=True,
        )
    print(f"Python {sys.version.split()[0]}, Node {node}, pnpm {version}", flush=True)


def allowed_source(name):
    path = PurePosixPath(name)
    if not path.parts or path.is_absolute():
        return False
    if any(part.lower() in BLOCKED_DIRS or part == ".." for part in path.parts):
        return False
    if name == ".env.example":
        return True
    if path.name.lower().startswith((".env", ".dev.vars")) or path.suffix.lower() in {".pem", ".key", ".pfx"}:
        return False
    if len(path.parts) == 1:
        return name in SOURCE_ROOT
    return path.parts[0] in SOURCE_DIRS and not (
        path.parts[0] in {"scripts", "e2e", ".github", ".husky"}
        and (path.suffix.lower() in {".png", ".zip", ".log"} or path.name == "report.json")
    )


def audit_git(base=None, head=None, snapshot=False):
    scope = [base, head] if base and head else ["--cached"]
    if subprocess.run(
        ["git", "diff", "--check", *scope], cwd=ROOT, capture_output=True
    ).returncode:
        raise VerificationError("Git diff contains whitespace or conflict-marker errors.")
    raw_paths = git("ls-files", "-z") if snapshot else git(
        "diff", "--name-only", "--diff-filter=ACMR", "-z", *scope
    )
    paths = [path.decode("utf-8") for path in raw_paths.split(b"\0") if path]
    problems = []
    candidates = []
    for path in paths:
        if allowed_source(path) and not any(character in path for character in "\r\n"):
            candidates.append(path)
        else:
            problems.append(f"Outside the approved source scope: {path!r}")
    if candidates:
        objects = subprocess.run(
            ["git", "cat-file", "--batch"], cwd=ROOT, capture_output=True, check=True,
            input="".join(f"{head or ''}:{path}\n" for path in candidates).encode("utf-8"),
        ).stdout
    cursor = 0
    for path in candidates:
        header_end = objects.find(b"\n", cursor)
        header = objects[cursor:header_end].split(b" ")
        if header_end < 0 or len(header) != 3 or header[1] != b"blob":
            raise VerificationError(f"Could not inspect source blob: {path}")
        start = header_end + 1
        cursor = start + int(header[2]) + 1
        blob = objects[start:cursor - 1]
        if b"\0" in blob:
            continue
        if SECRET.search(blob):
            problems.append(f"Possible credential in {path}")
        if path == ".env.example":
            for line in blob.decode("utf-8").splitlines():
                key, _, value = line.partition("=")
                if key in {
                    "BETTER_AUTH_SECRET", "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID",
                    "R2_SECRET_ACCESS_KEY", "EMAIL_API_KEY", "BREVO_API_KEY",
                    "EMAIL_FROM", "BREVO_FROM",
                    "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_API_KEY", "CF_API_TOKEN", "CF_API_KEY",
                } and value.strip().strip("'\""):
                    problems.append(f".env.example must leave {key} empty")
                if key == "MONGODB_URI" and not re.fullmatch(
                    r"mongodb://127\.0\.0\.1:27017/[a-zA-Z0-9_]+_dev", value
                ):
                    problems.append(".env.example must use the local MongoDB example")
    if problems:
        raise VerificationError("\n".join(problems))
    print("Git scope and credential patterns checked.", flush=True)


def check_hooks():
    if output("config", "--get", "core.hooksPath") != ".husky/_":
        raise VerificationError("Run pnpm prepare to install the project Git hooks.")
    for hook in ("pre-commit", "commit-msg", "pre-push"):
        if not (ROOT / ".husky" / "_" / hook).is_file():
            raise VerificationError(f"Husky hook missing: {hook}")


def verify_png(path):
    data = path.read_bytes()
    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
        return False
    cursor, image_data = 8, False
    while cursor + 12 <= len(data):
        length = struct.unpack_from(">I", data, cursor)[0]
        end = cursor + length + 12
        if end > len(data):
            return False
        kind = data[cursor + 4:cursor + 8]
        if zlib.crc32(data[cursor + 4:end - 4]) != struct.unpack_from(">I", data, end - 4)[0]:
            return False
        if cursor == 8:
            if kind != b"IHDR" or length != 13 or not all(
                struct.unpack_from(">II", data, cursor + 8)
            ):
                return False
        if kind == b"IDAT" and length:
            image_data = True
        if kind == b"IEND":
            return length == 0 and image_data and end == len(data)
        cursor = end
    return False


def browser_tests(suite):
    for spec in suite.get("specs", []):
        yield from spec.get("tests", [])
    for child in suite.get("suites", []):
        yield from browser_tests(child)


def audit_ui(run, manifest):
    report = json.loads((run / "playwright.json").read_text("utf-8"))
    stats = report["stats"]
    if stats["expected"] < 1 or any(stats[key] for key in ("unexpected", "flaky", "skipped")):
        raise VerificationError("Playwright reported failed, flaky, skipped, or no tests.")
    browser_dir = (run / "browser").resolve()
    required = {
        (project, state)
        for project in manifest["projects"]
        for states in manifest["specs"].values()
        for state in states
    }
    found, problems = {}, []
    for test in browser_tests(report):
        for result in test["results"]:
            if result["status"] != "passed":
                continue
            for attachment in result.get("attachments", []):
                name = attachment["name"]
                if not name.startswith("ui:"):
                    continue
                key = (test["projectName"], name.removeprefix("ui:"))
                if key not in required:
                    continue
                location = Path(attachment.get("path", "")).resolve()
                if (
                    attachment.get("contentType") != "image/png"
                    or not location.is_relative_to(browser_dir)
                    or not location.is_file()
                    or not verify_png(location)
                    or key in found
                ):
                    problems.append(f"Invalid or duplicate evidence: {' / '.join(key)}")
                    continue
                found[key] = location.relative_to(run.resolve()).as_posix()
    problems.extend(f"Missing evidence: {' / '.join(key)}" for key in sorted(required - found.keys()))
    if problems:
        raise VerificationError("\n".join(problems))
    return [
        {"project": project, "state": state, "image": found[(project, state)]}
        for project, state in sorted(found)
    ]


def run_browser(run, ui_only):
    manifest = json.loads((ROOT / "e2e" / "ui-coverage.json").read_text("utf-8"))
    env = {
        **test_environment(),
        "PLAYWRIGHT_JSON_OUTPUT_FILE": str(run / "playwright.json"),
    }
    specs = list(manifest["specs"]) if ui_only else []
    pnpm("exec", "playwright", "test", "--reporter=line,json",
         "--output", str(run / "browser"), *specs, env=env)
    return audit_ui(run, manifest)


def browser_failures(run):
    """Keep diagnostic output limited to test coordinates and local evidence."""
    try:
        suites = json.loads((run / "playwright.json").read_text("utf-8"))["suites"]
        failures = []
        while suites:
            suite = suites.pop()
            suites.extend(suite.get("suites", []))
            for spec in suite.get("specs", []):
                name = spec["file"].replace("\\", "/").removeprefix("e2e/")
                line = spec["line"]
                if not re.fullmatch(r"(?:[\w-]+/)*[\w.-]+\.spec\.ts", name) or type(line) is not int or line < 1:
                    continue
                for test in spec.get("tests", []):
                    project = test.get("projectName")
                    if project not in ("desktop", "mobile") or test.get("status") != "unexpected":
                        continue
                    files = []
                    for result in test.get("results", []):
                        for item in result.get("attachments", []):
                            if item.get("name") not in ("trace", "screenshot") or not item.get("path"):
                                continue
                            path = Path(item["path"]).resolve()
                            if (path.is_relative_to((run / "browser").resolve()) and path.is_file()
                                    and path.suffix in (".png", ".zip")):
                                files.append(path.relative_to(run.resolve()).as_posix())
                    failures.append({
                        "reproduce": f"pnpm exec playwright test e2e/{name}:{line} --project={project} --workers=1 --trace on",
                        "files": files,
                    })
        return failures
    except (ValueError, KeyError, OSError, AttributeError, TypeError):
        return []


def write_report(run, report):
    (run / "report.json").write_text(json.dumps(report, indent=2), "utf-8")
    rows = []
    for step in report["checks"]:
        detail = html.escape(f'{step["name"]} / {step["status"]} / {step.get("seconds", "-")} s')
        if step.get("reproduce"):
            detail += '<br><code>' + html.escape(step["reproduce"]) + '</code>'
        rows.append(f'<li>{detail}</li>')
    for failure in report.get("failures", []):
        links = " ".join(f'<a href="{html.escape(path)}">{html.escape(Path(path).name)}</a>'
                         for path in failure["files"])
        rows.append(f'<li><code>{html.escape(failure["reproduce"])}</code> {links}</li>')
    for entry in report["evidence"]:
        image = html.escape(entry["image"], quote=True)
        caption = html.escape(f'{entry["project"]} / {entry["state"]}')
        rows.append(f'<li><a href="{image}">{caption}</a></li>')
    title = html.escape(report["status"])
    (run / "index.html").write_text(
        f'<!doctype html><meta charset="utf-8"><title>Verification</title>'
        f'<h1>Verification: {title}</h1><p><a href="report.json">Check results</a> · '
        '<a href="playwright.json">Playwright data</a></p>'
        '<p>Screenshot coverage is automated. Review the images for visual quality.</p>'
        f'<ul>{"".join(rows)}</ul>',
        "utf-8",
    )


def verify(profile, base, head, require_hooks):
    run = Path("test-results") / "verification" / uuid.uuid4().hex
    run = ROOT / run
    run.mkdir(parents=True)
    report = {
        "commit": output("rev-parse", "HEAD"),
        "git_status": output("status", "--short"),
        "profile": profile,
        "status": "running",
        "checks": [],
        "evidence": [],
    }
    env = test_environment
    tasks = [("environment", lambda: check_environment(profile != "quick"))]
    if require_hooks:
        tasks.append(("hooks", check_hooks))
    if profile != "ui":
        tasks.extend([
            ("git", lambda: audit_git(base, head)),
            ("typecheck", lambda: pnpm("typecheck", env=env())),
            ("lint", lambda: pnpm("lint", env=env())),
            ("boundaries", lambda: subprocess.run(
                ["node", "scripts/check-boundaries.mjs"], cwd=ROOT, check=True
            )),
            ("format", lambda: pnpm("format:check", env=env())),
            ("verification-unit", lambda: subprocess.run(
                [sys.executable, "-B", "-m", "unittest", "discover",
                 "-s", "scripts", "-p", "test_verify.py"], cwd=ROOT, check=True
            )),
        ])
        if base and head:
            tasks.append(("commit-convention", lambda: pnpm(
                "exec", "commitlint", "--from", base, "--to", head
            )))
    if profile == "all":
        tasks.extend([
            ("database", lambda: pnpm("db:verify", env={**env(), "NODE_ENV": "test"})),
            ("unit-api", lambda: pnpm("test", env=env())),
            ("build", lambda: pnpm("build", env=env())),
            ("cloudflare-guest", lambda: pnpm("cf:test", env=env())),
            ("cloudflare-connected", lambda: pnpm("cf:connected:build", env=env())),
        ])
    if profile != "quick":
        tasks.append(("browser", lambda: run_browser(run, profile == "ui")))
    try:
        for name, task in tasks:
            step = {"name": name, "status": "running"}
            report["checks"].append(step)
            start = time.monotonic()
            print(f"\n--- {name} ---", flush=True)
            try:
                result = task()
                if name == "browser":
                    report["evidence"] = result
                step["status"] = "passed"
            except (VerificationError, subprocess.SubprocessError, OSError, ValueError, KeyError) as error:
                step["status"] = "failed"
                step["error"] = str(error)
                step["reproduce"] = {
                    "typecheck": "pnpm typecheck", "lint": "pnpm lint", "format": "pnpm format:check",
                    "build": "pnpm build", "boundaries": "node scripts/check-boundaries.mjs",
                    "browser": "pnpm test:e2e", "cloudflare-guest": "pnpm cf:test",
                    "cloudflare-connected": "pnpm cf:connected:build",
                }.get(name, f"python scripts/verify.py {profile}")
                print(f"Reproduce ({name}): {step['reproduce']}", flush=True)
                if name == "browser":
                    report["failures"] = browser_failures(run)
                    for failure in report["failures"]:
                        print(f"Reproduce: {failure['reproduce']}", flush=True)
                raise
            finally:
                step["seconds"] = round(time.monotonic() - start, 2)
        report["status"] = "passed"
    finally:
        if report["status"] != "passed":
            report["status"] = "failed"
            attempted = {step["name"] for step in report["checks"]}
            report["checks"].extend(
                {"name": name, "status": "not-run"}
                for name, _ in tasks if name not in attempted
            )
        write_report(run, report)
        print(f"Verification report: {run / 'index.html'}", flush=True)


def main():
    if sys.argv[1:2] == ["pre-push"]:
        current = output("rev-parse", "HEAD")
        updates = [line.split() for line in sys.stdin if line.strip()]
        branches = [entry for entry in updates if entry[0] != "(delete)"]
        if not branches:
            return
        if len(branches) != 1 or branches[0][1] != current:
            raise VerificationError("Push one checked-out, verified revision at a time.")
        if output("status", "--porcelain"):
            raise VerificationError("Commit or separate pending changes before pushing.")
        # Compare against the remote default branch for new branches.
        remote_base = branches[0][3]
        base = remote_base if remote_base.strip("0") else output(
            "merge-base", current, "origin/main"
        )
        verify("all", base, current, True)
        return
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("quick", "all", "ui", "pre-commit", "commit-msg", "git", "env"))
    parser.add_argument("message", nargs="?")
    parser.add_argument("--base")
    parser.add_argument("--head")
    parser.add_argument("--snapshot", action="store_true", help="Inspect every file in the Git index")
    args = parser.parse_args()
    if args.snapshot and (args.command != "git" or args.base or args.head):
        parser.error("--snapshot requires git without --base or --head")
    if bool(args.base) != bool(args.head):
        parser.error("Provide --base and --head together.")
    if args.command == "pre-commit":
        audit_git()
        pnpm("exec", "lint-staged")
        pnpm("typecheck")
        audit_git()
    elif args.command == "commit-msg":
        if not args.message:
            parser.error("commit-msg requires the Git message file.")
        pnpm("exec", "commitlint", "--edit", args.message)
    elif args.command == "git":
        audit_git(args.base, args.head, args.snapshot)
    elif args.command == "env":
        check_environment(True)
    else:
        verify(args.command, args.base, args.head, False)


if __name__ == "__main__":
    try:
        main()
    except (VerificationError, subprocess.SubprocessError, OSError, ValueError, KeyError) as error:
        print(f"Verification failed: {error}", file=sys.stderr)
        sys.exit(1)
