# 提瓦特档案馆 · 原神角色养成图鉴

[打开在线图鉴](https://chrismwuzhang.github.io/teyvat-field-guide/)

按元素、星级、武器和定位筛选角色，也可以搜索角色别名、圣遗物、武器或词条。首页显示当前收录数量、资料版本和最近一次内容更新日期。

每套玩法包含圣遗物主副词条、毕业面板、四星与五星武器、四人配队和操作顺序。命座建议可在各角色页查看。毕业面板默认以角色和武器 90 级、无临时增益为基准，具体条件见对应玩法。

## 预览与发布

用浏览器打开 `index.html` 即可使用。`main` 有新提交时，GitHub Actions 校验角色、装备、图片和队友引用，并将网页发布到 GitHub Pages。

`data/atlas.js` 保存图鉴资料，`app.js` 负责筛选和浏览交互，`assets/` 保存随站发布的图片与字体。

## 新角色自动更新

GitHub 每天按北京时间 20:17 检查新角色，排队时会稍晚。更新程序比对 Genshin DB 的角色名单与已开始的角色祈愿，非祈愿角色也可通过角色百科的实装记录确认。中文装备名、类型和星级取自游戏数据，配装、带条件的面板目标和四人阵容来自对应角色的实装后攻略。每份档案可查看参考链接。[Genshin DB](https://github.com/theBowja/genshin-db) · [祈愿日历](https://github.com/MadeBaruna/paimon-moe/blob/main/src/data/banners.js) · [Aurum 攻略](https://aurumgg.com/genshin/builds/)

资料齐全后，更新任务向 `main` 提交图鉴资料与素材，并触发网站发布。缺少面板、队友或必要装备时，运行摘要列出原因，下次自动重查。相同资料不会重复提交。每次成功部署都可通过网站的 `revision.txt` 核对提交版本。[查看更新记录](https://github.com/ChrisMwUZHANG/teyvat-field-guide/actions/workflows/sync.yml) · [查看发布记录](https://github.com/ChrisMwUZHANG/teyvat-field-guide/actions/workflows/pages.yml)

在「检查新角色与攻略」中选择 **Run workflow** 可立即检查。可选的 `replay` 参数接受已收录角色的英文 ID，用于在内存中重演导入。例如 `mitya` 会检查米提亚的圣遗物、面板、武器和阵容。也可以在本地运行 `python3 scripts/sync_guides.py --replay mitya`。

## 资料与素材

游戏角色与装备图像版权归米哈游 / HoYoverse 所有。游戏资料与配装参考链接可在站内「图鉴说明」和各角色档案中查看。数据与字体的上游许可收录在 [licenses](./licenses/) 目录。
