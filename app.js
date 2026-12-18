(() => {
  'use strict';
  const atlas = window.TEYVAT_ATLAS;
  const $ = (id) => document.getElementById(id);
  const charactersById = new Map(atlas.characters.map((c) => [c.id, c]));
  const charactersByName = new Map(atlas.characters.map((c) => [c.name, c]));
  const lineupsByKey = new Map((atlas.lineups || []).map((entry) => [lineupKey(entry.members), entry]));
  const colors = {
    '火': ['pyro', '223,116,90', '255,194,165'],
    '水': ['hydro', '86,153,206', '168,214,248'],
    '风': ['anemo', '97,179,159', '170,231,210'],
    '雷': ['electro', '153,124,204', '217,198,249'],
    '草': ['dendro', '137,162,86', '210,227,159'],
    '冰': ['cryo', '107,174,189', '192,232,239'],
    '岩': ['geo', '187,151,81', '242,217,159'],
    '共鸣': ['', '160,148,192', '223,210,234']
  };
  const tabs = [
    ['build', '圣遗物', 'flower', '圣遗物'], ['panel', '毕业面板', 'stats', '面板'],
    ['arms', '推荐武器', 'sword', '武器'], ['team', '玩法与阵容', 'users', '玩法配队'],
    ['cons', '推荐命座', 'spark', '命座'], ['reruns', '复刻时间', 'calendar', '复刻时间']
  ];
  const aliases = {
    '爆伤': '暴击伤害', '暴伤': '暴击伤害', '精通': '精通', '双爆': '双暴',
    '主c': '站场输出', '副c': '后台输出', '奶妈': '治疗', '草套': '深林的记忆',
    '风套': '翠绿之影', '绝缘套': '绝缘之旗印', '冰套': '冰风迷途的勇士',
    '宗室套': '昔日宗室之仪', '剧团套': '黄金剧团', '猎人套': '逐影猎人'
  };
  const pageSize = 24;
  const defaultSort = 'new';
  const bookmarkKey = 'teyvat-atlas:bookmarks:v1';
  const sessionId = String(Math.random());
  let limit = pageSize;
  let matches = [];
  let lastFilterKey = '';
  let lastTrigger = null;
  let activeGuide = '';
  let noticeTimeout;
  let saved = readSaved();

  function html(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
  }
  function icon(name, extra = '') {
    return '<svg class="icon ' + extra + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }
  function elementImage(el, className = '') {
    const file = colors[el]?.[0];
    return file
      ? '<img class="' + className + '" src="assets/elements/' + file + '.png" alt="" aria-hidden="true">'
      : icon('compass', className);
  }
  function theme(el) {
    const [, rgb, pale] = colors[el] || colors['共鸣'];
    return '--rgb:' + rgb + ';--pale:' + pale;
  }
  function readSaved() {
    try {
      const entries = JSON.parse(localStorage.getItem(bookmarkKey) || '[]');
      return new Set(Array.isArray(entries) ? entries.filter((id) => charactersById.has(id)) : []);
    } catch { return new Set(); }
  }
  function notice(message) {
    clearTimeout(noticeTimeout);
    $('toast').textContent = message;
    $('toast').classList.add('on');
    noticeTimeout = setTimeout(() => $('toast').classList.remove('on'), 1500);
  }
  function route() { return new URLSearchParams(location.hash.slice(1)); }
  function setParams(changes, pushDepth) {
    const params = route();
    for (const [key, value] of Object.entries(changes)) {
      if (value === '' || value === null || value === undefined) params.delete(key);
      else params.set(key, value);
    }
    const fragment = params.toString();
    const url = location.pathname + location.search + (fragment ? '#' + fragment : '');
    if (pushDepth !== undefined) history.pushState({ atlasSession: sessionId, depth: pushDepth }, '', url);
    else history.replaceState(history.state, '', url);
    sync();
  }
  function normal(value) {
    return String(value).normalize('NFKC').toLowerCase().replace(/[\s·「」【】（）()／/._-]/g, '');
  }
  function searchable(c, b) {
    const values = [c.name, c.alias, c.id, c.title, c.element, c.weapon, c.region,
      b.name, b.set, b.alt, b.roles.join(' '), b.sands, b.goblet, b.circlet,
      b.key, b.priority, b.weapon4.join(' '), b.weapon5.join(' '), b.stats.map((s) => s[0]).join(' ')];
    if (b.priority.includes('暴击率') && b.priority.includes('暴击伤害')) values.push('双暴');
    return normal(values.join(' '));
  }
  const choicesByCharacter = new Map(atlas.characters.map((c) => [c.id, lineupChoices(c)]));
  const index = new Map(atlas.characters.map((c) => {
    const entries = choicesByCharacter.get(c.id).flatMap((choice) => choice.refs.map((ref) => {
      const gear = gearFor(c, ref);
      return { choice, ref, gear, text:searchable(c, gear) };
    }));
    return [c.id, entries];
  }));
  const pinyin = new Intl.Collator('zh-CN-u-co-pinyin');
  function filtered(params, sortOrder,personalize=false) {
    const element = params.get('e');
    const rarity = params.get('r');
    const weapon = params.get('w');
    const role = params.get('p');
    const tokens = (params.get('q') || '').trim().split(/\s+/).filter(Boolean).map((token) => {
      const term = normal(token);
      return normal(aliases[term] || term);
    });
    const result = [];
    for (const c of atlas.characters) {
      if (params.get('f') === '1' && !saved.has(c.id)) continue;
      if (element && c.element !== '共鸣' && c.element !== element) continue;
      if (rarity && c.rarity !== Number(rarity)) continue;
      if (weapon && c.weapon !== weapon) continue;
      const entries=index.get(c.id);
      const preferred=personalize && entries[account.play(c.id)];
      const match = (preferred?[preferred,...entries]:entries).find(({ gear, text }) => {
        if (role && !gear.roles.includes(role)) return false;
        if (c.element === '共鸣' && element && gear.resonance && gear.resonance !== element) return false;
        return tokens.every((token) => text.includes(token));
      });
      if (match) result.push({ c, ...match,profile:personalize?account.status(c,match.gear):null });
    }
    return result.sort(({ c: a }, { c: b }) => {
      if (a.rarity !== b.rarity) return b.rarity - a.rarity;
      if (sortOrder !== 'name') {
        const byDate = (a.released || '').localeCompare(b.released || '');
        if (byDate) return sortOrder === 'old' ? byDate : -byDate;
      }
      return pinyin.compare(a.name, b.name);
    });
  }
  function mainSets(b) {
    return b.set.split('+').map((value) => {
      const part = value.trim();
      const match = part.match(/^(.*?)\s*([24])件$/);
      return { name: match ? match[1].trim() : part, pieces: match?.[2] || '4' };
    });
  }
  function relicImage(name, slot = 'flower') {
    const set = atlas.sets[name];
    return set ? '<img loading="lazy" src="assets/sets/' + set.key + '-' + slot + '.' + (set.ext || 'webp') + '" alt="">' : icon('flower');
  }
  function portrait(c) {
    return 'assets/portraits/' + c.portrait + '.' + (c.portraitExt || 'webp');
  }
  function favoriteButton(c, inDetail = false) {
    const marked = saved.has(c.id);
    const label = (marked ? '取消收藏' : '收藏') + c.name;
    return '<button type="button" class="' + (inDetail ? 'bookmark-detail' : 'card-save') +
      '" data-save="' + c.id + '" aria-label="' + html(label) + '" title="' + html(label) +
      '" aria-pressed="' + marked + '">' + icon('bookmark') + (inDetail ? '<span>' + (marked ? '已收藏' : '收藏') + '</span>' : '') + '</button>';
  }
  function stars(rarity) {
    return '<span class="stars" aria-label="' + rarity + '星">' + '★'.repeat(rarity) + '</span>';
  }
  function releaseTime(value) {
    const date = html(value);
    return '<time datetime="' + date + '">' + date + '</time>';
  }
  function cardProfile(p){
    if(!p)return '';
    if(!p.owned)return '<span class="card-profile absent">未导入</span>';
    if(p.conflict)return '<span class="card-profile"><span>已拥有</span><strong class="pending">命座待核对</strong></span>';
    return '<span class="card-profile"><span>已拥有 · <b>'+p.cons+'</b></span><strong class="'+p.kind+'">'+p.label+'</strong></span>';
  }
  function guideProfile(c,b){
    const p=account.status(c,b);
    if(!p?.owned)return '';
    return '<div class="guide-profile"><div><b>已拥有</b> '+(p.conflict?'':p.level+' 级 · ')+p.cons+'　<strong class="'+p.kind+'">'+p.label+'</strong></div>'+
      '<div><button class="account-link" data-profile="characters">我的角色 ›</button><button class="account-link" data-profile="advice">搭配五件 ›</button></div></div>';
  }
  function profileFilters(params){
    const box=$('profile-filters');
    box.hidden=!account.hasData();
    if(box.hidden){box.replaceChildren();return;}
    const types=[['','全部'],['owned','已拥有'],['met','面板毕业'],['low','未毕业'],['pending','待核对'],['absent','未导入']];
    const selected=params.get('own')||'';
    const options=types.map(([k,label])=>{
      const passes=p=>!k||(k==='owned'?p.owned:p.kind===k);
      return {k,label,passes,n:matches.filter(x=>passes(x.profile)).length};
    });
    box.innerHTML='<div class="profile-tabs" role="group" aria-label="账号筛选">'+options.map(({k,label,n})=>
      '<button type="button" data-own="'+k+'" aria-pressed="'+(k===selected)+'">'+label+' <b>'+n+'</b></button>').join('')+
      '</div><small>按卡片玩法的静态面板下限判断。缺装备、扫描冲突或条件不明时需核对，未导入不代表未拥有。</small>';
    const filter=options.find(o=>o.k===selected);
    if(filter)matches=matches.filter(x=>filter.passes(x.profile));
  }
  function card({ c, choice, ref, gear:b,profile }, priority) {
    const set = mainSets(b)[0];
    const art = c.art ? 'assets/art/' + c.art + '.webp' : portrait(c);
    const type = c.art ? '' : ' is-icon';
    const dateId = 'card-date-' + c.id;
    const dateRow = c.released ? '<span class="card-release" id="' + dateId + '"><span>上线日期</span> ' +
      releaseTime(c.released) + '</span>' : '';
    return '<article class="card" data-id="' + c.id + '" style="' + theme(c.element) + '">' +
      '<button class="card-open" type="button" data-open="' + c.id + '" data-build="' + html(ref) +
      '" data-lineup="' + (choice.build ? '' : html(choice.id)) + '" aria-label="查看' + html(c.name + '的' + b.name + '配装'+(profile?.owned?'，已拥有，'+profile.cons+'，'+profile.label:profile?'，未导入':'')) +
      '"' + (dateRow ? ' aria-describedby="' + dateId + '"' : '') + '>' +
      '<span class="card-visual">' + elementImage(c.element, 'card-watermark') +
      '<img class="card-art' + type + '" src="' + art + '" alt="" loading="' + (priority ? 'eager' : 'lazy') + '" decoding="async">' +
      '<span class="element-medal" title="' + c.element + '">' + elementImage(c.element) + '</span>' +
      '<span class="card-name-block">' + stars(c.rarity) + '<span class="card-name">' + html(c.name) + '</span></span></span>' +
      '<span class="card-body">'+cardProfile(profile)+'<span class="card-meta"><span class="role">' + html(b.roles[0]) + '</span><span class="sep"></span><span>' +
      (c.element === '共鸣' ? '共鸣' : c.element) + ' · ' + c.weapon + '</span></span>' +
      '<span class="card-set">' + relicImage(set.name) + '<span>' + html(b.set) + '</span></span>' +
      '<span class="card-key"><span class="key-label">关键词条</span><span class="key-value">' + html(b.key) + '</span></span>' +
      dateRow + '</span></button>' + favoriteButton(c) + '</article>';
  }
  function drawCards() {
    const entries = matches.slice(0, limit);
    $('cards').innerHTML = entries.map((entry, i) => card(entry, i < 8)).join('');
    $('load-row').hidden = matches.length <= limit;
    $('page-count').textContent = '已显示 ' + entries.length + ' / ' + matches.length + ' 份档案';
  }
  function updateBookmarksNav() {
    $('saved-count').textContent = saved.size;
    $('saved-count').hidden = saved.size === 0;
  }
  const account = window.createAccount({ $, html, icon, normal, portrait, theme, relicImage, mainSets,
    guides:filtered(new URLSearchParams(),defaultSort).map(entry=>entry.c), charactersById, index,
    onRestore:()=>{setParams({account:null,own:'owned'});window.scrollTo(0,0);notice('已导入这台设备');},
    open:(entry,trigger,tab='panel')=>openGuide(entry.c.id,entry.ref,trigger,entry.choice.build?null:entry.choice.id,tab) });
  function drawCatalog(params) {
    const favorites = params.get('f') === '1';
    const active = ['own','q', 'e', 'r', 'w', 'p'].some((k) => params.get(k));
    const personal = params.has('account');
    $('account').hidden = !personal;
    $('public-guide').hidden = personal;
    $('nav-account').classList.toggle('active',personal);
    $('nav-account').setAttribute('aria-pressed',String(personal));
    updateBookmarksNav();
    $('nav-saved').classList.toggle('active', favorites);
    $('nav-all').classList.toggle('active', !favorites && !personal);
    $('nav-saved').setAttribute('aria-pressed', String(favorites));
    $('nav-all').setAttribute('aria-pressed', String(!favorites && !personal));
    if (personal) { account.show(); return; }
    $('catalog-heading').textContent = favorites ? '我的收藏' : '角色档案';
    const query = params.get('q') || '';
    if ($('search').value !== query) $('search').value = query;
    $('clear-query').hidden = !query;
    for (const [id, key] of [['rarity','r'],['weapon','w'],['role','p']]) $(id).value = params.get(key) || '';
    const requestedSort = params.get('s');
    const sortOrder = ['old', 'name'].includes(requestedSort) ? requestedSort : defaultSort;
    $('sort').value = sortOrder;
    $('reset').disabled = !active;
    $('elements').querySelectorAll('button').forEach((button) => {
      const selected = button.dataset.element === (params.get('e') || '');
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    matches = filtered(params, sortOrder,true);
    profileFilters(params);
    $('result-count').textContent = matches.length + ' 份';
    drawCards();
    $('empty').hidden = matches.length !== 0;
    if (!matches.length) {
      const noFavorites = favorites && !saved.size;
      $('empty').innerHTML = icon(noFavorites ? 'bookmark' : 'search') + '<h3>' +
        (noFavorites ? '还没有收藏角色' : '未找到匹配的角色') + '</h3><p>' +
        (noFavorites ? '点按角色卡右上角的书签，就能在这台设备上随时查看。' : '试试其他角色名、装备名，或放宽筛选条件。') +
        '</p><button class="secondary-btn" data-empty-action="' + (noFavorites ? 'browse' : 'reset') + '">' +
        (noFavorites ? '浏览角色图鉴' : '清空筛选') + '</button>';
    }
  }
  function toggleSave(id) {
    const c = charactersById.get(id);
    if (!c) return;
    if (saved.has(id)) saved.delete(id); else saved.add(id);
    let persisted = true;
    try { localStorage.setItem(bookmarkKey, JSON.stringify([...saved])); }
    catch { persisted = false; }
    const focusWasCard = document.activeElement?.dataset.save === id && !$('detail-dialog').open;
    drawCatalog(route());
    if ($('detail-dialog').open) {
      const button = $('detail-inner').querySelector('.bookmark-detail');
      if (button) {
        button.setAttribute('aria-pressed', String(saved.has(id)));
        button.setAttribute('aria-label', (saved.has(id) ? '取消收藏' : '收藏') + c.name);
        button.title = button.getAttribute('aria-label');
        button.querySelector('span').textContent = saved.has(id) ? '已收藏' : '收藏';
      }
    } else if (focusWasCard) {
      const next = $('cards').querySelector('[data-save="' + id + '"]') || $('cards').querySelector('[data-save]') || $('nav-saved');
      next.focus({ preventScroll: true });
    }
    notice(saved.has(id) ? '已收藏 ' + c.name + (persisted ? '' : '（本次浏览）') : '已取消收藏 ' + c.name);
  }
  function resetFilters() { setParams({ own:null, q:null, e:null, r:null, w:null, p:null }); }
  function navigate(savedOnly) {
    limit = pageSize;
    setParams({ account:null, f:savedOnly ? '1' : null, own:null, q:null, e:null, r:null, w:null, p:null, c:null, b:null, t:null, l:null });
    window.scrollTo(0,0);
  }

  function openGuide(id, buildIndex = 0, trigger = null, lineup = null, tab = null) {
    if (!charactersById.has(id)) return;
    if (!$('detail-dialog').open) lastTrigger = trigger || document.activeElement;
    const depth = history.state?.atlasSession === sessionId ? history.state.depth || 0 : 0;
    setParams({ c:id, b:buildIndex && buildIndex !== '0' ? buildIndex : null, t:tab, l:lineup }, depth + 1);
  }
  function closeGuide() {
    if (history.state?.atlasSession === sessionId && history.state.depth > 0) history.go(-history.state.depth);
    else setParams({ c:null, b:null, t:null, l:null });
  }
  function guideState(params) {
    const c = charactersById.get(params.get('c'));
    if (!c) return null;
    const choices = choicesByCharacter.get(c.id);
    const raw = params.get('b') || '0';
    const requested = /^\d+$/.test(raw) ? Number(raw) : raw;
    const native = Number.isInteger(requested) && requested >= 0 && requested < c.builds.length ? requested : 0;
    const lineup = params.get('l');
    const choice = (lineup && choices.find((item) => item.id === lineup || (item.build && lineupKey(item.members) === lineup))) || choices[native];
    const ref = choice.refs.includes(requested) ? requested :
      choice.refs.find((key) => typeof key === 'string' && c.gearProfiles[key].base === requested) ?? choice.refs[0];
    const tab = tabs.some(([id]) => id === params.get('t')) ? params.get('t') : 'build';
    return { c, choice, ref, b:gearFor(c, ref), tab };
  }
  function gearFor(c, ref) {
    if (typeof ref === 'number') return c.builds[ref];
    const variant = c.gearProfiles[ref];
    const source = variant.source;
    return { ...c.builds[variant.base], ...variant, sources:{ build:source, panel:source, arms:source } };
  }
  function headerForGuide(c) {
    const releaseDate = c.released ? '<a class="release-date" href="' + html(c.releaseSource || atlas.meta.releaseSource) +
      '" target="_blank" rel="noopener" title="查看上线日期来源">上线 ' + releaseTime(c.released) + '</a>' : '';
    return '<header class="detail-banner" style="' + theme(c.element) + '">' +
      '<button type="button" class="close-btn" data-close aria-label="关闭角色档案" autofocus>' + icon('close') + '</button>' +
      '<div class="detail-portrait"><img src="' + portrait(c) + '" alt=""></div>' +
      '<div class="detail-identity">' + stars(c.rarity) + '<h2 id="guide-name">' + html(c.name) + '</h2>' +
      '<p>' + elementImage(c.element) + html(c.element === '共鸣' ? '元素随旅行者' : c.element + '元素') +
      '<i>·</i>' + html(c.weapon) + '<i>·</i>' + html(c.region) + '</p>' + releaseDate + '</div>' + favoriteButton(c, true) + '</header>' +
      '<div id="detail-selection"></div>' +
      '<div class="detail-tabs" role="tablist" aria-label="角色档案分类">' + tabs.map(([id, title, symbol, shortTitle]) =>
        '<button type="button" role="tab" id="tab-' + id + '" data-tab="' + id + '" aria-label="' + title + '" aria-controls="guide-panel">' +
        icon(symbol) + '<span class="tab-full">' + title + '</span><span class="tab-short">' + shortTitle + '</span></button>'
      ).join('') + '</div><div id="guide-panel" class="guide-panel" role="tabpanel" tabindex="0"></div>';
  }
  function keyCallout(b) {
    return '<div class="key-callout">' + icon('gem') + '<span>毕业关键词条</span><strong>' + html(b.key) + '</strong></div>';
  }
  function sectionTitle(text, hint = '') {
    return '<h3 class="detail-title"><i aria-hidden="true"></i>' + text + (hint ? '<small>' + hint + '</small>' : '') + '</h3>';
  }
  function buildPanel(b) {
    const chosen = mainSets(b);
    const firstSet = chosen[0].name;
    const slotNote = chosen.length > 1 ? '两件套可自由分配部位，余下一件按词条选散件。'
      : atlas.sets[firstSet].rarity === 4 ? '套装件最高四星，可留一件五星散件补足主词条。'
      : '任选四个部位凑齐套装，余下一件可用词条更好的散件。';
    const options = (value) => value.split(/\s*[/／]\s*/).map((part) =>
      '<span class="stat-option">' + html(part) + '</span>').join('<span class="stat-or"> / </span>');
    const slots = [
      ['flower','生之花','生命值（固定）'], ['plume','死之羽','攻击力（固定）'],
      ['sands','时之沙',b.sands], ['goblet','空之杯',b.goblet], ['circlet','理之冠',b.circlet]
    ];
    const priority = b.priority.split(/\s*(?:＞|>)\s*/).filter(Boolean);
    return keyCallout(b) + sectionTitle('圣遗物搭配') +
      '<div class="set-choices"><div class="preferred-set"><span class="row-label">推荐</span>' +
      chosen.map((s) => '<div class="set-pill">' + relicImage(s.name) + '<strong>' + html(s.name) + '</strong><span>' + s.pieces + ' 件</span></div>').join('<span class="set-plus">+</span>') +
      '</div><div class="alternative"><span class="row-label">备选</span><p>' + html(b.alt) + '</p></div></div>' +
      sectionTitle('部位主词条') + '<div class="slot-grid">' + slots.map(([slot, label, value], i) => '<div class="slot">' +
        relicImage(chosen.length > 1 && (i === 2 || i === 3) ? chosen[1].name : firstSet, slot) +
        '<span>' + label + '</span><strong>' + options(value) + '</strong></div>').join('') + '</div><p class="slot-note">' + slotNote + '</p>' +
      sectionTitle('副词条优先级') + '<ol class="priority-list">' + priority.map((value, i) => '<li><b>' + (i+1) + '</b><span>' + html(value) + '</span></li>').join('') + '</ol>';
  }
  function statValue(value) {
    return html(value.replace(/\b\d{4,5}\b/g, (digits) => Number(digits).toLocaleString('en-US')));
  }
  function statsPanel(b) {
    return keyCallout(b) + sectionTitle('毕业面板参考') +
      '<p class="panel-intro">' + html(b.panelBasis || '角色与武器均为 90 级，面板按无临时增益估算。武器及循环条件见下方。') + '</p>' +
      '<dl class="stat-grid">' + b.stats.map(([label, value]) => '<div><dt>' + html(label) + '</dt><dd>' + statValue(value) + '</dd></div>').join('') + '</dl>' +
      '<div class="guide-note">' + icon('info') + '<div><strong>面板适用条件</strong><p>' + html(b.note) + '</p></div></div>';
  }
  function weaponPanel(b) {
    return '<div class="weapon-columns">' + [5,4].map((rarity) =>
      '<section class="weapon-column rarity-' + rarity + '">' + sectionTitle((rarity === 4 ? '四星' : '五星') + '武器') +
      b['weapon' + rarity].map((name) => {
        const w = atlas.weapons[name];
        return '<div class="weapon-item"><div class="equip-frame"><img src="assets/weapons/' + w.key + '.' + (w.ext || 'webp') + '" alt=""></div><div>' +
          stars(rarity) + '<h4>' + html(name) + '</h4><span>副属性 · ' + html(w.stat) + '</span></div></div>';
      }).join('') + '</section>').join('') + '</div><div class="guide-note">' + icon('sword') +
      '<div><strong>武器怎么选</strong><p>' + html(b.weaponNote) + '</p></div></div>';
  }
  function teamGrid(c, members) {
    const key = lineupKey(members);
    return sectionTitle('四人阵容', '点按队友查看配装') + '<div class="team-grid">' + members.map((id) => {
      const mate = charactersById.get(id);
      const name = mate.name;
      const here = mate.id === c.id;
      const sameTeam = choicesByCharacter.get(id).find((choice) => lineupKey(choice.members) === key);
      const overlaps = mate.builds.map((plan) => plan.team.filter((n) => n !== name && members.includes(charactersByName.get(n).id)).length);
      const mateBuild = sameTeam ? (sameTeam.build ? sameTeam.refs[0] : 0) : overlaps.indexOf(Math.max(...overlaps));
      const tag = here ? 'div' : 'button';
      const control = here ? '' : ' type="button" data-teammate="' + mate.id + '" data-mate-build="' + mateBuild +
        '" data-lineup="' + (sameTeam && !sameTeam.build ? html(sameTeam.id) : '') + '" aria-label="查看队友' + html(name) + '的配装"';
      return '<' + tag + control + ' class="team-mate' + (here ? ' current' : '') + '" style="' + theme(mate.element) + '"><span class="team-portrait">' +
        '<img src="' + portrait(mate) + '" alt=""><span class="team-element">' + elementImage(mate.element) + '</span></span>' +
        '<strong>' + html(name) + '</strong><span class="team-desc">' + (here ? '当前角色' : mate.element + ' · ' + mate.weapon) + '</span></' + tag + '>';
    }).join('') + '</div>';
  }
  function lineupKey(members) { return [...members].sort().join('.'); }
  function lineupChoices(c) {
    const builds = c.builds.map((b, i) => ({
      id:'build-' + i, name:b.name, refs:[i], members:b.team.map((name) => charactersByName.get(name).id), build:b
    }));
    const seen = new Set(builds.map((choice) => lineupKey(choice.members)));
    const extra = [];
    for (const [id, entry] of lineupsByKey) {
      if (!entry.members.includes(c.id)) continue;
      if (seen.has(id)) continue;
      const binding = entry.gear[c.id];
      extra.push({ ...entry, id, refs:Array.isArray(binding) ? binding : [binding] });
      seen.add(id);
    }
    function relevance(entry) {
      return (entry.name.includes(c.name) ? 2 : 0) + (entry.focus === c.id ? 1 : 0);
    }
    extra.sort((a, b) => relevance(b) - relevance(a));
    for (const [i, b] of c.builds.entries()) {
      for (const team of b.teamAlternatives || []) {
        const members = team.map((name) => charactersByName.get(name).id);
        const id = lineupKey(members);
        if (seen.has(id)) continue;
        extra.push({ id, members, refs:[i], name:team.filter((name) => name !== c.name).join('、'), source:b.sources?.team || c.source });
        seen.add(id);
      }
    }
    return builds.concat(extra);
  }
  function selectionForGuide(c, choice, ref, gear) {
    const choices = choicesByCharacter.get(c.id);
    const options = choices.map((item) => '<option value="' + html(item.id) + '"' +
      (item === choice ? ' selected' : '') + '>' + html(item.name) + '</option>').join('');
    const modes = choice.refs.length > 1 ? '<div class="build-options" role="group" aria-label="此阵容的配装条件">' +
      choice.refs.map((key) => '<button type="button" data-play="' + key + '" aria-pressed="' + (key === ref) +
        '">' + html(gearFor(c,key).name) + '</button>').join('') + '</div>' : '';
    return '<div class="lineup-picker"><label for="lineup-choice">玩法与阵容<span>共 ' + choices.length +
      ' 套</span></label><div class="lineup-select">' + icon('users') + '<select id="lineup-choice">' + options +
      '</select>' + icon('chevron') + '</div>' +
      (modes || (!choice.build ? '<p class="active-gear">当前配装 · ' + html(gear.name) + '</p>' : '')) + '</div>';
  }
  function teamPanel(c, selected) {
    const grid = teamGrid(c, selected.members);
    if (selected.build) {
      const b = selected.build;
      return '<div class="play-intro"><strong>推荐玩法</strong><p>' + html(b.play.summary) + '</p></div>' +
        grid + '<div class="guide-note">' + icon('users') + '<div><strong>队伍配合</strong><p>' + html(b.teamNote) + '</p></div></div>' +
        (b.play.steps.length ? sectionTitle('操作顺序') + '<ol class="rotation">' + b.play.steps.map((step) =>
          '<li><span>' + html(step) + '</span></li>').join('') + '</ol>' : '') +
        guideReference('资料版本 ' + (c.guideVersion || atlas.meta.baseline), b.sources?.team || c.source, '查看配队参考资料');
    }
    if (!selected.actions) return grid + guideReference('来自角色攻略的四人示例', selected.source, '查看配队参考资料');
    const own = selected.members.indexOf(c.id);
    const others = selected.members.map((id, n) => n === own ? '' :
      '<div><dt>' + html(charactersById.get(id).name) + '</dt><dd>' + html(selected.actions[n]) + '</dd></div>').join('');
    return '<div class="play-intro"><strong>队伍打法</strong><p>' + html(selected.plan) + '</p></div>' +
      '<div class="lineup-role"><strong>' + html(c.name) + '怎么打</strong><p>' + html(selected.actions[own]) + '</p></div>' +
      grid + '<div class="guide-note">' + icon('info') + '<div><strong>配装与循环</strong><p>' + html(selected.tip) + '</p></div></div>' +
      sectionTitle('队友分工') + '<dl class="lineup-roles">' + others + '</dl>' +
      guideReference(selected.adapted ? '依据元素机制搭配 · 大世界示例' : '配队整理于 ' + atlas.meta.lineupUpdated,
        selected.source, selected.adapted ? '查看角色机制依据' : '查看配队参考资料');
  }
  function constellationPanel(c) {
    if (!c.cons.length) return sectionTitle('推荐命座') + '<p class="panel-intro">这份攻略尚未给出命座投入建议。</p>';
    const ordinals = ['零','一','二','三','四','五','六'];
    return sectionTitle('推荐命座') + '<ul class="constellations" style="' + theme(c.element) + '">' +
      c.cons.map((item) => {
        const rank = item.level === null ? '命座机制' : ordinals[item.level] + '命';
        const title = rank + (item.title ? ' · ' + item.title : '');
        const badge = item.icon ? '<img src="assets/cons/' + item.icon + '.webp" alt="">' : icon('compass');
        return '<li><div class="const-sigil">' + badge + '</div><div class="const-copy"><div class="const-top">' +
          '<strong>' + html(title) + '</strong><span>' + html(item.tag) + '</span></div><p>' + html(item.text) + '</p></div></li>';
      }).join('') + '</ul>';
  }
  function wishPeriods(c) {
    const periods = new Map();
    for (const banner of atlas.wishes.banners) {
      const pool = c.rarity === 5 ? banner.five : banner.four;
      if (!pool.includes(c.id)) continue;
      // Parallel character wishes share their featured four-stars for the whole period.
      const key = banner.kind === 'event' ? banner.start + '/' + banner.end : banner.page;
      const period = periods.get(key);
      if (period) period.five = [...new Set([...period.five, ...banner.five])];
      else periods.set(key, { ...banner });
    }
    return [...periods.values()];
  }
  function wishEntry(label, start, end, detail, source, style) {
    const dates = releaseTime(start) + (end ? ' <span>至</span> ' + releaseTime(end) : '');
    const linkLabel = end ? '祈愿公告' : '上线来源';
    return '<li class="wish-entry ' + style + '"><div class="wish-entry-head"><strong>' + html(label) +
      '</strong><div class="wish-dates">' + dates + '</div></div><div class="wish-entry-detail"><span>' + html(detail) +
      '</span><a href="' + html(source) + '" target="_blank" rel="noopener" aria-label="' + html(start + ' ' + label + ' · ' + linkLabel) +
      '">' + linkLabel + icon('link') + '</a></div></li>';
  }
  function rerunPanel(c) {
    const periods = wishPeriods(c);
    const events = periods.filter((p) => p.kind === 'event');
    const debutInWish = events[0]?.start === c.released;
    const counts = ['活动祈愿复刻 <b>' + Math.max(0, events.length - 1) + '</b> 次'];
    const specialTypes = { chronicled:'集录祈愿', lightrace:'溯光祈愿' };
    for (const [kind, title] of Object.entries(specialTypes)) {
      const count = periods.filter((p) => p.kind === kind).length;
      if (count) counts.push(title + ' <b>' + count + '</b> 期');
    }
    const rows = [];
    if (!debutInWish) {
      let acquisition = '角色首次可获取';
      if (c.id.startsWith('traveler-')) acquisition = '旅行者元素形态开放';
      if (c.id === 'aloy') acquisition = '联动角色，通过游戏内邮件发放';
      if (c.id === 'manekin') acquisition = '奇偶随「千星奇域」开放';
      rows.push(wishEntry('首次上线', c.released, '', c.version + ' 版本 · ' + acquisition,
        c.releaseSource || atlas.meta.releaseSource, 'wish-debut'));
    }
    let eventIndex = 0;
    for (const p of periods) {
      let label, detail, style;
      if (p.kind === 'event') {
        const debut = eventIndex === 0 && debutInWish;
        label = eventIndex ? '第 ' + eventIndex + ' 次复刻' : (debut ? '首次上线 · 首次 UP' : '首次活动祈愿 UP');
        style = debut ? 'wish-debut' : 'wish-event';
        const featured = p.five.map((id) => charactersById.get(id)?.name || id).join('、');
        detail = c.rarity === 4 ? '四星陪跑 · 同期五星 ' + featured : '五星角色活动祈愿';
        eventIndex += 1;
      } else {
        label = specialTypes[p.kind];
        style = 'wish-special';
        detail = '「' + p.name + '」 · ' + (c.rarity === 5 ? '五星可定轨' : '四星在池');
      }
      rows.push(wishEntry(label, p.start, p.end, p.version + ' 版本 · ' + detail, p.source, style));
    }
    return sectionTitle('复刻时间', '国服日期') + '<div class="wish-counts">' + counts.map((count) => '<span>' + count + '</span>').join('') +
      '</div><ol class="wish-timeline">' + rows.join('') + '</ol>';
  }
  function guideReference(note, url, label) {
    return '<div class="guide-source"><span>' + html(note) + '</span><a target="_blank" rel="noopener" href="' +
      html(url) + '">' + icon('link') + html(label) + '</a></div>';
  }
  function renderGuide(state) {
    const dialog = $('detail-dialog');
    if (!state) {
      if (dialog.open) {
        dialog.close();
        const origin = lastTrigger?.isConnected ? lastTrigger :
          $('cards').querySelector('[data-open="' + (lastTrigger?.dataset.open || '') + '"]') || $('catalog-heading');
        origin.focus({ preventScroll:true });
        lastTrigger = null;
      }
      $('detail-inner').replaceChildren();
      activeGuide = '';
      document.title = '角色养成图鉴 · 提瓦特档案馆';
      return;
    }
    const { c, b, choice, ref, tab } = state;
    const rebuild = activeGuide !== c.id;
    if (rebuild) {
      $('detail-inner').innerHTML = headerForGuide(c);
      activeGuide = c.id;
    }
    const controls = $('detail-selection');
    const selection = choice.id + '/' + ref;
    if (controls.dataset.selection !== selection) {
      controls.innerHTML = selectionForGuide(c,choice,ref,b);
      controls.dataset.selection = selection;
    }
    $('detail-inner').querySelectorAll('[data-tab]').forEach((button) => {
      const selected = button.dataset.tab === tab;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    const panel = $('guide-panel');
    const render = { build:() => buildPanel(b), panel:() => account.panel(c,b) || statsPanel(b), arms:() => weaponPanel(b), team:() => teamPanel(c,choice), cons:() => constellationPanel(c), reruns:() => rerunPanel(c) };
    const reference = tab === 'reruns'
      ? guideReference('祈愿记录更新于 ' + atlas.wishes.updated, atlas.wishes.source, '查看历期祈愿')
      : guideReference('资料版本 ' + (c.guideVersion || atlas.meta.baseline), b.sources?.[tab] || (tab === 'cons' ? c.constellationSource : c.source),
        tab === 'cons' ? '查看命座参考资料' : '查看角色参考资料');
    panel.innerHTML = guideProfile(c,b) + render[tab]() + (tab === 'team' ? '' : reference);
    panel.setAttribute('aria-labelledby','tab-' + tab);
    panel.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    if (rebuild) dialog.scrollTop = 0;
    document.title = c.name + ' · ' + choice.name + ' · 提瓦特档案馆';
  }
  function sync() {
    const params = route();
    if(params.has('restore')){
      const token=params.get('restore');
      history.replaceState({atlasSession:sessionId,depth:0},'',location.pathname+location.search+'#account');
      sync();
      account.restore(token);
      return;
    }
    const fields = ['account','f','q','e','r','w','p','s','own'];
    const filterKey = JSON.stringify(fields.map((key) => params.get(key)));
    if (filterKey !== lastFilterKey) {
      limit = pageSize;
      lastFilterKey = filterKey;
      drawCatalog(params);
    }
    renderGuide(guideState(params));
    if (params.has('account') && !$('detail-dialog').open) document.title='我的账号 · 提瓦特档案馆';
  }

  $('hero-version').textContent = atlas.meta.version;
  $('data-edition').textContent = '资料版本 ' + atlas.meta.version + ' · 更新于 ' + atlas.meta.updated.replaceAll('-', '.');
  const travelers = atlas.characters.filter((c) => c.id.startsWith('traveler-')).length;
  const total = atlas.characters.length;
  $('hero-count').textContent = total + ' 份角色档案';
  $('collection-scope').textContent = '已收录 ' + total + ' 份档案，含旅行者的 ' + travelers + ' 种元素形态。男女奇偶共用一份攻略。每次更新均核对新角色的实装时间、配装、毕业面板和阵容。';
  $('elements').innerHTML = ['', '火','水','风','雷','草','冰','岩'].map((el) =>
    '<button type="button" class="element-btn" data-element="' + el + '" aria-label="' + (el ? el + '元素' : '全部元素') + '"' +
    (el ? ' style="' + theme(el) + '"' : '') + '>' + (el ? elementImage(el) + el : '全部') + '</button>').join('');
  $('elements').addEventListener('click', (event) => {
    const button = event.target.closest('[data-element]');
    if (button) setParams({e:button.dataset.element});
  });
  $('search').addEventListener('input', (event) => { if (!event.isComposing) setParams({q:event.target.value}); });
  $('search').addEventListener('compositionend', () => setParams({q:$('search').value}));
  $('clear-query').addEventListener('click', () => { setParams({q:null}); $('search').focus(); });
  for (const [id, key] of [['rarity','r'],['weapon','w'],['role','p'],['sort','s']]) {
    $(id).addEventListener('change', () => {
      const value = $(id).value;
      setParams({[key]: id === 'sort' && value === defaultSort ? null : value});
    });
  }
  $('nav-account').addEventListener('click', () => {
    if (!route().has('account')) {
      history.pushState({atlasSession:sessionId,depth:0},'',location.pathname+location.search+'#account');
      sync();
    }
    window.scrollTo(0,0);
  });
  $('nav-all').addEventListener('click', () => navigate(false));
  $('nav-saved').addEventListener('click', () => navigate(true));
  $('brand-home').addEventListener('click', (event) => { event.preventDefault(); navigate(false); });
  document.querySelector('.skip-link').addEventListener('click', (event) => {
    event.preventDefault(); if (route().has('account')) { $('account-title').focus(); return; } $('catalog-heading').focus(); $('catalog-heading').scrollIntoView({block:'start'});
  });
  $('reset').addEventListener('click', resetFilters);
  $('empty').addEventListener('click', (event) => {
    const action = event.target.closest('[data-empty-action]')?.dataset.emptyAction;
    if (action === 'browse') navigate(false);
    if (action === 'reset') resetFilters();
  });
  $('load-more').addEventListener('click', (event) => {
    const firstNew = limit; limit += pageSize; drawCards();
    if (event.detail === 0) $('cards').querySelectorAll('.card-open')[firstNew]?.focus();
  });
  $('profile-filters').addEventListener('click',event=>{
    const control=event.target.closest('[data-own]');
    if(control)setParams({own:control.dataset.own});
  });
  $('cards').addEventListener('click', (event) => {
    const bookmark = event.target.closest('[data-save]');
    if (bookmark) { toggleSave(bookmark.dataset.save); return; }
    const button = event.target.closest('[data-open]');
    if (button) openGuide(button.dataset.open, button.dataset.build, button, button.dataset.lineup,
      button.querySelector('.card-profile:not(.absent)')?'panel':null);
  });
  $('featured-open').addEventListener('click', (event) => openGuide('venti',0,event.currentTarget));
  $('detail-dialog').addEventListener('click', (event) => {
    if (event.target.closest('[data-close]')) { closeGuide(); return; }
    const button = event.target.closest('button');
    if (!button) return;
    if(button.dataset.profile){
      const {c,choice,ref}=guideState(route());
      const view=button.dataset.profile;
      if(!account.focus(c,choice,ref,view))return;
      history.pushState({atlasSession:sessionId,depth:0},'',location.pathname+location.search+'#account');
      lastFilterKey=null;
      sync();
      if(view==='characters')$('account-list').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
      $(view==='advice'?'fit-panel':'account-detail').scrollIntoView({block:'start'});
      return;
    }
    if (button.dataset.play !== undefined) {
      setParams({ b:button.dataset.play === '0' ? null : button.dataset.play });
      $('detail-inner').querySelector('[data-play="' + button.dataset.play + '"]')?.focus({preventScroll:true});
    } else if (button.dataset.tab) setParams({ t:button.dataset.tab === 'build' ? null : button.dataset.tab });
    else if (button.dataset.save) toggleSave(button.dataset.save);
    else if (button.dataset.teammate) openGuide(button.dataset.teammate, Number(button.dataset.mateBuild), null, button.dataset.lineup);
  });
  $('detail-dialog').addEventListener('change', (event) => {
    if (event.target.id !== 'lineup-choice') return;
    const choice = event.target.value;
    if (choice.startsWith('build-')) setParams({ b:Number(choice.slice(6)) || null, l:null });
    else {
      const state = guideState(route());
      const next = choicesByCharacter.get(state.c.id).find((entry) => entry.id === choice);
      const base = typeof state.ref === 'number' ? state.ref : state.c.gearProfiles[state.ref].base;
      setParams({ l:choice, b:next.refs.length > 1 ? base || null : null });
    }
    $('lineup-choice')?.focus({ preventScroll:true });
  });
  $('detail-dialog').addEventListener('keydown', (event) => {
    if (event.target.getAttribute('role') !== 'tab') return;
    const i = tabs.findIndex(([id]) => id === event.target.dataset.tab);
    const index = { ArrowLeft:(i + tabs.length - 1) % tabs.length, ArrowRight:(i + 1) % tabs.length, Home:0, End:tabs.length-1 }[event.key];
    if (index === undefined) return;
    event.preventDefault(); const button = $('tab-' + tabs[index][0]); button.click(); button.focus();
  });
  $('detail-dialog').addEventListener('cancel', (event) => { event.preventDefault(); closeGuide(); });
  function showInfo() { $('info-dialog').showModal(); $('info-dialog').scrollTop = 0; }
  $('about-open').addEventListener('click',showInfo);
  $('footer-info').addEventListener('click',showInfo);
  $('about-close').addEventListener('click',() => $('info-dialog').close());
  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
        if (dialog.id === 'detail-dialog') closeGuide(); else dialog.close();
      }
    });
  });
  window.addEventListener('hashchange', sync);
  window.addEventListener('storage', (event) => {
    if (event.key === account.storageKey || event.key === null) { account.reload(); lastFilterKey=null;sync(); }
    if (event.key === bookmarkKey || event.key === null) {
      saved = readSaved(); drawCatalog(route()); activeGuide = ''; sync();
    }
  });
  sync();
})();
