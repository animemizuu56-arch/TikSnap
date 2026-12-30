import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from app.errors import AppError, classify
from app.extractors import extract, parse_gallery, parse_instagram_embed, run_gallery


class InstagramPhotoExtractionTests(unittest.TestCase):
    def test_401_is_classified_as_login_required(self):
        self.assertEqual(classify("'401 Unauthorized' for Instagram media info"), "LOGIN_REQUIRED")

    def test_public_embed_parser_selects_largest_primary_image(self):
        page = """
        <img src="https://scontent.cdninstagram.com/avatar.jpg" class="ProfilePicture">
        <img class="EmbeddedMediaImage"
             src="https://scontent.cdninstagram.com/photo-320.jpg"
             srcset="https://scontent.cdninstagram.com/photo-320.jpg 320w,
                     https://scontent.cdninstagram.com/photo-720.jpg 720w,
                     https://scontent.cdninstagram.com/photo-1168.jpg 1168w">
        """
        media = parse_instagram_embed(page, {"title": "Public photo", "author_name": "creator"})

        self.assertEqual(media["title"], "Public photo")
        self.assertEqual(media["author"], "creator")
        self.assertEqual(len(media["items"]), 1)
        self.assertEqual(media["items"][0]["type"], "photo")
        self.assertTrue(media["items"][0]["options"][0]["url"].endswith("photo-1168.jpg"))

    @patch("app.extractors.run_ytdlp")
    @patch("app.extractors.run_instagram_embed")
    @patch("app.extractors.run_gallery")
    def test_public_embed_is_used_after_gallery_401(self, run_gallery, run_embed, run_ytdlp):
        image_url = "https://scontent.cdninstagram.com/embed-photo.jpg"
        run_gallery.side_effect = AppError("LOGIN_REQUIRED")
        run_embed.return_value = {
            "title": "Public photo",
            "author": "creator",
            "items": [{"type": "photo", "options": [{"url": image_url, "headers": {}}]}],
            "sound": None,
        }

        media = extract("instagram", "https://www.instagram.com/p/Example123/")

        self.assertEqual(media["items"][0]["options"][0]["url"], image_url)
        run_embed.assert_called_once()
        run_ytdlp.assert_not_called()

    def test_gallery_parser_recognizes_public_photo(self):
        image_url = "https://scontent.cdninstagram.com/example.jpg"
        media = parse_gallery([
            [2, {"description": "Public photo", "username": "creator"}],
            [3, image_url, {
                "extension": "jpg",
                "display_url": image_url,
                "width": 1080,
                "height": 1350,
            }],
        ])

        self.assertEqual(media["title"], "Public photo")
        self.assertEqual(media["author"], "creator")
        self.assertEqual(len(media["items"]), 1)
        self.assertEqual(media["items"][0]["type"], "photo")
        self.assertEqual(media["items"][0]["options"][0]["url"], image_url)

    @patch("app.extractors.subprocess.run")
    def test_run_gallery_accepts_jsonl_output(self, run_process):
        image_url = "https://scontent.cdninstagram.com/jsonl-photo.jpg"
        messages = [
            [2, {"description": "JSONL photo", "username": "creator"}],
            [3, image_url, {"extension": "jpg", "display_url": image_url}],
        ]
        run_process.return_value = SimpleNamespace(
            stdout="\n".join(json.dumps(message) for message in messages),
            stderr="",
            returncode=0,
        )

        media = run_gallery("https://www.instagram.com/p/JsonlExample/")

        self.assertEqual(media["title"], "JSONL photo")
        self.assertEqual(media["items"][0]["options"][0]["url"], image_url)

    def test_parser_accepts_single_event_array(self):
        image_url = "https://scontent.cdninstagram.com/single-event.jpg"
        media = parse_gallery([
            3, image_url, {"extension": "jpg", "display_url": image_url}
        ])
        self.assertEqual(media["items"][0]["options"][0]["url"], image_url)

    def test_parser_accepts_per_file_json_metadata(self):
        image_url = "https://scontent.cdninstagram.com/metadata-photo.jpg"
        media = parse_gallery({
            "url": image_url,
            "extension": "jpg",
            "display_url": image_url,
            "description": "Metadata photo",
            "username": "creator",
        })
        self.assertEqual(media["title"], "Metadata photo")
        self.assertEqual(media["author"], "creator")
        self.assertEqual(media["items"][0]["options"][0]["url"], image_url)

    @patch("app.extractors.run_gallery")
    def test_instagram_photo_receives_origin_referer_without_cookies(self, run_gallery):
        image_urls = [
            "https://scontent.cdninstagram.com/photo-one.jpg",
            "https://scontent.cdninstagram.com/photo-two.jpg",
        ]
        run_gallery.return_value = {
            "title": "Carousel",
            "author": "creator",
            "items": [
                {"type": "photo", "options": [{"url": url, "headers": {}}]}
                for url in image_urls
            ],
        }

        media = extract("instagram", "https://www.instagram.com/p/Example123/")

        self.assertEqual(len(media["items"]), 2)
        for item in media["items"]:
            headers = item["options"][0]["headers"]
            self.assertEqual(headers["Referer"], "https://www.instagram.com/")
            self.assertNotIn("Cookie", headers)

    @patch("app.extractors.run_gallery")
    def test_instagram_post_audio_also_receives_origin_referer(self, run_gallery):
        run_gallery.return_value = {
            "title": "Post with audio",
            "author": "creator",
            "items": [{"type": "photo", "options": [{"url": "https://scontent.cdninstagram.com/a.jpg", "headers": {}}]}],
            "sound": {"url": "https://scontent.cdninstagram.com/audio.m4a", "headers": {}},
        }

        media = extract("instagram", "https://www.instagram.com/p/Example456/")

        self.assertEqual(media["sound"]["headers"]["Referer"], "https://www.instagram.com/")
        self.assertNotIn("Cookie", media["sound"]["headers"])


if __name__ == "__main__":
    unittest.main()
