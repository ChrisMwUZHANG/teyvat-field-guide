'use strict';
// The guide and account use the same snapshot and build choices. Device edits stay local.
window.createAccount = function({$, html:h, icon, normal, portrait, theme, relicImage, mainSets,
  guides, charactersById, index, open}) {
  const G=window.TeyvatGood, T=window.TEYVAT_STATS;
  const published=window.TEYVAT_PROFILE;
  const legacyKey='teyvat-field-guide:account:v1';
  const storageKey=published?'teyvat-field-guide:account:v2':legacyKey;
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
    state=snapshot; matched=new Map(); pair=null;shown=[];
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
    // The published snapshot is available even if browser storage is disabled.
    if(published){
      const snapshot=G.parse(published.data);
      assign({...snapshot,time:Date.parse(published.stamp),manual:{}});
    }
    try{
      const raw=JSON.parse(localStorage.getItem(storageKey) || 'null');
      if(raw && (!published || raw.stamp===published.stamp)){
        if(raw.data){
          const parsed=G.parse(raw.data);
          assign({...parsed,time:raw.time,manual:raw.manual||{},element:raw.element,local:true,
            warnings:Array.isArray(raw.warnings)?raw.warnings.filter(w=>!String(w).includes('装备记录不全')):parsed.warnings});
        }else if(state){
          assign({...state,manual:raw.manual||{},element:raw.element});
        }
      }else if(!raw && published){
        // Keep calibrations from the same pre-publication import, ignoring inventory locks.
        const old=JSON.parse(localStorage.getItem(legacyKey) || 'null');
        if(old?.data && (old.element||Object.keys(old.manual||{}).length)){
          const normalized=data=>JSON.stringify(data,(k,v)=>k==='lock'?undefined:v);
          if(normalized(old.data)===normalized(state.data))
            assign({...state,manual:old.manual||{},element:old.element});
        }
      }
    }catch{message(state?'已显示网站档案，无法读取本机调整。':'无法读取本地档案，可重新选择扫描文件。');}
    if(!$('account').hidden) show();
  }
  function persist(next){
    const {data,time,manual,element,warnings}=next;
    const stored={stamp:published?.stamp,manual,element};
    if(next.local||!published)Object.assign(stored,{data,time,warnings});
    try{
      localStorage.setItem(storageKey,JSON.stringify(stored));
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
      if(/partial/i.test(file.name)) next.warnings.unshift('这是部分导出。缺失角色会显示为未拥有，空的圣遗物部位会显示为未佩戴。');
      if(![...next.roster.values()].some(c=>c.spec)) throw Error('没有匹配到原神角色，请检查导出文件。');
      next.time=Date.now(); next.manual={}; next.local=true; pending=next; message();
      const note=published?'仅在这台设备上替换档案和校准值，不会更改网站或其他设备的档案。可随时恢复网站档案。':
        state?'将替换上次导入的全部记录和手动校准值。请先保留旧的 JSON 文件。':'数据仅保存在当前浏览器，请保留原文件以便换设备后恢复。';
      confirmAction('确认导入', '<p class="account-filename">'+h(file.name)+'</p><div class="account-counts">'+counts(next)+'</div>'+
        warnings(next.warnings,true)+'<p>'+note+'</p>',state?'替换并导入':'确认导入');
    }catch(e){
      if(ticket===request && revision===generation) message(e instanceof SyntaxError?'无法解析 JSON，请检查文件是否完整。':e.message);
    }
  }
  dialog.addEventListener('close',()=>{
    const next=pending;pending=null;
    $('import-preview').replaceChildren();
    if(dialog.returnValue!=='confirm'||!next) return;
    if(next==='delete'){
      try{
        if(published)localStorage.setItem(storageKey,JSON.stringify({stamp:published.stamp}));
        else localStorage.removeItem(storageKey);
      }catch{message('未能清除，请检查浏览器的存储权限。');return;}
      reload();return;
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
    const custom=state && (state.local || state.element || Object.keys(state.manual).length);
    $('account-meta').textContent=!state?'导入游戏数据，按玩法对比你的面板和图鉴目标。':
      published && !state.local?'网站档案 · '+published.stamp.slice(0,16).replace('T',' ')+'（北京时间）'+(custom?' · 含本机调整':''):
      '本机导入于 '+new Date(state.time).toLocaleString('zh-CN',{hour12:false})+' · 仅保存在此浏览器';
    $('account-actions').innerHTML=state?((custom?button('clear',published?'恢复网站档案':'清除数据'):'')+
      button('import',published?'本机导入':'重新导入','secondary-btn')):'';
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
        '<p class="account-privacy">选择的文件只在浏览器中解析，不会自动上传。清除网站数据也会删除本地存档。</p>';
      return;
    }
    body.innerHTML='<div class="account-switch">'+[['characters','我的角色'],['training','培养清单'],['teams','可组阵容'],['advice','提升建议'],['weapons','武器'],['artifacts','圣遗物']].map(([id,name])=>
      '<button data-view="'+id+'" aria-pressed="'+(id===mode)+'">'+name+(reviewModes.includes(id)?'':' <b>'+countOf(state,id)+'</b>')+'</button>').join('')+'</div>'+
      warnings(state.warnings)+'<div id="account-workspace"></div>';
    workspace();
  }
  function equipmentGroup(c){
    const guide=charactersById.get(c.id);
    if(!guide || c.conflict || c.duplicates.size)return 'incomplete';
    const gap=G.artifactGap(c);
    if(gap)return gap.kind;
    return G.estimate(c,guide).issues.length?'incomplete':'ready';
  }
  let shown=[],pair=null;
  const reviewModes=['training','teams','advice'];
  const imageFor=g=>'<img class="plan-avatar" style="'+theme(g.element)+'" alt="" src="'+portrait(g)+'" loading="lazy">';
  const titleOf=m=>h(m.g.name)+' <small>'+(m.c.conflict?'记录冲突':m.c.level+' 级 · '+m.c.constellation+' 命')+'</small>';
  let fitMode='set', borrow=true;
  function fitPanel(){
    const root=$('fit-panel');
    const people=guides.filter(g=>matched.has(g.id));
    if(!people.length){root.innerHTML='<p>请先导入图鉴中可识别的角色。</p>';return;}
    let g=people.find(g=>g.id===selected?.id)||people[0];
    let entry,run=0;
    root.innerHTML='<div class="fit-title"><h2>圣遗物整套搭配</h2><label><input type="checkbox" id="fit-borrow" '+(borrow?'checked':'')+'> 包含其他角色的装备</label></div>'+
      '<div class="fit-controls"><label>选择角色<select id="fit-person">'+people.map(x=>option(x.id,x.name,x===g)).join('')+'</select></label>'+
      '<label>玩法与阵容<select id="fit-play"></select></label>'+
      '<label>搭配偏好<select id="fit-mode">'+[['set','优先推荐套装和主词条'],['main','优先主词条 · 不限套装'],['free','只看面板 · 不限套装和主词条']].map(([k,v])=>option(k,v,fitMode===k)).join('')+'</select></label></div>'+
      '<div id="fit-info"></div><div id="fit-result" aria-live="polite"></div>';
    function select(){
      g=charactersById.get($('fit-person').value);
      const c=matched.get(g.id);
      $('fit-play').innerHTML=index.get(g.id).map(({choice,gear},i)=>option(i,choice.build?gear.name:choice.name+' · '+gear.name,(c.play||0)===i)).join('');
      update();
    }
    async function update(exhaustive=false){
      const serial=++run, cancelled=()=>!root.isConnected||serial!==run;
      const c=matched.get(g.id);
      entry=index.get(g.id)[Number($('fit-play').value)];
      const b=entry.gear;
      const items=window.TeyvatOptimizer.pool(state,c,borrow);
      const extra=items.filter(a=>a.location&&a.location!==c.key).length;
      $('fit-info').innerHTML='<div class="plan-person">'+imageFor(g)+'<div><strong>'+titleOf({g,c})+'</strong>'+
        '<small>'+h(c.weapon&&!c.duplicates.has('weapon')?weaponName(c.weapon)+' · '+c.weapon.level+' 级':'武器待核对')+'　'+h(b.set)+'</small></div>'+
        '<button type="button" class="account-link" id="fit-guide">看图鉴 ›</button></div>'+
        '<small>已强化 '+items.length+' 件可选，含他人装备 '+extra+' 件。排除 +0、未识别套装与归属冲突的圣遗物。</small>';
      $('fit-guide').onclick=e=>open({...entry,c:g},e.currentTarget);
      $('fit-result').innerHTML='<p class="account-caption">正在比较五个部位的组合…</p>';
      await new Promise(done=>setTimeout(done,20));
      if(cancelled())return;
      if(exhaustive){
        $('fit-result').innerHTML='<p class="account-caption">正在完整搜索，组合较多时可能耗时较长。<button class="account-link" id="fit-stop">停止并返回快速结果</button></p>';
        $('fit-stop').onclick=()=>update();
      }
      try{
        const result=await window.TeyvatOptimizer.solve({c,g,b,items,required:mainSets(b),mode:fitMode,cancelled,exhaustive});
        if(cancelled())return;
        $('fit-result').innerHTML=result.error?'<p class="account-alert">'+h(result.error)+'</p>':fitResult(c,g,b,result);
        if(result.truncated)$('fit-complete').onclick=()=>update(true);
      }catch(error){
        if(!cancelled())$('fit-result').innerHTML='<p class="account-alert">未能完成计算，请检查导入数据或切换玩法。</p>';
        console.error(error);
      }
    }
    $('fit-person').onchange=select;
    $('fit-play').onchange=()=>update();
    $('fit-mode').onchange=e=>{fitMode=e.target.value;update();};
    $('fit-borrow').onchange=e=>{borrow=e.target.checked;update();};
    select();
  }
  function fitResult(c,g,b,{after,stats,fixed,mainMode,truncated}){
    const old=G.estimate(c,g),manual=manualFor(c);
    const rows=b.stats.map(pair=>({now:G.compare(pair,old.stats,manual,c),next:G.compare(pair,stats,{},after)}));
    const gaps=rows.filter(x=>x.next.tone==='low');
    const pieces=Object.values(after.artifacts);
    const loans=pieces.filter(a=>a.location && a.location!==c.key);
    const keep=pieces.filter(a=>a.location===c.key).length;
    const counts=new Map();
    for(const a of pieces)counts.set(setName(a),(counts.get(setName(a))||0)+1);
    const sets=[...counts].filter(([,n])=>n>=2).map(([name,n])=>h(name)+' '+(n>=4?4:2)+'件').join(' + ');
    const notices=[];
    if(fitMode==='set'&&!fixed)notices.push('凑不齐推荐套装和主词条，已放宽套装限制。');
    if(fitMode!=='free'&&!mainMode)notices.push('推荐主词条不齐，已放宽主词条限制。');
    if(truncated)notices.push('组合较多，展示本次搜索找到的最佳方案，未遍历全部组合。');
    if(old.issues.length)notices.push(old.issues.join('，')+'。仅估算配装后面板。');
    if(Object.keys(manual).length)notices.push('* 当前为手动校准值，配装后按扫描数据重新估算。');
    const summary=gaps.length?'仍有 '+gaps.length+' 项低于下限':rows.some(x=>x.next.tone)?'可比较项均达到下限':'请结合玩法条件判断';
    return '<div class="fit-layout"><div><div class="fit-heading"><h3>毕业面板对比</h3><span class="'+(gaps.length?'low':'met')+'">'+summary+'</span></div>'+
      '<table class="compare"><thead><tr><th>属性</th><th>当前</th><th>配装后</th><th>图鉴目标</th></tr></thead><tbody>'+
      rows.map(({now,next})=>'<tr><th>'+h(next.label)+'</th><td>'+h(now.current)+(now.manual?' *':'')+'</td><td class="'+next.tone+'"><b>'+h(next.current)+'</b><small>'+h(next.status)+'</small></td><td>'+h(next.target)+'</td></tr>').join('')+
      '</tbody></table><p class="account-key">'+(sets||'散件 · 无两件套效果')+'</p>'+
      (notices.length?'<p class="account-alert">'+notices.join(' ')+(truncated?' <button class="account-link" id="fit-complete">完整搜索 ›</button>':'')+'</p>':'')+
      '<p class="account-caption">保留 '+keep+' 件 · 闲置 '+(5-keep-loans.length)+' 件 · 借用 '+loans.length+' 件</p>'+
      (loans.length?'<p class="fit-warning">会拆下 '+[...new Set(loans.map(a=>h(wearer(a).name)))].join('、')+' 的装备，可能影响原有套装。</p>':'')+
      '<details class="fit-about"><summary>如何比较面板</summary><p>按当前等级、武器和强化数值试算。将每项低于图鉴下限的差值除以下限，平方后相加，越小越好。高于区间不扣分。差距相同时，先少借用，再少换件。</p>'+
      '<p>只比较能确定条件的静态属性，百分比差值为百分点。未计入临时增益和四件套触发效果，实际伤害还取决于玩法。'+h(b.panelBasis||'')+'</p></details></div>'+
      '<div><div class="fit-heading"><h3>推荐五件</h3><span>当前佩戴者</span></div>'+
      pieces.map(a=>'<div class="fit-piece">'+artifactLine(a,true)+'<div class="fit-owner">'+(a.location?owner(a)+'<span>'+h(wearer(a).name)+'</span>':'<span>闲置</span>')+
        (a.location?'<small class="'+(a.location===c.key?'met':'low')+'">'+(a.location===c.key?'保留':'借用')+'</small>':'')+'</div></div>').join('')+
      '<small>仅模拟搭配，不会更改游戏或导入的装备记录。</small></div></div>';
  }
  function reviewView(){
    const review=window.TeyvatPlanner.plan({guides,index,matched,manualFor,mainSets,setName});
    const {rows,teams}=review;
    const idle=state.data.artifacts.filter(a=>!a.location&&a.level===20);
    const pool=mode==='teams'?teams:rows;
    const flags=mode==='training'?[
      ['','全部角色',()=>true],['invest','可培养',m=>m.actions.length],['art','圣遗物待调整',m=>m.checks.faults.length||m.checks.pending.length],
      ['low','面板有差距',m=>m.checks.low.length],['skills','天赋未满',m=>m.unmaxed.length],
      ['core','核心技能优先',m=>m.priority],['bare','未佩戴圣遗物',m=>G.artifactGap(m.c)?.kind==='bare'],
      ['partial','圣遗物未戴齐',m=>G.artifactGap(m.c)?.kind==='partial'],
      ['missing','资料待核对',m=>m.c.issues.length||m.missingSkills.length||(!m.complete&&!G.artifactGap(m.c))]
    ]:mode==='teams'?[
      ['','四人已齐',()=>true],['ready','基础齐备',t=>t.ready===4&&!t.requirements.length],
      ['one','还差一位练度',t=>t.ready===3&&!t.requirements.length],['condition','命座待确认',t=>t.requirements.length]
    ]:[
      ['','全部建议',m=>m.actions.length||m.swap||m.checks.low.length||m.checks.pending.length||m.checks.faults.length],
      ['unlock','练一人补齐队伍',m=>!m.trained&&m.near.length&&m.actions.length],
      ['swap','可试闲置装备',m=>m.swap],['skill','核心技能',m=>m.priority]
    ];
    if(mode==='advice'){
      for(const m of rows)m.swap=window.TeyvatPlanner.replacement(m,idle,setName,mainSets);
      const score=m=>m.swap?300+Math.min(m.swap.gain,1)*100:!m.trained&&m.near.length&&m.actions.length?200+Math.min(m.near.length,80):m.priority?150+m.near.length:m.trained?100+m.teams.length:m.teams.length;
      rows.sort((a,b)=>score(b)-score(a));
    }
    if(!flags.some(f=>f[0]===scope))scope='';
    const help={
      training:'按「我的角色」当前所选玩法检查，默认用首套。圣遗物核对首选套装、沙杯冠主词条和强化等级，备选套装也可能适用。天赋按基础 10 级核对。部分角色标出优先升到 6 或 9 级的技能，无需全点满。',
      teams:'只列出四名角色均已拥有的图鉴队伍，同四人合并。基础齐备指角色、武器均达到 80 级且装备可估算，不代表伤害达标。仍需核对队伍说明中的命座与机制。',
      advice:'先查符合推荐主词条的闲置 +20 圣遗物，再看培养一位角色能补齐哪些队。换件只比较当前玩法的面板下限，不拆已有两件或四件效果。各方案独立试算，可能推荐同一件，不代表实战伤害必然提高。'
    };
    const available=pair?pool.filter(t=>!t.members.some(m=>pair.members.some(other=>other.g.id===m.g.id))):pool;
    const options=flags.map(([k,title,fn])=>option(k,title+' · '+available.filter(fn).length,k===scope)).join('');
    $('account-workspace').innerHTML='<div class="plan-head"><p>'+help[mode]+'</p><div class="account-filter"><input id="plan-query" type="search" autocomplete="off" placeholder="'+(mode==='teams'?'搜索队员、阵容或反应':'搜索角色、玩法或属性')+'" aria-label="搜索培养建议或阵容" value="'+h(query)+'"><select id="plan-filter" aria-label="筛选">'+options+'</select></div></div><div id="plan-results"></div>';
    if(mode==='advice'){
      $('account-workspace').insertAdjacentHTML('afterbegin','<section id="fit-panel"></section><h2 class="fit-more">单件试换与培养建议</h2>');
      fitPanel();
    }
    const render=()=>{
      const filter=flags.find(f=>f[0]===scope)[2],term=normal(query);
      list=available.filter(filter).filter(x=>{
        if(mode==='teams')return normal([x.name,x.notes,x.tip,...x.members.map(m=>m.g.name+' '+m.g.alias)].join(' ')).includes(term);
        return normal([x.g.name,x.g.alias,x.b.name,x.b.set,x.b.key,...x.checks.low.map(r=>r.label),...x.actions].join(' ')).includes(term);
      });
      if(mode==='training')list.sort((a,b)=>Number(!!b.priority)-Number(!!a.priority)||b.near.length-a.near.length||b.c.level-a.c.level);
      shown=list.slice(0,limit);
      const rowsHtml=shown.map((m,i)=>mode==='teams'?teamCard(m,i):planCard(m,i)).join('');
      $('plan-results').innerHTML=(pair?'<div class="account-alert">已避开 '+h(pair.members.map(m=>m.g.name).join('、'))+' '+button('unpair','取消避开')+'</div>':'')+
        '<div class="plan-count" role="status">共 '+list.length+(mode==='teams'?' 支阵容':' 位角色')+'</div><div class="plan-grid">'+rowsHtml+'</div>'+
        (!list.length?'<p class="account-hint">没有符合条件的结果，试试其他筛选条件。</p>':'')+
        (limit<list.length?button('more','继续查看','secondary-btn'):'');
    };
    $('plan-filter').addEventListener('refresh',render);
    $('plan-filter').onchange=e=>{scope=e.target.value;limit=18;render();};
    $('plan-query').oninput=e=>{query=e.target.value;limit=18;render();};
    render();
  }
  function teamCard(t,i){
    const {choice}=t.entry;
    const mates=t.members.map(m=>'<div>'+imageFor(m.g)+'<b>'+h(m.g.name)+'</b><small class="'+(m.trained?'met':'low')+'">'+
      (m.c.conflict?'记录冲突':m.c.level+' 级 · '+m.c.constellation+' 命')+'</small></div>').join('');
    const begin=t.members.filter(m=>!m.trained).map(m=>m.g.name+' · '+(!m.complete?(G.artifactGap(m.c)?.label||'核对装备'):m.c.level<80?'提升角色等级':'提升武器等级'));
    return '<article class="plan-card"><div class="plan-title"><strong>'+h(t.name)+'</strong><small>'+t.ready+' / 4 齐备</small></div><div class="plan-mates">'+mates+'</div>'+
      (begin.length||t.requirements.length?'<p class="low">'+h([...t.requirements,...begin].join('，'))+'</p>':'')+
      '<p>'+h(t.notes)+'</p><details><summary>操作与配装</summary><p>'+h(t.tip)+'</p>'+
      t.members.map(m=>{
        const e=index.get(m.g.id).find(x=>x.choice.members.every(k=>choice.members.includes(k)));
        return '<p><b>'+h(m.g.name)+'</b>　'+(e?h(e.gear.name+' · '+e.gear.set):'查看角色常用配装')+'</p>';
      }).join('')+'</details><div class="plan-actions">'+'<button class="account-link" data-row="'+i+'" data-action="pair">找不重复的第二队</button>'+
      '<button class="account-link" data-team="'+i+'">查看阵容 ›</button></div></article>';
  }
  function planCard(m,i){
    const {c,g,b,checks,skills,swap}=m;
    const tags=skills.map(s=>'<span class="'+(s.value===10?'met':s.value==null?'':'low')+'">'+s.name+' '+(s.value??'—')+'</span>').join('');
    const deficits=checks.low.map(r=>r.label+r.status).join('、');
    const art=checks.unknown.length?checks.unknown.join('、'):[...checks.faults,...checks.pending].join('、') || '首选套装、主词条与强化等级相符';
    const need=m.near[0];
    const next=mode==='advice'&&swap?'<div class="swap-block"><b>试换闲置'+G.slots[swap.a.slotKey]+'</b>'+artifactLine(swap.a,true)+'<p>'+h(swap.changes.join('，'))+'</p></div>':'';
    return '<article class="plan-card"><div class="plan-person">'+imageFor(g)+'<div><strong>'+titleOf(m)+'</strong><small>'+h(b.name)+'</small></div>'+
      '<button class="account-link" data-inspect="'+i+'">看面板 ›</button></div>'+
      (tags?'<div class="plan-skills">'+tags+'</div>':'')+
      (m.actions.length?'<p class="plan-action">'+h(m.actions.join('　·　'))+'</p>':'')+
      next+'<p>'+(G.artifactGap(c)?h(art):'<b>圣遗物</b>　'+h(art))+'</p>'+
      (deficits?'<p class="low">面板　'+h(deficits)+'</p>':!m.complete?(G.artifactGap(c)?'<p>配齐装备后可比较毕业面板。</p>':'<p>请核对角色和武器记录。</p>'):'<p>可直接比较的属性没有低于下限，另看玩法条件。</p>')+
      (!m.trained&&need?'<p>其余三人基础齐备，可补 '+m.near.length+' 队。例　'+h(need.members.map(x=>x.g.name).join('、'))+'</p>':'')+
      '<div class="plan-actions"><button class="account-link" data-ownteams="'+i+'">可组 '+m.teams.length+' 队 ›</button>'+
      '<button class="account-link" data-fit="'+i+'">搭配五件 ›</button></div></article>';
  }
  function workspace(){
    if(reviewModes.includes(mode)){reviewView();return;}
    const people=mode==='characters';
    const groups=people?[...state.roster.values()].map(equipmentGroup):[];
    const filters=people?[['','已拥有'],['ready','可估算'],['bare','未佩戴圣遗物'],['partial','圣遗物未戴齐'],['incomplete','装备待核对'],['absent','未拥有']]
      .map(([key,label])=>[key,key&&key!=='absent'?label+' · '+groups.filter(x=>x===key).length:label])
      :[['','全部'],['worn','已装备'],['free','闲置']];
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
      if(scope && scope!=='absent') rows=rows.filter(c=>equipmentGroup(c)===scope);
      if(scope==='absent') rows=guides.filter(c=>!matched.has(c.id)).map(c=>({id:c.id,name:c.name}));
      list=rows.filter(c=>normal([c.name,c.key,c.id,charactersById.get(c.id)?.alias].join(' ')).includes(q));
      if(!list.includes(selected)) selected=list[0];
      $('account-list').innerHTML=list.map((c,i)=>{
        const guide=charactersById.get(c.id);
        return '<button data-person="'+i+'" aria-pressed="'+(selected===c)+'" style="'+theme(guide?.element)+'">'+
          (guide?'<img src="'+portrait(guide)+'" loading="lazy" alt="">':icon('users'))+'<span><strong>'+h(c.id==='manekin'?c.name:guide?.name||c.name)+'</strong><small>'+
          (c.conflict?'角色记录冲突':c.key?c.level+' 级 · '+c.constellation+' 命':'未拥有')+'</small></span>'+
          (c.key?'<small>'+(G.artifactGap(c)?.label||'5/5 件')+'</small>':'')+'</button>';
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
      '<span>'+(c.conflict?'角色记录冲突':c.level+' 级 · '+c.constellation+' 命')+'</span></div>'+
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
      (c.conflict?'重复记录 · 请核对游戏内数据':c.key?'天赋 · 普攻 '+(c.talent.auto??'—')+'　战技 '+(c.talent.skill??'—')+'　爆发 '+(c.talent.burst??'—'):'未拥有')+'</small></div>'+
      button('guide','查看图鉴 ›')+'</div>';
    choices=index.get(guide.id);
    if(!c.key){pane.innerHTML=heading+'<p class="account-hint">尚未拥有该角色，可查看图鉴中的推荐配装。</p>';return;}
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
      h(charactersById.get(id).name)+(matched.has(id)?'':' · 未拥有')+'</span>').join('');
    $('comparison').innerHTML='<div class="account-team">'+names+'</div>'+comparison(c,guide,b)+
      '<details id="calibrate"><summary>按游戏面板校准</summary><p class="account-caption">填写无队伍增益时的游戏数值。百分比直接填数字，例如 68.5。留空会恢复估算，校准值随角色保留到下次导入。</p>'+
      '<form id="calibration"><div class="cal-fields">'+G.editable.map((k,i)=>'<label>'+k+(G.percent.has(k)?' (%)':'')+
      '<input type="number" inputmode="decimal" step="0.1" min="0" max="'+(G.percent.has(k)?1000:999999)+'" name="stat'+i+'" value="'+(manual[k]??'')+'" placeholder="'+(stats[k]??'手动填写')+'"></label>').join('')+
      '</div><div class="account-controls">'+button('reset-stats','恢复估算')+'<button class="account-main">保存校准</button></div></form></details>'+
      '<div class="personal-heading"><h3>圣遗物</h3><span>'+Object.keys(c.artifacts).length+' / 5 件</span></div>'+
      '<p class="account-caption">推荐副词条　'+h(b.priority)+'</p>'+
      (G.artifactGap(c)?.kind==='bare'?'<p class="account-caption">未佩戴圣遗物</p>':Object.entries(G.slots).map(([k,name])=>{
        const item=c.artifacts[k];
        if(c.duplicates.has(k)) return '<div class="account-item">'+name+'归属冲突，见圣遗物列表</div>';
        return item?artifactLine(item,true):'<div class="account-item">'+icon('flower')+name+' · 未佩戴</div>';
      }).join(''));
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
      if(published)confirmAction('恢复网站档案','<p>将清除本机导入的档案和校准值，重新显示网站上发布的角色和装备。</p>','恢复网站档案');
      else confirmAction('清除本地档案','<p>将移除本浏览器里的账号数据和手动校准值。电脑里的原文件会保留。</p>','确定清除');
    }
    if(view && mode!==view){mode=view;query='';scope='';pair=null;limit=reviewModes.includes(view)?18:60;show();}
    if(btn.dataset.team!==undefined){
      const t=shown[Number(btn.dataset.team)];
      open({...t.entry,c:t.owner.g},btn,'team');return;
    }
    if(btn.dataset.fit!==undefined){
      selected=shown[Number(btn.dataset.fit)].c;
      if(mode!=='advice'){mode='advice';query='';scope='';limit=18;show();}
      else{$('fit-person').value=selected.id;$('fit-person').onchange();}
      $('fit-panel').scrollIntoView({block:'start'});return;
    }
    if(btn.dataset.inspect!==undefined){
      const m=shown[Number(btn.dataset.inspect)];
      selected=m.c;mode='characters';limit=state.roster.size;scope='';query='';pair=null;show();
      body.querySelector('[data-person][aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
      $('account-detail').scrollIntoView({block:'start'});return;
    }
    if(btn.dataset.ownteams!==undefined){
      mode='teams';scope='';pair=null;query=shown[Number(btn.dataset.ownteams)].g.name;limit=18;show();
      $('account-workspace').scrollIntoView({block:'start'});return;
    }
    if(action==='pair'||action==='unpair'){
      pair=action==='pair'?shown[Number(btn.dataset.row)]:null;
      query='';if(scope!=='ready')scope='';limit=18;reviewView();$('account-workspace').scrollIntoView({block:'start'});return;
    }
    if(action==='more'){if(reviewModes.includes(mode)){limit+=18;$('plan-filter').dispatchEvent(new Event('refresh'));}else{limit+=60;drawList();}}
    if(person!==undefined){
      selected=list[Number(person)];
      for(const item of body.querySelectorAll('[data-person]')) item.setAttribute('aria-pressed',String(item===btn));
      detail();
    }
    if(action==='reset-stats')saveManual({});
    if(action==='guide')open({...choices[selected.play||0],c:charactersById.get(selected.id)},btn);
  });
  function status(guide,b){
    if(!state)return null;
    const c=matched.get(guide.id);
    if(!c)return {kind:'absent',label:'未拥有'};
    const {stats,issues}=G.estimate(c,guide);
    const manual=manualFor(c);
    const rows=b.stats.map(pair=>G.compare(pair,stats,manual,c)).filter(r=>r.status!=='不适用');
    const info={owned:true,level:c.level,cons:c.conflict?'命座待核对':c.constellation+' 命',conflict:c.conflict};
    if(c.conflict||c.duplicates.size)return {...info,kind:'pending',label:'记录冲突'};
    const gap=G.artifactGap(c);
    if(gap)return {...info,...gap};
    if(issues.length||!rows.length)return {...info,kind:'pending',label:!c.weapon?'缺武器记录':'待核对'};
    if(rows.some(r=>r.tone==='low'))return {...info,kind:'low',label:'未毕业'};
    if(rows.some(r=>!r.tone))return {...info,kind:'pending',label:'需看实战条件'};
    return {...info,kind:'met',label:'面板毕业'};
  }
  function focus(guide,choice,ref,view){
    const c=matched.get(guide.id);
    if(!c)return false;
    selected=c;
    const i=index.get(c.id).findIndex(e=>e.choice.id===choice.id&&e.ref===ref);
    selected.play=Math.max(0,i);
    mode=view;query='';scope='';pair=null;limit=view==='characters'?state.roster.size:18;
    return true;
  }
  reload();
  return {show,reload,storageKey,status,focus,hasData:()=>!!state,play:id=>matched.get(id)?.play,panel(guide,b){
    const c=matched.get(guide.id);
    return c?comparison(selected?.id===guide.id && selected.key ? selected : c,guide,b,true):'';
  }};
};
