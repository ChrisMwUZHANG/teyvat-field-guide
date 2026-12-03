"""Import released characters when matching build, target and team data exist."""

import argparse
import json
import os
import re
import tempfile
import time
import unicodedata
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from atlas_data import ROOT, SLOTS, read_atlas, validate, version_key, write_atlas

DB = "theBowja/genshin-db"
GUIDES = "Xymoh/aurum"
WISHES = "MadeBaruna/paimon-moe"
ASIA = timezone(timedelta(hours=8))
SHARED_AVATARS = {"aether", "lumine", "manekin", "manekina"}
ELEMENTS = dict(anemo="风", geo="岩", electro="雷", dendro="草", hydro="水", pyro="火", cryo="冰")
STATS = {
    "ATK_PERCENT": "攻击力%", "HP_PERCENT": "生命值%", "DEF_PERCENT": "防御力%",
    "ELEMENTAL_MASTERY": "元素精通", "ENERGY_RECHARGE": "元素充能效率",
    "CRIT_RATE": "暴击率", "CRIT_DMG": "暴击伤害", "HEALING_BONUS": "治疗加成",
    "PHYSICAL_DMG": "物理伤害加成", "FLAT_HP": "生命值", "FLAT_ATK": "攻击力", "FLAT_DEF": "防御力",
}
for element, legacy in zip(("pyro", "hydro", "electro", "cryo", "geo", "anemo", "dendro"),
                           ("FIRE", "WATER", "ELEC", "ICE", "ROCK", "WIND", "GRASS")):
    STATS[element.upper() + "_DMG"] = STATS[legacy + "_ADD_HURT"] = ELEMENTS[element] + "元素伤害加成"
TARGETS = {"crit rate": "暴击率", "crit dmg": "暴击伤害", "crit damage": "暴击伤害", "energy recharge": "元素充能效率",
           "elemental mastery": "元素精通", "atk": "攻击力", "hp": "生命值", "def": "防御力",
           "max hp": "生命值", "healing bonus": "治疗加成"}


class Pending(Exception):
    """The public guide does not yet support a complete primary build."""


def need(value, reason):
    if not value:
        raise Pending(reason)
    return value


@lru_cache(maxsize=192)
def get(url):
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={"User-Agent": "TeyvatFieldGuide/1.0 (+github.com/ChrisMwUZHANG/teyvat-field-guide)"}), timeout=25) as r:
                return r.read()
        except HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 2:
                raise
        except (URLError, TimeoutError):
            if attempt == 2:
                raise
        time.sleep(2 ** attempt)


@lru_cache(maxsize=None)
def revision(repo):
    info = json.loads(get(f"https://api.github.com/repos/{repo}/commits/main"))
    return info["sha"]


def raw(repo, path):
    return f"https://raw.githubusercontent.com/{repo}/{revision(repo)}/{path}"


@lru_cache(maxsize=128)
def doc(repo, path):
    return json.loads(get(raw(repo, path)))


def db(path):
    return doc(DB, "src/data/" + path + ".json")


def community(name):
    return doc(GUIDES, "src/data/" + name + ".json")


def normalized(name):
    clean = unicodedata.normalize("NFKD", name).casefold()
    return "".join(ch for ch in clean if ch.isalnum())


@lru_cache(maxsize=None)
def english_ids(kind):
    return {normalized(name): key for key, name in db(f"index/English/{kind}")["namemap"].items()}


def item(kind, english, expected):
    key = need(english_ids(kind).get(normalized(english)), f"缺少道具译名 {english}")
    cn = db(f"ChineseSimplified/{kind}/{key}")
    need(str(cn["id"]) == str(expected), f"道具 ID 不符 {english}")
    return key, cn


@lru_cache(maxsize=1)
def banner_starts():
    # Read only the character block and literal fields. Commented rows are rerun notes.
    path = "src/data/banners.js"
    source = get(raw(WISHES, path)).decode()
    live = "\n".join(line for line in source.splitlines() if not line.lstrip().startswith("//"))
    section = re.search(r"^  characters: \[(.*?)^  \],?", live, re.M | re.S)
    need(section, "祈愿日历格式已变")
    begins = {}
    for block in re.findall(r"^    \{(.*?)^    \},?", section[1], re.M | re.S):
        start = re.search(r"""\bstart:\s*['"]([\d :-]+)['"]""", block)
        if not start:
            continue
        when = datetime.fromisoformat(start[1]).replace(tzinfo=ASIA)
        if when.hour <= 6:  # First-phase calendars may report the beginning of maintenance.
            when = when.replace(hour=12, minute=0, second=0)
        for members in re.findall(r"\bfeatured(?:Rare)?:\s*\[([^\]]+)\]", block):
            for key in re.findall(r"""['"]([a-z0-9_]+)['"]""", members):
                key = normalized(key)
                begins[key] = min(when, begins.get(key, when))
    need(begins, "祈愿日历为空")
    return begins


def playable_release(english):
    query = urlencode(dict(action="parse", page=english, prop="wikitext", format="json", redirects=1))
    payload = json.loads(get("https://genshin-impact.fandom.com/api.php?" + query))
    wiki = payload.get("parse", {}).get("wikitext", {}).get("*", "")
    if not re.search(r"(?im)^\|type[ \t]*=[ \t]*Playable[ \t]*$", wiki):
        return None
    match = re.search(r"(?im)^\|releaseDate[ \t]*=[ \t]*(\d{4}-\d\d-\d\d)(?:[ \t]+(\d\d:\d\d:\d\d))?(?:[ \t]+GMT[ \t]*\+8)?[ \t]*$", wiki)
    if match:
        return date.fromisoformat(match[1]), match[2]
    return None


def release(key, english, now):
    try:
        banner = banner_starts().get(normalized(key))
    except (Pending, OSError):
        banner = None
    try:
        playable = playable_release(english)
    except (OSError, ValueError):
        playable = None
    if playable:
        # A quest reward or standard-wish character may predate its first featured banner.
        day, clock = playable
        if not clock and banner and banner.date() == day:
            when = banner
        else:
            when = datetime.fromisoformat(f"{day} {clock or '23:59:59'}").replace(tzinfo=ASIA)
        source = "https://genshin-impact.fandom.com/wiki/" + quote(english.replace(" ", "_"), safe="")
    else:
        when = need(banner, "缺少可核对的实装日期")
        source = f"https://github.com/{WISHES}/blob/{revision(WISHES)}/src/data/banners.js"
    need(when <= now, "尚未到实装时间 " + when.date().isoformat())
    return when.date(), source


def picture(relative, icon, files):
    if (ROOT / relative).is_file() or relative in files:
        return
    need(re.fullmatch(r"UI_[A-Za-z0-9_]+", icon or ""), f"缺少图标 {relative}")
    for host in ("https://enka.network/ui/", "https://gi.yatta.moe/assets/UI/"):
        try:
            image = get(host + icon + ".png")
        except (OSError, TimeoutError):
            continue
        if image.startswith(b"\x89PNG\r\n\x1a\n") and len(image) > 100:
            files[relative] = image
            return
    raise Pending(f"图标尚未发布 {icon}")


def role_labels(role):
    text = role.lower().replace("-", " ")
    roles = []
    for predicate, label in ((r"sub\s*dps|off\s*field", "后台输出"), (r"heal", "治疗"), (r"shield", "护盾"),
                             (r"\bdps\b|on\s*field|driver|carry", "站场输出"), (r"support|buffer|enabler", "辅助")):
        if re.search(predicate, text) and not (label == "站场输出" and "后台输出" in roles):
            roles.append(label)
    return need(roles, f"定位需要核对 {role}")


def main_stat(key, element):
    if key == "ELEMENTAL_DMG":
        return element + "元素伤害加成"
    return need(STATS.get(key), f"主词条需要核对 {key}")


def panel_targets(rows):
    stats = []
    for row in rows:
        val = str(row["value"]).strip()
        label = row["label"].lower().strip()
        name = TARGETS.get(label.rstrip("%"))
        if not name or not re.search(r"\d", val):
            continue
        if label.endswith("%") and "%" in val and label.rstrip("%") in ("atk", "hp", "def"):
            name += "%"
        val = re.sub(r"\b(?:At\s+)?C([0-6])\b", r"\1命", val, flags=re.I)
        val = re.sub(r"\s*~\s*", "–", val).replace("Only if using Burst", "仅在施放元素爆发时")
        stats.append([name, val])
    return need(stats, "尚无可核对的面板目标")


def team_options(raw_teams, avatars, own_name):
    english = english_ids("characters")
    chinese = db("index/ChineseSimplified/characters")["namemap"]

    def name(uid):
        traveler = re.fullmatch(r"1000000[57]-([a-z]+)", str(uid))
        if traveler and traveler[1] in ELEMENTS:
            return "旅行者·" + ELEMENTS[traveler[1]]
        en = avatars.get(str(uid), {}).get("name", "")
        return chinese.get(english.get(normalized(en)))

    teams = [[name(uid) for uid in row["members"]] for row in raw_teams]
    return need([team for team in teams if len(team) == len(set(team)) == 4 and
                 all(team) and own_name in team and sum(n.startswith("旅行者·") for n in team) <= 1],
                "尚无可核对的四人队伍")


def collect(key, version, data, now):
    cn = db("ChineseSimplified/characters/" + key)
    uid = str(cn["id"])
    en = db("index/English/characters")["namemap"][key]
    released, release_source = release(key, en, now)
    picks = need(community("guide-picks")["characters"].get(uid), "尚无配装攻略")
    sets = need(community("set-recommendations")["characters"].get(uid), "尚无圣遗物方案")
    need(picks.get("sources", 0) > 0 and picks.get("updated"), "攻略缺少来源日期")
    updated = date.fromisoformat(picks["updated"])
    need(released <= updated <= now.date(), "等待实装后的攻略数据")
    avatars = community("characters")
    identity = need(avatars.get(uid), "资料表缺少角色 ID")
    need(normalized(identity["name"]) == normalized(en), "来源角色不匹配")
    roles = role_labels(picks.get("role") or "")
    weights = need(community("character-builds").get(uid, {}).get("substat_weights"), "缺少副词条排序")
    groups = defaultdict(list)
    for stat, weight in weights.items():
        if weight > 0 and stat in {"ATK_PERCENT", "HP_PERCENT", "DEF_PERCENT", "ENERGY_RECHARGE", "ELEMENTAL_MASTERY", "CRIT_RATE", "CRIT_DMG"}:
            groups[weight].append(STATS[stat])
    priorities = need(["、".join(groups[w]) for w in sorted(groups, reverse=True)], "缺少关键词条")
    stats = panel_targets(picks.get("endgameStats", []))
    teams = team_options(picks.get("teams", []), avatars, cn["name"])
    new_sets, new_weapons, files = {}, {}, {}
    combos = []
    for bundle in sets.get("sets", []):
        if sorted(part["pieces"] for part in bundle) not in ([4], [2, 2]):
            continue
        selected = []
        for part in bundle:
            sid = str(part["setId"])
            info = community("artifacts").get(sid)
            if not info:
                break
            try:
                slug, relic = item("artifacts", info["name"], sid)
            except Pending:
                break
            name = relic["name"]
            if not combos and name not in data["sets"] and name not in new_sets:
                for slot, suffix in zip(SLOTS, (4, 2, 5, 1, 3)):
                    picture(f"assets/sets/{slug}-{slot}.png", f"UI_RelicIcon_{sid}_{suffix}", files)
                new_sets[name] = dict(key=slug, rarity=max(relic["rarityList"]), ext="png")
            selected.append(f"{name} {part['pieces']}件")
        if len(selected) == len(bundle):
            combos.append(" + ".join(selected))
        if len(combos) == 2:
            break
    need(combos, "尚无完整的四件或二加二套装")
    main = {}
    for slot in ("sands", "goblet", "circlet"):
        choices = need(sets.get("mainStats", {}).get(slot.upper()), "缺少部位主词条 " + slot)
        main[slot] = "／".join(dict.fromkeys(main_stat(k, cn["elementText"]) for k in choices))

    weapons = {4: [], 5: []}
    for row in picks.get("weapons", []):
        wid = str(row["id"])
        english_name = community("weapon-ids").get(wid)
        if not english_name:
            continue
        try:
            slug, weapon = item("weapons", english_name, wid)
        except Pending:
            continue
        rank, name = weapon["rarity"], weapon["name"]
        if rank not in weapons or len(weapons[rank]) >= 2 or weapon["weaponText"] != cn["weaponText"] or name in weapons[rank]:
            continue
        if name not in data["weapons"]:
            icon = db("image/weapons").get(slug, {}).get("filename_icon")
            if not icon:
                icon = next(("UI_EquipIcon_" + k for k, v in community("weapons").items() if v == english_name), "")
            picture(f"assets/weapons/{slug}.png", icon, files)
            new_weapons[name] = dict(key=slug, rarity=rank, type=weapon["weaponText"], stat=weapon["mainStatText"], ext="png")
        weapons[rank].append(name)
        if all(len(w) == 2 for w in weapons.values()):
            break
    need(weapons[4] and weapons[5], "尚缺匹配的四星或五星武器")
    char = dict(id=key, name=cn["name"], title=cn.get("title", ""), element=cn["elementText"],
                weapon=cn["weaponText"], region=cn["region"], rarity=cn["rarity"], version=version,
                portrait=key, alias=en, source=f"https://aurumgg.com/genshin/builds/{uid}/",
                releaseSource=release_source, released=released.isoformat(), guideVersion=version,
                guideDate=updated.isoformat(), editorial="community", cons=[])
    char["constellationSource"] = char["source"]
    if not (ROOT / f"assets/portraits/{key}.webp").exists():
        picture(f"assets/portraits/{key}.png", identity["icon"], files)
        char["portraitExt"] = "png"
    talent = picks.get("skillPriority") or ""
    for old, new in (("Normal Attack", "普通攻击"), ("Elemental Skill", "元素战技"), ("Elemental Burst", "元素爆发")):
        talent = talent.replace(old, new)
    build = dict(name=roles[0] + "配装", roles=roles, set=combos[0], alt=combos[1] if len(combos) > 1 else "当前资料仅推荐上述套装。",
                 **main, priority=" ＞ ".join(priorities), key=priorities[0], stats=stats,
                 panelBasis="以下目标取自所引攻略。带命座或技能说明的数值仅适用于相应条件。",
                 note="数值来自该角色攻略列出的毕业面板。充能需求会随队友产球、西风武器和循环长度变化。各数值后的命座或技能条件需一并满足。",
                 team=teams[0], teamNote="四个席位取自同一套配队，可点开队友查看各自的配装。",
                 weapon4=weapons[4], weapon5=weapons[5], weaponNote="同星级武器按来源的推荐顺序排列，换武器后请重新核对面板。",
                 play=dict(summary=("天赋培养顺序参考：" + talent.replace(">", "＞")) if talent else "按本页的主词条、面板和队友组建队伍。", steps=[]))
    char["builds"] = [build]
    return char, teams, new_sets, new_weapons, files


def report(lines):
    text = "\n".join(lines)
    print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as stream:
            stream.write("### 新角色检查\n\n" + text + "\n")


def run(replay=None):
    now = datetime.now(ASIA)
    data = read_atlas()
    validate(data)
    versions = db("version/characters")
    existing = {c["id"] for c in data["characters"] if not c["id"].startswith("traveler-")}
    # A stale upstream mirror must never erase local characters or report a false all-clear.
    if not isinstance(versions, dict) or len(set(versions) & existing) < len(existing) * 0.8:
        raise ValueError("角色名单不完整，等待资料源恢复")
    candidates = sorted(set(versions) - existing - SHARED_AVATARS)
    if replay:
        if replay not in existing or replay in SHARED_AVATARS:
            raise ValueError("演练仅可使用已收录的普通角色")
        data["characters"] = [c for c in data["characters"] if c["id"] != replay]
        # Simulate the first import, before any hand-written team profiles existed for this character.
        data["lineups"] = [lineup for lineup in data["lineups"] if replay not in lineup["members"]]
        candidates = [replay]
    pending, packs = {}, {}
    for key in candidates:
        try:
            packs[key] = collect(key, versions[key], data, now)
        except (Pending, OSError, TimeoutError) as error:
            pending[key] = str(error)
    # A same-banner pair may refer to one another; a missing guide must not leave a broken teammate.
    known_names = {c["name"] for c in data["characters"]}
    while packs:
        names = known_names | {pack[0]["name"] for pack in packs.values()}
        invalid = []
        for key, (char, teams, *_) in packs.items():
            complete = {}
            for team in teams:
                roster = frozenset(team)
                if roster <= names:
                    complete.setdefault(roster, team)
            if complete:
                first, *alternatives = complete.values()
                build = char["builds"][0]
                build["team"] = first
                build["teamAlternatives"] = alternatives
            else:
                invalid.append(key)
        if not invalid:
            break
        for key in invalid:
            del packs[key]
            pending[key] = "阵容仍有未收录的队友"
    if packs:
        with tempfile.TemporaryDirectory() as tmp:
            stage = Path(tmp)
            for char, _, sets, weapons, files in packs.values():
                data["characters"].insert(0, char)
                data["sets"].update(sets)
                data["weapons"].update(weapons)
                for name, content in files.items():
                    dest = stage / name
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(content)
            data["meta"]["version"] = max([data["meta"]["version"], *(c[0]["version"] for c in packs.values())], key=version_key)
            data["meta"]["updated"] = now.date().isoformat()
            validate(data, stage)
            if not replay:
                for path in stage.rglob("*.png"):
                    dest = ROOT / path.relative_to(stage)
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(path.read_bytes())
                write_atlas(data)
    lines = [f"已比对 {len(versions)} 个上游角色标识，新增 {len(packs)} 份，待补 {len(pending)} 份。"]
    for char, *_ in packs.values():
        b = char["builds"][0]
        lines.append(f"- {char['name']} · {b['set']} · {len(b['stats'])} 项面板 · {' / '.join(b['team'])}")
    lines.extend(f"- {key} · {why}" for key, why in pending.items())
    report(lines)
    if replay and not packs:
        raise SystemExit("演练未生成完整攻略")


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--replay", metavar="CHARACTER", help="用现有角色演练完整导入，不写入仓库")
    run(args.parse_args().replay)
