'use strict';
// A local-only view. The guide supplies the same gear choices as the character dialog.
window.createAccount = function({$, html:h, icon, normal, portrait, theme, relicImage, mainSets,
  guides, charactersById, index, open}) {
  const G=window.TeyvatGood, T=window.TEYVAT_STATS;
  const storageKey='teyvat-field-guide:account:v1';
  const body=$('account-body'), dialog=$('import-dialog');
  const weaponName=w=>G.lookup(T.weapons,w.key)?.name || w.key;
  const setName=a=>G.lookup(T.sets,a.setKey)?.name || a.setKey;
  const elements=['anemo','geo','electro','dendro','hydro','pyro','cryo'];
  const button=(action,label,cls='account-link')=>'<button type="button" class="'+cls+'" data-action="'+action+'">'+label+'</button>';
  const option=(key,label,active)=>'<option value="'+h(key)+'"'+(active?' selected':'')+'>'+h(label)+'</option>';
  let state=null, selected, mode, pending=null, limit, query, scope, generation=0;
  let matched=new Map(), list=[], choices=[], request=0;
  function message(text=''){
    $('account-message').textContent=text;
    $('account-message').hidden=!text;
  }
  function assign(snapshot) {
    state=snapshot; matched=new Map();
    for(const c of state?.roster.values() || []) {
      if(c.key==='Traveler' && elements.includes(state.element)) c.id='traveler-'+state.element;
      if(c.id) matched.set(c.id,c);
    }
    selected=guides.map(c=>matched.get(c.id)).find(Boolean) || state?.roster.values().next().value;
    mode='characters'; scope=''; query=''; limit=60;
  }
  function reload(){
    generation++; pending=null;
    if(dialog.open) dialog.close();
    message(); assign(null);
    try{
      const raw=JSON.parse(localStorage.getItem(storageKey) || 'null');
      if(raw) assign({...G.parse(raw.data),time:raw.time,manual:raw.manual||{},element:raw.element,
        warnings:Array.isArray(raw.warnings)?raw.warnings:[]});
    }catch{message('无法读取本地档案。可重新选择扫描文件，或检查浏览器的存储权限。');}
    if(!$('account').hidden) show();
  }
  function persist(next){
    const {data,time,manual,element,warnings}=next;
    try{
      localStorage.setItem(storageKey,JSON.stringify({data,time,manual,element,warnings}));
      return true;
    }catch{
      message('当前浏览器无法保存，原档案未被替换。请检查剩余空间和网站存储权限。');
      return false;
    }
  }
  const countOf=(snapshot,k)=>k==='characters'?snapshot.roster.size:snapshot.data[k].length;
  function counts(snapshot) {
    return [['characters','角色'],['weapons','武器'],['artifacts','圣遗物']].map(([k,n])=>
      '<span>'+n+' <b>'+countOf(snapshot,k)+'</b></span>').join('');
  }
  function warnings(rows,expanded=false){
    return rows.length?'<details class="account-warnings"'+(expanded?' open':'')+'><summary>扫描提示 · '+rows.length+' 项</summary><ul>'+
      rows.slice(0,20).map(x=>'<li>'+h(x)+'</li>').join('')+'</ul></details>':'';
  }
  function confirmAction(title,content,confirm){
    dialog.returnValue='';
    $('import-preview').innerHTML='<h2 id="import-title">'+title+'</h2>'+content+
      '<div class="account-controls"><button class="secondary-btn" value="cancel" autofocus>取消</button>'+
      '<button class="account-main" value="confirm">'+confirm+'</button></div>';
    dialog.showModal();
  }
  async function readFile(file){
    if(!file || dialog.open) return;
    const ticket=++request, revision=generation;
    message('正在本地读取…');
    try {
      if(file.size>20*1024*1024) throw Error('文件超过 20 MB，请选择单次扫描生成的 JSON。');
      const raw=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
      if(ticket!==request || revision!==generation || $('account').hidden || dialog.open) return;
      const next=G.parse(raw);
      if(/partial/i.test(file.name)) next.warnings.unshift('这是部分导出，未扫描到的角色和装备不能视为未拥有。');
      if(![...next.roster.values()].some(c=>c.spec)) throw Error('没有匹配到原神角色，请检查导出文件。');
      next.time=Date.now(); next.manual={}; pending=next; message();
      confirmAction('确认导入', '<p class="account-filename">'+h(file.name)+'</p><div class="account-counts">'+counts(next)+'</div>'+
        warnings(next.warnings,true)+'<p>'+(state?'将替换上次导入的全部记录和手动校准值。请先保留旧的 JSON 文件。':'数据仅保存在当前浏览器，请保留原文件以便换设备后恢复。')+'</p>',state?'替换并导入':'确认导入');
    }catch(e){
      if(ticket===request && revision===generation) message(e instanceof SyntaxError?'无法解析 JSON，请检查文件是否完整。':e.message);
    }
  }
  dialog.addEventListener('close',()=>{
    const next=pending;pending=null;
    $('import-preview').replaceChildren();
    if(dialog.returnValue!=='confirm'||!next) return;
    if(next==='delete'){
      try{localStorage.removeItem(storageKey);}catch{message('未能清除，请检查浏览器的存储权限。');return;}
      assign(null);
    }else{
      if(!persist(next))return;
      assign(next);
    }
    generation++; message(); show();
  });
  $('account-file').addEventListener('change',e=>{
    const file=e.target.files[0]; e.target.value=''; readFile(file);
  });
  for(const type of ['dragenter','dragover','dragleave','drop']) $('account').addEventListener(type,e=>{
    e.preventDefault();
    body.classList.toggle('dragging',type==='dragenter'||type==='dragover');
    if(type==='drop'){
      if(e.dataTransfer.files.length!==1) message('每次请选择一份扫描文件。');
      else readFile(e.dataTransfer.files[0]);
    }
  });
  function show(){
    $('account-meta').textContent=state?'上次导入于 '+new Date(state.time).toLocaleString('zh-CN',{hour12:false})+' · 仅保存在此浏览器':'导入游戏数据，按玩法对比你的面板和图鉴目标。';
    $('account-actions').innerHTML=state?button('clear','清除数据')+button('import','重新导入','secondary-btn'):'';
    if(!state){
      body.innerHTML='<div class="account-intro"><div class="account-drop">'+
        '<div class="drop-emblem">'+icon('compass')+'</div><h2>导入角色与装备</h2>'+
        '<p>把扫描生成的 GOOD 文件拖到这里，或从电脑中选择。</p>'+
        button('import','<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/></svg>选择 JSON 文件','account-main')+
        '<small>GOOD v3 · 支持 GGScanner OCR 导出</small></div></div>'+
        '<div class="account-steps">'+[
          ['users','在 Windows 上扫描','勾选角色、武器、圣遗物，等待扫描完成。命座会随角色一起导出。'],
          ['layer','把文件传到 Mac','选择 good_export_日期时间.json 或 GOODv3.json。建议保留完整文件，方便换设备后恢复。'],
          ['stats','按玩法查看差距','查看当前词条、推荐武器与毕业区间。缺少的数值可以按游戏面板补录。']
        ].map(([i,title,copy])=>'<div>'+icon(i)+'<div><h3>'+title+'</h3><p>'+copy+'</p></div></div>').join('')+'</div>'+
        '<p class="account-privacy">文件在浏览器内解析，不会上传到服务器或 GitHub。清除网站数据也会删除本地档案。</p>';
      return;
    }
    body.innerHTML='<div class="account-switch">'+[['characters','我的角色'],['weapons','武器'],['artifacts','圣遗物']].map(([id,name])=>
      '<button data-view="'+id+'" aria-pressed="'+(id===mode)+'">'+name+' <b>'+countOf(state,id)+'</b></button>').join('')+'</div>'+
      warnings(state.warnings)+'<div id="account-workspace"></div>';
    workspace();
  }
  function canEstimate(c){
    const guide=charactersById.get(c.id);
    return !!guide && !G.estimate(c,guide).issues.length;
  }
  function workspace(){
    const people=mode==='characters';
    const ready=people?[...state.roster.values()].filter(canEstimate).length:0;
    const filters=people?[['','已导入'],['ready','可估算 · '+ready],['incomplete','待核对 · '+(state.roster.size-ready)],['absent','未收录到账号']]:[['','全部'],['worn','已装备'],['free','闲置']];
    $('account-workspace').innerHTML='<div class="account-layout '+(people?'':'inventory')+'"><div class="account-browser">'+
      '<div class="account-filter"><input type="search" autocomplete="off" id="account-search" aria-label="搜索账号" placeholder="'+
      (people?'搜索角色或别名':'搜索装备、词条或角色')+'" value="'+h(query)+'"><select id="account-scope" aria-label="显示范围">'+filters.map(([k,v])=>option(k,v,k===scope)).join('')+
      '</select></div><div id="account-list"></div></div>'+(people?'<div id="account-detail"></div>':'')+'</div>';
    drawList(); if(people) detail();
  }
  function artifactLine(a,detail=false){
    const name=setName(a), key=a.mainStatKey, factor=key.endsWith('_')?100:1;
    const main=G.props[key][1].replace('%','')+' +'+Number((G.mainValue(a)*factor).toFixed(factor===1?0:1))+(factor===100?'%':'');
    const subs=a.substats.map(s=>G.props[s.key][1].replace('%','')+' +'+Number(s.value.toFixed(1))+(s.key.endsWith('_')?'%':'')).join(' · ');
    const picture=G.lookup(window.TEYVAT_ATLAS.sets,name)?relicImage(name,a.slotKey):icon('flower');
    return '<div class="account-item">'+picture+'<div><strong>'+h(name)+' · '+G.slots[a.slotKey]+'</strong> <small>'+a.rarity+'★ +'+a.level+'</small><div>'+main+'</div>'+
      (subs?'<small>'+subs+'</small>':'')+'</div>'+(detail?'':owner(a))+'</div>';
  }
  function wearer(item) {
    const person=state.roster.get(item.location);
    const spec=G.lookup(T.characters,item.location);
    const guide=charactersById.get(person?.id || spec?.guide);
    const name=guide?.id==='manekin'?spec.name:guide?.name || spec?.name || item.location;
    return {person,guide,name};
  }
  function owner(item) {
    if(!item.location) return '<span class="item-owner owner-free">闲置</span>';
    const {person,guide,name}=wearer(item);
    const uncertain=!guide || person?.duplicates.has(item.slotKey || 'weapon');
    const label=h(name+(uncertain?' · 待核对':''));
    return '<button type="button" class="item-owner owner-portrait" style="'+theme(guide?.element)+
      '" aria-label="装备者：'+label+'" data-wearer="'+label+'">'+
      (guide?'<img src="'+portrait(guide)+'" alt="" loading="lazy">':icon('users'))+
      (uncertain?'<span aria-hidden="true">?</span>':'')+'</button>';
  }
  function weaponLine(w){
    const name=weaponName(w), item=G.lookup(window.TEYVAT_ATLAS.weapons,name);
    return '<div class="account-item">'+(item?'<img alt="" src="assets/weapons/'+item.key+'.'+(item.ext||'webp')+'">':icon('sword'))+
      '<div><strong>'+h(name)+'</strong><div>'+(G.lookup(T.weapons,w.key)?.rarity||'?')+'★ · '+w.level+' 级 · 精炼 '+w.refinement+'</div></div>'+owner(w)+'</div>';
  }
  function drawList(){
    const q=normal(query);
    if(mode==='characters'){
      let rows=guides.filter(c=>matched.has(c.id)).map(c=>matched.get(c.id));
      rows.push(...[...state.roster.values()].filter(c=>!rows.includes(c)));
      if(scope==='incomplete'||scope==='ready') rows=rows.filter(c=>canEstimate(c)===(scope==='ready'));
      if(scope==='absent') rows=guides.filter(c=>!matched.has(c.id) && !(c.id.startsWith('traveler-')&&state.roster.has('Traveler'))).map(c=>({id:c.id,name:c.name}));
      list=rows.filter(c=>normal([c.name,c.key,c.id,charactersById.get(c.id)?.alias].join(' ')).includes(q));
      if(!list.includes(selected)) selected=list[0];
      $('account-list').innerHTML=list.map((c,i)=>{
        const guide=charactersById.get(c.id);
        return '<button data-person="'+i+'" aria-pressed="'+(selected===c)+'" style="'+theme(guide?.element)+'">'+
          (guide?'<img src="'+portrait(guide)+'" loading="lazy" alt="">':icon('users'))+'<span><strong>'+h(c.id==='manekin'?c.name:guide?.name||c.name)+'</strong><small>'+
          (c.conflict?'角色记录待核对':c.key?c.level+' 级 · '+c.constellation+' 命':'未导入')+'</small></span>'+
          (c.key?'<small>'+Object.keys(c.artifacts).length+'/5 件</small>':'')+'</button>';
      }).join('') || '<p class="account-hint">没有符合条件的角色</p>';
    }else{
      list=state.data[mode].filter(x=>{
        if(scope==='free'&&x.location || scope==='worn'&&!x.location) return false;
        const terms=mode==='weapons'?weaponName(x):[setName(x),G.slots[x.slotKey],G.props[x.mainStatKey][1],...x.substats.map(s=>G.props[s.key][1])].join(' ');
        const {name,guide}=wearer(x);
        return normal([terms,name,guide?.alias,x.location].join(' ')).includes(q);
      });
      $('account-list').innerHTML='<div class="item-grid">'+list.slice(0,limit).map(x=>mode==='weapons'?weaponLine(x):artifactLine(x)).join('')+
        '</div><div class="account-hint">显示 '+Math.min(limit,list.length)+' / '+list.length+' 件 '+(limit<list.length?button('more','查看更多'):'')+'</div>';
    }
  }
  function manualFor(c){
    const values=G.lookup(state.manual,c.key);
    return Object.fromEntries(G.editable.filter(k=>Number.isFinite(values?.[k])).map(k=>[k,values[k]]));
  }
  function comparison(c,guide,b,compact=false){
    const {stats,issues}=G.estimate(c,guide);
    const manual=manualFor(c);
    const rows=b.stats.map(s=>G.compare(s,stats,manual,c));
    const equipment=Object.values(c.artifacts);
    const w=c.weapon && !c.duplicates.has('weapon') && weaponName(c.weapon);
    const matches=w && [...b.weapon5,...b.weapon4].includes(w);
    const setSummary=mainSets(b).map(s=>{
      const n=equipment.filter(a=>!c.duplicates.has(a.slotKey) && setName(a)===s.name).length;
      return h(s.name)+' '+n+'/'+s.pieces+' 件';
    }).join(' + ');
    return '<div class="personal-panel"><div class="personal-heading"><h3>毕业面板对比</h3>'+
      '<span>'+(c.conflict?'角色记录待核对':c.level+' 级 · '+c.constellation+' 命')+'</span></div>'+
      (c.conflict?'<p class="account-alert">扫描记录　'+c.records.slice(0,6).map(row=>row.level+' 级 · '+row.constellation+' 命').join(' ／ ')+'</p>':'')+
      '<p class="account-key">'+icon('gem')+' '+h(b.key)+'</p>'+
      (issues.length?'<p class="account-alert">'+h(issues.join('，'))+'。暂停估算，可在「我的账号」校准面板。</p>':'')+
      '<table class="compare"><thead><tr><th>属性</th><th>我的面板</th><th>图鉴目标</th><th>对比</th></tr></thead><tbody>'+
      rows.map(r=>'<tr><th>'+h(r.label)+'</th><td>'+h(r.current)+(r.manual?' *':'')+'</td><td>'+h(r.target)+'</td><td class="'+r.tone+'">'+r.status+'</td></tr>').join('')+
      '</tbody></table><p class="account-caption">'+(Object.keys(manual).length?'* 为手动校准值。':'')+
      '按区间下限对比，百分比差值为百分点。「看条件」需结合队伍或武器判断。</p>'+
      '<div class="personal-notes"><strong>适用条件</strong> '+h(b.panelBasis||'图鉴默认按角色和武器 90 级、无临时增益参考。')+' '+h(b.note)+'</div>'+
      '<div class="personal-loadout"><div><strong>武器</strong> '+(w?h(w)+' · '+c.weapon.level+' 级 · 精 '+c.weapon.refinement+' <span class="'+(matches?'met':'')+'">'+(matches?'推荐武器':'其他武器')+'</span>':c.duplicates.has('weapon')?'归属冲突，见武器列表':'未读到')+
      '<br><small>推荐 '+h([...b.weapon5,...b.weapon4].join('、'))+'</small></div>'+
      '<div><strong>套装</strong> '+setSummary+'<br><small>推荐 '+h([b.sands,b.goblet,b.circlet].join(' · '))+'</small></div></div>'+
      '<p class="account-caption">当前值为静态估算，含等级突破、武器基础与副属性、已识别常驻加成、圣遗物及两件套效果。未完整计入被动、命座、四件套及战斗增益。'+(compact?'在「我的账号」中可校准。':'')+'</p></div>';
  }
  function picker(c){
    if(c.key!=='Traveler') return '';
    return '<label>旅行者元素<select id="traveler-element">'+option('','选择元素',!c.id)+elements.map(e=>option(e,charactersById.get('traveler-'+e).element,c.id==='traveler-'+e)).join('')+'</select></label>';
  }
  function detail(){
    const pane=$('account-detail'), c=selected;
    if(!c){pane.innerHTML='<p class="account-hint">尝试切换筛选条件或搜索其他角色。</p>';return;}
    const guide=charactersById.get(c.id);
    if(!guide) {
      pane.innerHTML='<div class="profile-body"><h2>'+h(c.name)+'</h2><p>暂未匹配到对应的图鉴资料。</p>'+picker(c)+'</div>';return;
    }
    const heading='<div class="profile-head" style="'+theme(guide.element)+'"><img alt="" src="'+portrait(guide)+'"><div><h2>'+h(c.id==='manekin'?c.name:guide.name)+'</h2><small>'+
      (c.conflict?'重复记录 · 请核对游戏内数据':c.key?'天赋 · 普攻 '+(c.talent.auto??'—')+'　战技 '+(c.talent.skill??'—')+'　爆发 '+(c.talent.burst??'—'):'本次扫描中没有该角色')+'</small></div>'+
      button('guide','查看图鉴 ›')+'</div>';
    choices=index.get(guide.id);
    if(!c.key){pane.innerHTML=heading+'<p class="account-hint">可能未拥有、未扫描或未识别，无法比较当前面板。</p>';return;}
    pane.innerHTML=heading+'<div class="profile-body">'+picker(c)+'<label class="play-label">玩法与阵容<select id="account-play">'+
      choices.map(({choice,gear},i)=>option(i,choice.build?gear.name:choice.name+' · '+gear.name,c.play===i)).join('')+
      '</select></label><div id="comparison"></div></div>';
    updateBuild();
  }
  function updateBuild(){
    const c=selected, guide=charactersById.get(c.id);
    const {gear:b,choice}=choices[c.play||0];
    const manual=manualFor(c);
    const {stats}=G.estimate(c,guide);
    const names=choice.members.map(id=>'<span class="'+(matched.has(id)?'':'team-missing')+'">'+
      h(charactersById.get(id).name)+(matched.has(id)?'':' · 未导入')+'</span>').join('');
    $('comparison').innerHTML='<div class="account-team">'+names+'</div>'+comparison(c,guide,b)+
      '<details id="calibrate"><summary>按游戏面板校准</summary><p class="account-caption">填写无队伍增益时的游戏数值。百分比直接填数字，例如 68.5。留空会恢复估算，校准值随角色保留到下次导入。</p>'+
      '<form id="calibration"><div class="cal-fields">'+G.editable.map((k,i)=>'<label>'+k+(G.percent.has(k)?' (%)':'')+
      '<input type="number" inputmode="decimal" step="0.1" min="0" max="'+(G.percent.has(k)?1000:999999)+'" name="stat'+i+'" value="'+(manual[k]??'')+'" placeholder="'+(stats[k]??'未读取')+'"></label>').join('')+
      '</div><div class="account-controls">'+button('reset-stats','恢复估算')+'<button class="account-main">保存校准</button></div></form></details>'+
      '<div class="personal-heading"><h3>已装备圣遗物</h3><span>'+Object.keys(c.artifacts).length+' / 5 件</span></div>'+
      '<p class="account-caption">推荐副词条　'+h(b.priority)+'</p>'+
      Object.entries(G.slots).map(([k,name])=>{
        const item=c.artifacts[k];
        if(c.duplicates.has(k)) return '<div class="account-item">'+name+'归属冲突，见圣遗物列表</div>';
        return item?artifactLine(item,true):'<div class="account-item">'+icon('flower')+name+' · 未读取</div>';
      }).join('');
  }
  function saveManual(manual){
    const next={...state,manual:{...state.manual,[selected.key]:manual}};
    if(persist(next)){state=next;message();updateBuild();}
  }
  body.addEventListener('submit',event=>{
    event.preventDefault();
    const fields=new FormData(event.target);
    const manual={};
    G.editable.forEach((key,i)=>{
      const value=fields.get('stat'+i);
      if(value)manual[key]=Number(value);
    });
    saveManual(manual);
  });
  body.addEventListener('input',e=>{
    if(e.target.id==='account-search'){
      query=e.target.value;limit=60;drawList();
      if(mode==='characters') detail();
    }
  });
  body.addEventListener('change',e=>{
    const field=e.target;
    if(field.id==='account-scope'){
      scope=field.value;limit=60;drawList();
      if(mode==='characters') detail();
    }
    if(field.id==='account-play'){selected.play=Number(field.value);updateBuild();}
    if(field.id==='traveler-element' && elements.includes(field.value)){
      const next={...state,element:field.value};
      if(persist(next)){
        matched.delete(selected.id);state=next;
        selected.id='traveler-'+state.element;selected.play=0;matched.set(selected.id,selected);
        drawList();detail();
      }
    }
  });
  $('account').addEventListener('click',e=>{
    const btn=e.target.closest('button');
    if(!btn)return;
    if(btn.hasAttribute('data-wearer')){
      btn.focus({preventScroll:true});
      return;
    }
    const {action,view,person}=btn.dataset;
    if(action==='import') $('account-file').click();
    if(action==='clear'){
      pending='delete';
      confirmAction('清除本地档案','<p>将移除本浏览器里的账号数据和手动校准值。收藏和电脑里的原文件会保留。</p>','确定清除');
    }
    if(view && mode!==view){mode=view;query='';scope='';limit=60;show();}
    if(action==='more'){limit+=60;drawList();}
    if(person!==undefined){
      selected=list[Number(person)];
      for(const item of body.querySelectorAll('[data-person]')) item.setAttribute('aria-pressed',String(item===btn));
      detail();
    }
    if(action==='reset-stats')saveManual({});
    if(action==='guide')open({...choices[selected.play||0],c:charactersById.get(selected.id)},btn);
  });
  reload();
  return {show,reload,storageKey,panel(guide,b){
    const c=matched.get(guide.id);
    return c?comparison(selected?.id===guide.id && selected.key ? selected : c,guide,b,true):'';
  }};
};
