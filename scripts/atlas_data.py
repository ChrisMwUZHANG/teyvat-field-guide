"""Read and validate the exact data bundle used by the browser."""

import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
BUNDLE = ROOT / "data/atlas.js"
PREFIX = "window.TEYVAT_ATLAS = "
SLOTS = ("flower", "plume", "sands", "goblet", "circlet")
ROLES = {"站场输出", "后台输出", "治疗", "护盾", "辅助"}
ELEMENTS = {"风", "岩", "雷", "草", "水", "火", "冰", "共鸣"}
WEAPONS = {"单手剑", "双手剑", "长柄武器", "弓", "法器"}


def read_atlas():
    text = BUNDLE.read_text(encoding="utf-8").strip()
    if not text.startswith(PREFIX) or not text.endswith(";"):
        raise ValueError("图鉴数据不是预期的 JSON 赋值")
    return json.loads(text[len(PREFIX):-1])


def write_atlas(data):
    temp = BUNDLE.with_suffix(".tmp")
    temp.write_text(PREFIX + json.dumps(data, ensure_ascii=False, indent=2) + ";\n", encoding="utf-8")
    temp.replace(BUNDLE)


def version_key(version):
    if not re.fullmatch(r"\d+\.\d+", version):
        raise ValueError(f"无效版本 {version}")
    return tuple(map(int, version.split(".")))


def validate_wishes(history, characters):
    by_id = {c["id"]: c for c in characters}
    checked = date.fromisoformat(history["updated"])
    banners = history["banners"]
    if not banners or urlsplit(history["source"]).scheme != "https":
        raise ValueError("缺少角色祈愿记录或资料来源")
    pages = set()
    last_start = date.min
    for b in banners:
        page = b["page"]
        start, end = date.fromisoformat(b["start"]), date.fromisoformat(b["end"])
        if page in pages or not page.endswith("/" + b["start"]) or not last_start <= start <= checked or end < start:
            raise ValueError(f"祈愿日期、顺序或编号有误 {page}")
        pages.add(page)
        last_start = start
        version_key(b["version"])
        if b["kind"] not in {"event", "chronicled", "lightrace"} or (b["kind"] != "event" and not b.get("name")):
            raise ValueError(f"无效祈愿类别 {page}")
        source = urlsplit(b["source"])
        if source.scheme != "https" or not source.hostname:
            raise ValueError(f"缺少祈愿公告 {page}")
        if not b["five"] or not b["four"] or len(set(b["five"] + b["four"])) != len(b["five"]) + len(b["four"]):
            raise ValueError(f"祈愿名单空缺或重复 {page}")
        for rarity, members in ((5, b["five"]), (4, b["four"])):
            for key in members:
                # A new banner may arrive before all featured characters have complete build guides.
                c = by_id.get(key)
                if not re.fullmatch(r"[a-z0-9-]+", key) or (c and (c["rarity"] != rarity or c["released"] > b["start"])):
                    raise ValueError(f"祈愿角色、星级或实装时间不符 {page} · {key}")


def validate(data, staging=None):
    def require(test, message):
        if not test:
            raise ValueError(message)

    def link(url):
        parsed = urlsplit(url)
        return parsed.scheme == "https" and bool(parsed.hostname)

    def asset(directory, key, ext="webp"):
        require(re.fullmatch(r"[\w-]+", key) and ext in {"png", "webp"}, f"无效素材名 {key}")
        path = Path("assets") / directory / (key + "." + ext)
        require((ROOT / path).is_file() or (staging and (staging / path).is_file()), f"缺少素材 {path}")

    version_key(data["meta"]["version"])
    date.fromisoformat(data["meta"]["updated"])
    require(link(data["meta"]["releaseSource"]), "缺少上线日期来源")
    chars = data["characters"]
    names = {c["name"] for c in chars}
    require(chars and len(chars) == len(names) == len({c["id"] for c in chars}), "角色名称或 ID 重复")
    validate_wishes(data["wishes"], chars)
    date.fromisoformat(data["meta"]["lineupUpdated"])
    by_id = {c["id"]: c for c in chars}
    rosters = set()
    for lineup in data["lineups"]:
        members = lineup["members"]
        roster = frozenset(members)
        tag = lineup["name"]
        require(len(members) == len(roster) == 4 and roster <= by_id.keys() and roster not in rosters,
                f"配队重复或成员有误 {tag}")
        require(sum(key.startswith("traveler-") for key in members) <= 1, f"同队出现两名旅行者 {tag}")
        require(lineup["focus"] in roster and len(lineup["actions"]) == 4 and link(lineup["source"]), f"配队缺少分工或依据 {tag}")
        require(all(isinstance(value, str) and value.strip() for value in
                    [tag, lineup["plan"], lineup["tip"], *lineup["actions"]]), f"配队说明空缺 {tag}")
        rosters.add(roster)
        gear = lineup.get("gear", {})
        require(isinstance(gear, dict) and set(gear) == roster, f"{tag} 要为四位成员分别指定配装")
        for member, binding in gear.items():
            refs = binding if isinstance(binding, list) else [binding]
            c = by_id[member]
            require(refs and all((type(ref) is int and 0 <= ref < len(c["builds"])) or
                                 (isinstance(ref, str) and ref in c.get("gearProfiles", {})) for ref in refs)
                    and len(refs) == len(set(refs)), f"{tag} · {c['name']} 的配装引用无效")
    for item in data["sets"].values():
        for slot in SLOTS:
            asset("sets", item["key"] + "-" + slot, item.get("ext", "webp"))
    for item in data["weapons"].values():
        asset("weapons", item["key"], item.get("ext", "webp"))
    for c in chars:
        tag = c["name"]
        require(re.fullmatch(r"[a-z0-9-]+", c["id"]), f"{tag} ID 无效")
        require(c["element"] in ELEMENTS and c["weapon"] in WEAPONS and c["rarity"] in (4, 5), tag)
        require(c["builds"] and link(c["source"]) and link(c["constellationSource"]), f"{tag} 缺少玩法或来源")
        if "releaseSource" in c:
            require(link(c["releaseSource"]), f"{tag} 实装来源无效")
        released = c.get("released", "")
        require(isinstance(released, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", released), f"{tag} 上线日期须为 YYYY-MM-DD")
        date.fromisoformat(released)
        version_key(c["version"])
        version_key(c.get("guideVersion", data["meta"]["baseline"]))
        asset("portraits", c["portrait"], c.get("portraitExt", "webp"))
        if c.get("art"):
            asset("art", c["art"])
        profiles = list(c["builds"])
        for slug, variant in c.get("gearProfiles", {}).items():
            base = variant.get("base")
            require(re.fullmatch(r"[a-z][a-z0-9-]*", slug) and type(base) is int and 0 <= base < len(c["builds"]),
                    f"{tag} · {slug} 的基础配装无效")
            require(link(variant.get("source", "")) and variant.get("panelBasis") and variant.get("note")
                    and variant.get("name"), f"{tag} · {slug} 缺少玩法、面板条件或攻略依据")
            profiles.append({**c["builds"][base], **variant})
        for build in c["builds"]:
            team = build["team"]
            require(len(team) == len(set(team)) == 4 and tag in team and set(team) <= names, f"{tag} 阵容无效 {team}")
            known_teams = {frozenset(team)}
            for other in build.get("teamAlternatives", []):
                roster = frozenset(other)
                require(len(other) == len(roster) == 4 and tag in roster and roster <= names and
                        roster not in known_teams, f"{tag} 备选阵容无效 {other}")
                known_teams.add(roster)
            require(isinstance(build["play"]["steps"], list) and build["play"]["summary"], f"{tag} 玩法说明无效")
            require(all(link(url) for url in build.get("sources", {}).values()), f"{tag} 攻略来源无效")
        for build in profiles:
            require(set(build["roles"]) <= ROLES and build["roles"], f"{tag} 定位无效")
            for field in ("name", "sands", "goblet", "circlet", "key", "priority", "alt", "note", "weaponNote"):
                require(isinstance(build[field], str) and build[field].strip(), f"{tag} 缺少 {field}")
            pieces = []
            for part in build["set"].split("+"):
                choice = re.fullmatch(r"(.+?)\s+([24])件", part.strip())
                require(choice and choice[1] in data["sets"], f"{tag} 套装无效 {part}")
                pieces.append(int(choice[2]))
            require(pieces in ([4], [2, 2]), f"{tag} 套装件数无效")
            stats = build["stats"]
            require(stats and all(len(s) == 2 and all(isinstance(x, str) and x.strip() for x in s) for s in stats)
                    and any(re.search(r"\d", value) for _, value in stats), f"{tag} 面板无效")
            for rank in (4, 5):
                picks = build[f"weapon{rank}"]
                require(picks and all(w in data["weapons"] and data["weapons"][w]["rarity"] == rank and
                                      data["weapons"][w]["type"] == c["weapon"] for w in picks),
                        f"{tag} {rank} 星武器不匹配")
        for con in c["cons"]:
            require((con["level"] is None or con["level"] in range(7)) and con["text"], f"{tag} 命座无效")
            if con.get("icon"):
                asset("cons", con["icon"])


if __name__ == "__main__":
    atlas = read_atlas()
    validate(atlas)
    profiles = sum(len(c["builds"]) + len(c.get("gearProfiles", {})) for c in atlas["characters"])
    print(f"通过校验：{len(atlas['characters'])} 份角色档案，{profiles} 套配装，{len(atlas['lineups'])} 支补充阵容")
