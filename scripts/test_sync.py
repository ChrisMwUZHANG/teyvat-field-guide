"""Regression checks for release dates, missing guides and repeat scans."""

import copy
import json
import unittest
from contextlib import ExitStack, redirect_stdout
from datetime import datetime
from io import StringIO
from unittest.mock import patch

import sync_guides as sync


class SyncTests(unittest.TestCase):
    def test_future_wish_is_not_a_release(self):
        future = datetime(2099, 1, 1, 18, tzinfo=sync.ASIA)
        with patch.object(sync, "banner_starts", return_value={"mitya": future}), patch.object(sync, "playable_release", return_value=None):
            with patch.object(sync, "revision", return_value="test"), self.assertRaisesRegex(sync.Pending, "尚未到实装时间"):
                sync.release("mitya", "Mitya", future.replace(hour=12))

    def test_obtainable_before_first_featured_wish(self):
        first_wish = datetime(2025, 9, 30, 18, tzinfo=sync.ASIA)
        text = "|type = Playable\n|releaseDate = 2025-09-10 11:00:00 GMT+8\n"
        wiki = json.dumps({"parse": {"wikitext": {"*": text}}}).encode()
        with patch.object(sync, "banner_starts", return_value={"aino": first_wish}), patch.object(sync, "get", return_value=wiki):
            released, source = sync.release("aino", "Aino", first_wish.replace(day=11))
        self.assertEqual(released.isoformat(), "2025-09-10")
        self.assertIn("/wiki/Aino", source)

    def test_targets_keep_constellation_condition(self):
        self.assertEqual(sync.panel_targets([{"label": "Energy Recharge", "value": "130% ~ 150% / 100% (At C1)"}]),
                         [["元素充能效率", "130%–150% / 100% (1命)"]])
        with self.assertRaises(sync.Pending):
            sync.panel_targets([])

    def test_retries_incomplete_guide_and_publishes_once(self):
        data = sync.read_atlas()
        initial_count = len(data["characters"])
        new = copy.deepcopy(next(c for c in data["characters"] if c["id"] == "furina"))
        new["id"], new["name"] = "sync-fixture", "导入测试角色"
        build = new["builds"][0]
        team = [new["name"] if name == "芙宁娜" else name for name in build["team"]]
        alternative = [new["name"], "香菱", "行秋", "班尼特"]
        pack = (new, [team, team[::-1], alternative, alternative[::-1], [new["name"], "未实装测试队友", *team[-2:]]], {}, {}, {})
        missing_teammate = (copy.deepcopy(new), [[new["name"], "未实装测试队友", *team[-2:]]], {}, {}, {})
        versions = {c["id"]: c["version"] for c in data["characters"] if not c["id"].startswith("traveler-")}
        versions[new["id"]] = new["version"]

        with ExitStack() as stack:
            stack.enter_context(redirect_stdout(StringIO()))
            stack.enter_context(patch.dict("os.environ", {"GITHUB_STEP_SUMMARY": ""}))
            stack.enter_context(patch.object(sync, "read_atlas", side_effect=lambda: copy.deepcopy(data)))
            stack.enter_context(patch.object(sync, "db", return_value=versions))
            collect = stack.enter_context(patch.object(sync, "collect", side_effect=[
                sync.Pending("面板资料待补"), missing_teammate, pack]))
            write = stack.enter_context(patch.object(sync, "write_atlas", side_effect=data.update))
            sync.run()
            sync.run()
            write.assert_not_called()
            sync.run()
            sync.run()
            self.assertEqual(len(data["characters"]), initial_count + 1)
            self.assertEqual(data["characters"][0]["builds"][0]["team"], team)
            self.assertEqual(data["characters"][0]["builds"][0]["teamAlternatives"], [alternative])
            self.assertEqual(collect.call_count, 3)
            write.assert_called_once()


if __name__ == "__main__":
    unittest.main()
