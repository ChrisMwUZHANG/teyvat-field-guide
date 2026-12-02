"""Regression checks for manual wish updates and pool membership."""

import unittest
from datetime import date, datetime

from wish_history import ASIA, parse_banner, refresh


class WishHistoryTests(unittest.TestCase):
    page = "Heavenlit Prophecy/2026-07-01"
    article = """{{Wish
|type = Lightrace
|time_start = 2026-07-01 18:00:00
|time_end = 2026-07-21 17:59:59
|link = https://genshin.hoyoverse.com/en/news/detail/165007
}}
{{Wish Pool
|character_5_F = Mualani
|character_4_F = Diona
|character_5 = Wriothesley; Yae Miko
|character_4 = Amber; Kaeya
|weapon_4 = The Bell
}}
{{Change History|Luna VIII}}"""

    def test_opens_at_server_time(self):
        self.assertIsNone(parse_banner(self.page, self.article, datetime(2026, 7, 1, 17, 59, tzinfo=ASIA)))
        banner = parse_banner(self.page, self.article, datetime(2026, 7, 1, 18, tzinfo=ASIA))
        self.assertEqual((banner["kind"], banner["version"], banner["end"]), ("lightrace", "6.7", "2026-07-21"))
        self.assertEqual(banner["five"], ["wriothesley", "yaemiko"])
        self.assertEqual(banner["four"], ["amber", "kaeya"])

    def test_regular_banner_uses_only_featured_characters(self):
        regular = self.article.replace("type = Lightrace", "type = Character Event")
        banner = parse_banner(self.page, regular, datetime(2026, 7, 2, tzinfo=ASIA))
        self.assertEqual((banner["five"], banner["four"]), (["mualani"], ["diona"]))

    def test_repeat_scan_keeps_snapshot_and_partial_history_is_rejected(self):
        banners = [{"page": name + "/2026-07-01"} for name in ("A", "B")]
        data = {"wishes": {"banners": banners, "updated": "2026-07-01"}}
        self.assertFalse(refresh(data, banners, date(2026, 7, 2)))
        self.assertEqual(data["wishes"]["updated"], "2026-07-01")
        with self.assertRaisesRegex(ValueError, "B/2026-07-01"):
            refresh(data, banners[:1], date(2026, 7, 2))


if __name__ == "__main__":
    unittest.main()
