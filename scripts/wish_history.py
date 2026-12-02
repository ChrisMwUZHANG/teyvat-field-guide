"""Refresh past and currently open character wishes when the guide is updated."""

import json
import os
import re
from datetime import date, datetime
from urllib.parse import urlencode

from atlas_data import read_atlas, validate, version_key, write_atlas
from sync_guides import ASIA, get, normalized

WIKI = "https://genshin-impact.fandom.com"
HISTORY_URL = WIKI + "/wiki/Wish/List"
KINDS = {"Character Event": "event", "Chronicled": "chronicled", "Lightrace": "lightrace"}
LUNA = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"]
SPECIAL_NAMES = {
    "Ode to the Dawn Breeze": "晨风之诗",
    "Remembrance of Jade and Stone": "玉岩之忆",
    "Thunder Rends the Plains on High": "鸣雷贯天原",
    "Roving Chalice of Dewgrass": "露草的行盏",
    "Dewlit Tranquility": "露景涓然",
    "Heavenlit Prophecy": "辉天的星告",
    "Names Forged Beneath Blazing Skies": "炎天铸名",
}


def wiki(**params):
    return json.loads(get(WIKI + "/api.php?" + urlencode(dict(format="json", **params))))


def template_fields(article, name):
    block = re.search(r"^\{\{" + name + r"[ \t]*\n(.*?)^\}\}", article, re.M | re.S | re.I)
    if not block:
        raise ValueError(f"祈愿页面缺少 {name} 模板")
    return {key: value.strip() for key, value in re.findall(r"^\|([\w]+)[ \t]*=[ \t]*([^\n]*)", block[1], re.M)}


def parse_banner(page, article, now):
    info = template_fields(article, "Wish")
    if info["type"] == "Weapon Event":
        return None
    kind = KINDS[info["type"]]
    start = datetime.fromisoformat(info["time_start"]).replace(tzinfo=ASIA)
    if start > now:
        return None
    end = datetime.fromisoformat(info["time_end"]).replace(tzinfo=ASIA)
    if end < start:
        raise ValueError(f"{page} 的结束时间早于开始时间")
    change = re.search(r"\{\{Change History\s*\|\s*([^|}\n]+)", article, re.I)
    if not change:
        raise ValueError(f"{page} 缺少版本")
    version = change[1].strip()
    if version.startswith("Luna "):
        version = "6." + str(LUNA.index(version.split()[1]))
    version_key(version)
    pool = template_fields(article, "Wish Pool")
    suffix = "_F" if kind == "event" else ""
    banner = {
        "page": page, "kind": kind, "version": version,
        "start": start.date().isoformat(), "end": end.date().isoformat(),
        "five": [normalized(name) for name in pool["character_5" + suffix].split(";")],
        "four": [normalized(name) for name in pool["character_4" + suffix].split(";")],
        "source": info["link"],
    }
    if kind != "event":
        name = page.rsplit("/", 1)[0]
        banner["name"] = SPECIAL_NAMES.get(name, name)
    return banner


def fetch_banners(now):
    links = wiki(action="parse", page="Wish/List", prop="links")["parse"]["links"]
    titles = []
    for link in links:
        title = link["*"]
        day = re.search(r"/(\d{4}-\d{2}-\d{2})$", title)
        if link["ns"] == 0 and day and date.fromisoformat(day[1]) <= now.date() and not title.startswith("Epitome Invocation/"):
            titles.append(title)
    banners = []
    for offset in range(0, len(titles), 30):
        batch = titles[offset:offset + 30]
        payload = wiki(action="query", prop="revisions", rvprop="content", rvslots="main",
                       formatversion=2, titles="|".join(batch), redirects=1)
        pages = payload["query"]["pages"]
        for page in pages:
            article = page["revisions"][0]["slots"]["main"]["content"]
            banner = parse_banner(page["title"], article, now)
            if banner:
                banners.append(banner)
    return sorted(banners, key=lambda b: (b["start"], b["kind"] != "event", b["page"]))


def refresh(data, banners, today):
    previous = data.get("wishes", {}).get("banners", [])
    removed = {b["page"] for b in previous} - {b["page"] for b in banners}
    if removed:
        raise ValueError("资料源缺少已收录的祈愿：" + "、".join(sorted(removed)))
    if banners == previous:
        return False
    data["wishes"] = {"updated": today.isoformat(), "source": HISTORY_URL, "banners": banners}
    data["meta"]["updated"] = today.isoformat()
    data["meta"]["version"] = max([data["meta"]["version"], *(b["version"] for b in banners)], key=version_key)
    validate(data)
    return True


def run():
    data = read_atlas()
    now = datetime.now(ASIA)
    banners = fetch_banners(now)
    changed = refresh(data, banners, now.date())
    if changed:
        write_atlas(data)
    result = f"已核对 {len(banners)} 个角色相关祈愿，" + ("已更新记录。" if changed else "与已收录资料一致。")
    print(result)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as stream:
            stream.write("\n### 角色祈愿记录\n\n" + result + "\n")


if __name__ == "__main__":
    run()
