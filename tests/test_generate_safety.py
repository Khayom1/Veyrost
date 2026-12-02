import importlib.util
import pathlib
import tempfile
import unittest
from unittest import mock

MODULE_PATH = pathlib.Path(__file__).resolve().parents[1] / "generate.py"
SPEC = importlib.util.spec_from_file_location("veyrost_generate", MODULE_PATH)
generator = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(generator)


class GeneratorSafetyTests(unittest.TestCase):
    def test_missing_api_key_fails_before_network_request(self):
        with mock.patch.object(generator, "DEEPSEEK_API_KEY", ""):
            with mock.patch.object(generator.requests, "post") as post:
                with self.assertRaisesRegex(RuntimeError, "DEEPSEEK_API_KEY"):
                    generator.call_deepseek("system", "user")
                post.assert_not_called()

    def test_body_html_is_reduced_to_safe_allowlist(self):
        source = '<p onclick="evil()">Hello <strong>world</strong><script>alert(1)</script><img src=x onerror=evil()></p>'
        cleaned = generator.sanitize_body_html(source)
        self.assertEqual(cleaned, "<p>Hello <strong>world</strong>alert(1)</p>")
        self.assertNotIn("onclick", cleaned)
        self.assertNotIn("<script", cleaned)
        self.assertNotIn("<img", cleaned)

    def test_make_html_escapes_metadata_and_sanitizes_body(self):
        post = {
            "slug": "safe-post",
            "title": '<img src=x onerror=alert(1)>',
            "excerpt": '" onmouseover="alert(1)',
            "body_html": '<p>Safe</p><script>bad()</script>'
        }
        page = generator.make_html("en", post, "banner-safe.jpg", "2026-11-12", "safe-post-ru")
        self.assertIn("&lt;img src=x onerror=alert(1)&gt;", page)
        self.assertNotIn("<script>bad()", page)
        self.assertNotIn('onmouseover="alert(1)', page)
        self.assertIn("<p>Safe</p>", page)

    def test_make_html_links_to_the_actual_opposite_language_slug(self):
        english = {
            "slug": "counterfactual-self-critique",
            "title": "Counterfactual self-critique",
            "excerpt": "English summary",
            "body_html": "<p>English</p>"
        }
        russian = {
            "slug": "kontrafakticheskiy-samokritika",
            "title": "Контрфактическая самокритика",
            "excerpt": "Русское описание",
            "body_html": "<p>Русский текст</p>"
        }
        english_page = generator.make_html(
            "en", english, "banner-safe.jpg", "2026-12-02", russian["slug"]
        )
        russian_page = generator.make_html(
            "ru", russian, "banner-safe.jpg", "2026-12-02", english["slug"]
        )
        self.assertIn(
            'href="../posts/kontrafakticheskiy-samokritika-ru.html"',
            english_page
        )
        self.assertIn(
            'href="../posts/counterfactual-self-critique-en.html"',
            russian_page
        )

    def test_generated_output_paths_refuse_to_overwrite_existing_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            (root / "posts").mkdir()
            (root / "posts" / "existing-en.html").write_text("keep", encoding="utf-8")
            with self.assertRaisesRegex(FileExistsError, "existing-en.html"):
                generator.ensure_output_paths_available(
                    ["posts/existing-en.html", "posts/new-ru.html"], root
                )
            self.assertEqual(
                (root / "posts" / "existing-en.html").read_text(encoding="utf-8"),
                "keep"
            )
            generator.ensure_output_paths_available(["posts/new-ru.html"], root)

    def test_update_sitemap_is_idempotent_for_existing_and_repeated_localized_urls(self):
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            (root / "sitemap.xml").write_text(
                '<?xml version="1.0" encoding="UTF-8"?>\n'
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                '  <url><loc>https://example.test/posts/sample-en.html</loc></url>\n'
                '</urlset>',
                encoding="utf-8"
            )
            with mock.patch.object(generator, "SITE_PATH", str(root)):
                with mock.patch.object(generator, "SITE_URL", "https://example.test"):
                    generator.update_sitemap([("sample", "en"), ("sample", "ru"), ("sample", "ru")])
                    generator.update_sitemap([("sample", "en"), ("sample", "ru")])
            content = (root / "sitemap.xml").read_text(encoding="utf-8")
            self.assertEqual(content.count("<loc>https://example.test/posts/sample-en.html</loc>"), 1)
            self.assertEqual(content.count("<loc>https://example.test/posts/sample-ru.html</loc>"), 1)

    def test_safe_slug_rejects_empty_and_normalizes_traversal(self):
        self.assertEqual(generator.safe_slug("../../Hello World"), "hello-world")
        with self.assertRaises(ValueError):
            generator.safe_slug("../../")

    def test_publish_stages_only_explicit_files_without_shell(self):
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            (root / "posts").mkdir()
            (root / "posts" / "article.html").write_text("article", encoding="utf-8")
            calls = []
            diff_calls = 0
            def fake_run(args, **kwargs):
                nonlocal diff_calls
                calls.append(args)
                if "diff" in args:
                    diff_calls += 1
                    return mock.Mock(returncode=0 if diff_calls == 1 else 1, args=args, stdout="", stderr="")
                return mock.Mock(returncode=0, args=args, stdout="", stderr="")
            with mock.patch.object(generator.subprocess, "run", side_effect=fake_run):
                result = generator.publish_generated_files(
                    ["posts/article.html"], root, "message; $(danger)"
                )
            self.assertTrue(result)
            add_call = next(args for args in calls if "add" in args)
            self.assertEqual(add_call[-1], "posts/article.html")
            self.assertNotIn(".", add_call)
            self.assertTrue(all(isinstance(arg, str) for call in calls for arg in call))

    def test_publish_rejects_paths_outside_repository(self):
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            with self.assertRaises(ValueError):
                generator.publish_generated_files(["../outside.txt"], root, "test")

    def test_publish_refuses_preexisting_staged_changes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            (root / "posts").mkdir()
            (root / "posts" / "article.html").write_text("article", encoding="utf-8")
            def fake_run(args, **kwargs):
                if "diff" in args:
                    return mock.Mock(returncode=1, args=args, stdout="", stderr="")
                return mock.Mock(returncode=0, args=args, stdout="", stderr="")
            with mock.patch.object(generator.subprocess, "run", side_effect=fake_run):
                with self.assertRaisesRegex(RuntimeError, "already staged"):
                    generator.publish_generated_files(["posts/article.html"], root, "test")


if __name__ == "__main__":
    unittest.main()
