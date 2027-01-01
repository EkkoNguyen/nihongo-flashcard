import json
from pathlib import Path
import struct
import tempfile
import unittest
import zlib

from verify import SECRET, VerificationError, allowed_source, audit_ui, verify_png


def png():
    def chunk(kind, data):
        return (
            struct.pack(">I", len(data)) + kind + data
            + struct.pack(">I", zlib.crc32(kind + data))
        )

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 0, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(b"\x00\x00"))
        + chunk(b"IEND", b"")
    )


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.run = Path(directory.name) / "current"
        self.browser = self.run / "browser"
        self.browser.mkdir(parents=True)
        self.manifest = {
            "projects": ["desktop", "mobile"],
            "specs": {"e2e/example.spec.ts": ["login"]},
        }

    def attachment(self, project, location=None):
        location = location or self.browser / f"{project}.png"
        location.write_bytes(png())
        return {
            "projectName": project,
            "results": [{"status": "passed", "attachments": [{
                "name": "ui:login",
                "contentType": "image/png",
                "path": str(location),
            }]}],
        }

    def report(self, *tests, skipped=0):
        (self.run / "playwright.json").write_text(json.dumps({
            "stats": {"expected": len(tests), "skipped": skipped, "flaky": 0, "unexpected": 0},
            "suites": [{"suites": [{"specs": [{"tests": tests}]}]}],
        }), "utf-8")

    def test_reports_both_current_viewports(self):
        self.report(self.attachment("desktop"), self.attachment("mobile"))
        self.assertEqual(
            [entry["image"] for entry in audit_ui(self.run, self.manifest)],
            ["browser/desktop.png", "browser/mobile.png"],
        )

    def test_blocks_missing_or_skipped_viewport(self):
        desktop = self.attachment("desktop")
        self.report(desktop)
        with self.assertRaisesRegex(VerificationError, "Missing evidence: mobile"):
            audit_ui(self.run, self.manifest)
        self.report(desktop, self.attachment("mobile"), skipped=1)
        with self.assertRaisesRegex(VerificationError, "skipped"):
            audit_ui(self.run, self.manifest)

    def test_blocks_evidence_from_previous_run(self):
        old = self.run.parent / "old-mobile.png"
        self.report(self.attachment("desktop"), self.attachment("mobile", old))
        with self.assertRaisesRegex(VerificationError, "Invalid or duplicate"):
            audit_ui(self.run, self.manifest)

    def test_blocks_corrupt_and_duplicate_evidence(self):
        desktop, mobile = self.attachment("desktop"), self.attachment("mobile")
        self.report(desktop, mobile, mobile)
        with self.assertRaisesRegex(VerificationError, "Invalid or duplicate"):
            audit_ui(self.run, self.manifest)
        image = self.browser / "mobile.png"
        image.write_bytes(png()[:-1])
        self.assertFalse(verify_png(image))
        self.report(desktop, mobile)
        with self.assertRaisesRegex(VerificationError, "Invalid or duplicate"):
            audit_ui(self.run, self.manifest)


class SourceScopeTests(unittest.TestCase):
    def test_cloudflare_and_compose_material(self):
        for name in ("compose.yaml", "apps/web/wrangler.json", ".github/workflows/ci.yml"):
            self.assertTrue(allowed_source(name), name)
        for name in ("apps/web/.dev.vars.preview", "apps/web/.WRANGLER/state/db",
                     "apps/web/.ENV.local", "apps/web/dist/cloudflare-guest/index.html"):
            self.assertFalse(allowed_source(name), name)

    def test_credentials_are_rejected_but_indirect_references_are_allowed(self):
        self.assertRegex(b'CLOUDFLARE_API_TOKEN="' + b'a' * 40 + b'"', SECRET)
        self.assertRegex(b'mongodb+srv://' + b'user:password@cluster/', SECRET)
        self.assertNotRegex(b'CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}', SECRET)
        self.assertNotRegex(b'mongodb://127.0.0.1:27017', SECRET)

    def test_includes_application_assets_and_excludes_local_material(self):
        for name in (".env.example", "apps/web/public/favicon.png", "e2e/ui-coverage.json"):
            self.assertTrue(allowed_source(name), name)
        for name in (
            ".env", ".agents/skills/verify/SKILL.md", "docs/PLAN.md",
            "apps/api/.media/card.mp3", "scripts/__pycache__/verify.pyc",
            "e2e/regression.png", "test-results/index.html",
        ):
            self.assertFalse(allowed_source(name), name)


if __name__ == "__main__":
    unittest.main()
