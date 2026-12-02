# 提瓦特档案馆 · 原神角色养成图鉴

[打开在线图鉴](https://chrismwuzhang.github.io/teyvat-field-guide/)

角色图鉴和收藏默认先列五星，再列四星。每个星级内按首次可获取的日期从新到旧排列，同一天上线的角色按中文名拼音排列。也可切换为最早上线优先。每张角色卡都标有上线日期，进入角色详情后可点开日期查看来源。

按元素、星级、武器和定位筛选角色，也可以搜索角色别名、圣遗物、武器或词条。首页显示当前收录数量、资料版本和最近一次内容更新日期。

每套配装包含圣遗物主副词条、毕业面板、四星与五星武器及四人配队。角色详情的「玩法与阵容」可以切换队伍，查看当前角色的打法、队友分工、配装与循环条件，以及该队的攻略依据。旅行者按元素形态匹配阵容，奇偶的元素转换示例用于大世界。毕业面板的等级、武器和增益条件见对应配装。

角色详情的「复刻时间」按国服日期列出首次上线、首次活动祈愿 UP 和历次复刻。四星在同期双卡池陪跑只计一次。集录祈愿和溯光祈愿另列。每期都标明起止日期，并附当期公告。[历期祈愿档案](https://genshin-impact.fandom.com/wiki/Wish/List)

## 预览与发布

用浏览器打开 `index.html` 即可使用。`main` 有新提交时，GitHub Actions 校验角色、装备、图片和队友引用，并将网页发布到 GitHub Pages。

`data/atlas.js` 保存图鉴资料，`app.js` 负责筛选和浏览交互，`assets/` 保存随站发布的图片与字体。

## 按需更新角色与祈愿

需要更新时，在对话中说“更新图鉴”即可。手动启动后，更新程序比对 Genshin DB 的角色名单，优先按角色正式可获取的日期判断实装情况，缺少这项记录时参考已开启的角色祈愿。中文装备名、类型和星级取自游戏数据，配装、带条件的面板目标和四人阵容来自对应角色的实装后攻略。每份档案可查看参考链接。[角色实装日期](https://genshin-impact.fandom.com/wiki/Character/List) · [Genshin DB](https://github.com/theBowja/genshin-db) · [祈愿日历](https://github.com/MadeBaruna/paimon-moe/blob/main/src/data/banners.js) · [Aurum 攻略](https://aurumgg.com/genshin/builds/)

资料齐全后，更新任务向 `main` 提交图鉴资料与素材，并触发网站发布。缺少面板、队友或必要装备时，运行摘要列出原因，等下次手动更新时再核对。相同资料仅提交一次。每次成功部署都可通过网站的 `revision.txt` 核对提交版本。[查看更新记录](https://github.com/ChrisMwUZHANG/teyvat-field-guide/actions/workflows/sync.yml) · [查看发布记录](https://github.com/ChrisMwUZHANG/teyvat-field-guide/actions/workflows/pages.yml)

每次手动更新也会核对已开启的祈愿，即使当期只有老角色复刻。可单独运行 `python3 scripts/wish_history.py` 刷新祈愿数据。

新角色导入时保留攻略给出的各套完整四人阵容。已逐队整理的操作、配装条件和出处保存在 `data/atlas.js` 的 `lineups` 中，同队四名角色共享一份说明，并各自显示自己的操作要点。

也可以在 GitHub 的「按需更新角色攻略」中选择 **Run workflow**。可选的 `replay` 参数接受已收录角色的英文 ID，用于在内存中重演导入。例如 `mitya` 会检查米提亚的圣遗物、面板、武器和阵容。也可以在本地运行 `python3 scripts/sync_guides.py --replay mitya`。

## 资料与素材

游戏角色与装备图像版权归米哈游 / HoYoverse 所有。游戏资料与配装参考链接可在站内「图鉴说明」和各角色档案中查看。数据与字体的上游许可收录在 [licenses](./licenses/) 目录。
