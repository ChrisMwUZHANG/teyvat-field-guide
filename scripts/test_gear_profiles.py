"""Regression checks for team-specific equipment and its data references."""

import unittest

from atlas_data import read_atlas, validate


class GearProfileTests(unittest.TestCase):
    def test_razor_switches_sets_targets_and_weapons(self):
        data = read_atlas()
        razor = next(c for c in data["characters"] if c["id"] == "razor")
        teams = [t for t in data["lineups"] if "razor" in t["members"]]

        def loadout(teammate):
            team = next(t for t in teams if teammate in t["members"])
            variant = razor["gearProfiles"][team["gear"]["razor"]]
            return {**razor["builds"][variant["base"]], **variant}

        physical, reaction = loadout("kaeya"), loadout("nahida")
        self.assertEqual(physical["goblet"], "物理伤害加成")
        self.assertEqual(reaction["goblet"], "元素精通")
        for key in ("set", "priority", "stats", "weapon4", "weapon5"):
            self.assertNotEqual(physical[key], reaction[key], key)
        self.assertIn("六命班尼特", reaction["note"])

    def test_every_teammate_needs_a_valid_personal_profile(self):
        for broken in ("missing", "unknown", "out-of-range"):
            with self.subTest(broken=broken):
                data = read_atlas()
                gear = data["lineups"][0]["gear"]
                who = next(iter(gear))
                if broken == "missing":
                    del gear[who]
                else:
                    gear[who] = "unknown-profile" if broken == "unknown" else 500
                with self.assertRaisesRegex(ValueError, "配装"):
                    validate(data)
