import unittest
from unittest.mock import patch

from app.extractors import extract, parse_gallery


class InstagramPhotoExtractionTests(unittest.TestCase):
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
