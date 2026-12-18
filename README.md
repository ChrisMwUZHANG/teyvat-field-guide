# 提瓦特档案馆 · 原神角色养成图鉴

[打开在线图鉴](https://chrismwuzhang.github.io/teyvat-field-guide/)

角色图鉴和收藏默认先列五星，再列四星。每个星级内按首次可获取的日期从新到旧排列，同一天上线的角色按中文名拼音排列。也可切换为最早上线优先。每张角色卡都标有上线日期，进入角色详情后可点开日期查看来源。

按元素、星级、武器和定位筛选角色，也可以搜索角色别名、圣遗物、武器或词条。首页显示当前收录数量、资料版本和最近一次内容更新日期。

角色详情顶部的「玩法与阵容」决定圣遗物主副词条、毕业面板和四星／五星武器。切到其他标签或分享链接会保留当前选择。「玩法与阵容」标签列出四人的操作分工和攻略出处。相同职责可以共用配装，面板注明等级、武器、队伍增益或充能循环的适用条件。旅行者按元素形态匹配阵容，奇偶的元素转换示例用于大世界。

角色详情的「复刻时间」按国服日期列出首次上线、首次活动祈愿 UP 和历次复刻。四星在同期双卡池陪跑只计一次。集录祈愿和溯光祈愿另列。每期都标明起止日期，并附当期公告。[历期祈愿档案](https://genshin-impact.fandom.com/wiki/Wish/List)

## 预览与发布

用浏览器打开 `index.html` 即可使用。`main` 有新提交时，GitHub Actions 校验角色、装备、图片和队友引用，并将网页发布到 GitHub Pages。

`data/atlas.js` 保存图鉴资料，`app.js` 负责筛选和浏览交互，`assets/` 保存随站发布的图片与字体。

## 按需更新角色与祈愿

需要更新时，在对话中说“更新图鉴”即可。手动启动后，更新程序比对 Genshin DB 的角色名单，优先按角色正式可获取的日期判断实装情况，缺少这项记录时参考已开启的角色祈愿。中文装备名、类型和星级取自游戏数据，配装、带条件的面板目标和四人阵容来自对应角色的实装后攻略。每份档案可查看参考链接。[角色实装日期](https://genshin-impact.fandom.com/wiki/Character/List) · [Genshin DB](https://github.com/theBowja/genshin-db) · [祈愿日历](https://github.com/MadeBaruna/paimon-moe/blob/main/src/data/banners.js) · [Aurum 攻略](https://aurumgg.com/genshin/builds/)

资料齐全后，更新任务向 `main` 提交图鉴资料与素材，并触发网站发布。缺少面板、队友或必要装备时，运行摘要列出原因，等下次手动更新时再核对。相同资料仅提交一次。每次成功部署都可通过网站的 `revision.txt` 核对提交版本。[查看更新记录](https://github.com/ChrisMwUZHANG/teyvat-field-guide/actions/workflows/sync.yml) · [查看发布记录](https://github.com/ChrisMwUZHANG/teyvat-field-guide/actions/workflows/pages.yml)

每次手动更新也会核对已开启的祈愿，即使当期只有老角色复刻。可单独运行 `python3 scripts/wish_history.py` 刷新祈愿数据。

新角色导入时保留攻略给出的各套完整四人阵容，导入的备选队沿用对应攻略配装。人工核对过的阵容保存在 `data/atlas.js` 的 `lineups` 中，`gear` 按角色 ID 指定配装。整数引用该角色的基础玩法，字符串引用该角色的 `gearProfiles`，多项可选时列为数组。专用配装继承 `base` 指定的基础玩法，并记录差异、面板条件与资料来源。

也可以在 GitHub 的「按需更新角色攻略」中选择 **Run workflow**。可选的 `replay` 参数接受已收录角色的英文 ID，用于在内存中重演导入。例如 `mitya` 会检查米提亚的圣遗物、面板、武器和阵容。也可以在本地运行 `python3 scripts/sync_guides.py --replay mitya`。

## 资料与素材

游戏角色与装备图像版权归米哈游 / HoYoverse 所有。游戏资料与配装参考链接可在站内「图鉴说明」和各角色档案中查看。数据与字体的上游许可收录在 [licenses](./licenses/) 目录。

## 我的账号

从 [我的账号](https://chrismwuzhang.github.io/teyvat-field-guide/#account) 导入 [GGScanner OCR](https://github.com/Anyrainel/GGScanner) 的 GOOD v3 JSON。导入前核对角色、武器、圣遗物数量和异常提示。确认会替换本机旧档案及校准值。网站只在浏览器内处理，使用 localStorage 存储比对所需字段，不保存 UID、昵称、文件名或成就。保留原始导出文件以便换设备或浏览器后恢复。请勿把个人导出文件放在网站目录中。

导入后，图鉴和收藏可按拥有情况与毕业状态筛选，角色卡显示命座。面板毕业要求当前玩法适用的静态目标都达到下限。资料不足或条件待确认时保留待核对提示。点已拥有的角色可查看面板、进入个人档案或按当前阵容搭配五件。

角色按扫描文件里的装备归属匹配，闲置装备单列。等级、突破、武器属性、可识别的常驻增益、两件套和圣遗物词条用于估算静态面板。缺件或归属冲突时暂停估算，游戏内数值可手动校准。按当前玩法的区间下限计算差距，队伍、层数或其他条件无法确认时请参考面板说明。

「培养清单」按我的角色中当前选择的玩法核对套装、主词条、强化等级和面板下限。天赋未满以基础 10 级计，部分角色另列关键天赋的阶段目标。「可组阵容」按四人名单合并图鉴队伍，可排除第一队的四人。基础齐备指全员角色与武器至少 80 级且能估算装备，仍需核对玩法、循环与命座。「提升建议」逐件试算闲置 +20 圣遗物，保留已有两件套、四件套效果，不会分配或改动装备。不同方案可能用到同一件，手动校准过面板的角色不参与试换。

「提升建议」顶部的整套搭配在本地用五个不同部位试算，排除 +0、套装未识别和归属冲突的圣遗物，可选择是否借用他人装备。默认优先图鉴套装和主词条，凑不齐时标明放宽的限制。可切换为不限套装或只看面板。根据静态属性相对下限的缺口平方和排序，同分先少借用，再少换件。快速搜索若达到计算上限会显示提示，可选择继续完整搜索。结果不修改存档。

更新图鉴后可用 `python3 scripts/account_data.py` 手动重建 `data/stats.js`。公开数据来自 [GGArtifact 的扫描映射](https://ggartifact.com/good/genshin_scanner_data.json) 和 [Enka 的等级、装备与属性表](https://github.com/EnkaNetwork/API-docs/tree/master/store/gi)。使用 `node scripts/test_account.cjs` 验证导入、属性换算与条件判断。
