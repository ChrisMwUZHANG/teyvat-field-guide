"""Generate local stat tables from public game data. Never reads an account export."""
import argparse
import json
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
ENKA = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/gi/'
SCANNER = 'https://ggartifact.com/good/genshin_scanner_data.json'


def generate(load):
    mappings = load('genshin_scanner_data')['mappings']
    zh = load('locs')['zh-cn']
    atlas = (ROOT / 'data/atlas.js').read_text(encoding='utf-8')
    guides = {c['name']: c['id'] for c in json.loads(atlas.split('=', 1)[1].strip()[:-1])['characters']}
    data = {'characters': {}, 'weapons': {}, 'sets': {}}
    for kind, file, group in [('characters', 'avatars', 'characters'), ('weapons', 'weapons', 'weapons'),
                              ('sets', 'relics', 'artifactSets')]:
        source = load(file)
        source = source.get('Sets', source)
        table = {}
        for row in source.values():
            name = zh.get(str(row.get('NameTextMapHash', row.get('Name'))))
            table.setdefault(name, row)
        for item in mappings[group]:
            name = item['n']['zh']
            row = table[name]
            entry = dict(name=name, rarity=item['r'])
            if kind == 'sets':
                entry['bonus'] = row['AddProps']
            else:
                entry.update(base=row['BaseProps'], growth=row['PropGrowCurves'])
                if kind == 'characters':
                    entry.update(guide=guides.get(name, 'manekin' if name.startswith('奇偶') else ''),
                                 asc=row['PromoteProps'])
                else:
                    entry.update(asc=row['BasePromote'], refine=row['RefineProps'],
                                 type=['', '单手剑', '双手剑', '弓', '长柄武器', '法器'][row['WeaponType']])
            data[kind][item['id']] = entry
    data.update(curves=load('curves'), levels=load('relic_levels'))
    return data


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, help='Folder of public reference tables for an offline build')
    args = parser.parse_args()

    def load(name):
        if args.cache:
            return json.loads((args.cache / (name + '.json')).read_text())
        url = SCANNER if name == 'genshin_scanner_data' else ENKA + name + '.json'
        with urlopen(url, timeout=30) as response:
            return json.load(response)

    tables = generate(load)
    print({key: len(group) for key, group in tables.items()})
    payload = json.dumps(tables, separators=(',', ':'), ensure_ascii=False)
    (ROOT / 'data/stats.js').write_text('window.TEYVAT_STATS=' + payload + ';\n', encoding='utf-8')
