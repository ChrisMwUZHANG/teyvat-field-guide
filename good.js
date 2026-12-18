// GGScanner GOOD v3 uses percentages in points. Enka's curves use fractions.
window.TeyvatGood = (() => {
  'use strict';
  const tables = window.TEYVAT_STATS;
  const slots = { flower:'生之花', plume:'死之羽', sands:'时之沙', goblet:'空之杯', circlet:'理之冠' };
  const props = {
    hp:[2,'生命值'], hp_:[3,'生命值%'], atk:[5,'攻击力'], atk_:[6,'攻击力%'], def:[8,'防御力'], def_:[9,'防御力%'],
    critRate_:[20,'暴击率'], critDMG_:[22,'暴击伤害'], enerRech_:[23,'元素充能效率'], heal_:[26,'治疗加成'],
    eleMas:[28,'元素精通'], physical_dmg_:[30,'物理伤害加成'], pyro_dmg_:[40,'火元素伤害加成'],
    electro_dmg_:[41,'雷元素伤害加成'], hydro_dmg_:[42,'水元素伤害加成'], dendro_dmg_:[43,'草元素伤害加成'],
    anemo_dmg_:[44,'风元素伤害加成'], geo_dmg_:[45,'岩元素伤害加成'], cryo_dmg_:[46,'冰元素伤害加成']
  };
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  const lookup = (o,k) => own(o,k) ? o[k] : null;
  const norm = k => k.toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]/g,'');
  function mappings(rows) {
    const map=new Map(Object.entries(rows).flatMap(([k,r])=>[r.name,r.guide].filter(Boolean).map(a=>[norm(a),k])));
    // Two mannequin variants share one atlas guide. The scanner key wins over aliases.
    for(const k of Object.keys(rows)) map.set(norm(k),k);
    return map;
  }
  const charMap = mappings(tables.characters), weaponMap = mappings(tables.weapons), setMap = mappings(tables.sets);
  const elements = ['anemo','geo','electro','dendro','hydro','pyro','cryo'];
  const elemental = x => elements.find((e,i)=>[e,'风岩雷草水火冰'[i]].includes(x.toLowerCase()));
  const charKey = k => charMap.get(norm(k)) || (/^traveler(anemo|geo|electro|dendro|hydro|pyro|cryo)$/i.test(k) ? 'Traveler' : k);
  const isInt = (n,min,max) => Number.isInteger(n) && n>=min && n<=max;
  const text = x => typeof x==='string' && x.trim().length>0 && x.length<=100;
  const obj = x => x && typeof x==='object' && !Array.isArray(x);
  const mainValue = a => tables.levels[a.rarity]?.[a.level+1]?.[props[a.mainStatKey]?.[0]];
  function parse(raw) {
    if(!obj(raw) || raw.format!=='GOOD' || ![1,2,3].includes(raw.version))
      throw Error('文件格式不符。请选择扫描导出的 GOOD 文件，不要选择工具 data 文件夹里的配置。');
    if(!Array.isArray(raw.characters) || !raw.characters.length)
      throw Error('没有角色记录。请勾选「角色、武器、圣遗物」后一起扫描。');
    const warnings = new Set(), roster = new Map(), data = {format:'GOOD', version:raw.version};
    for(const field of ['characters','weapons','artifacts']){
      const rows = raw[field] ?? [];
      if(!Array.isArray(rows) || rows.length>10000) throw Error('列表格式或数量异常，请重新导出。');
      data[field]=[];
    }
    for(const [i,c] of raw.characters.entries()){
      if(!obj(c)||!text(c.key)||!isInt(c.level,1,100)||!isInt(c.constellation,0,6)||!isInt(c.ascension,0,6))
        throw Error('第 '+(i+1)+' 位角色缺少有效的名称、等级、命座或突破数据。请检查扫描结果。');
      const key=charKey(c.key), spec=lookup(tables.characters,key);
      const element=elemental(text(c.element)?c.element:c.key.replace(/^Traveler/i,'')) || '';
      const talent=Object.fromEntries(['auto','skill','burst'].map(k=>[k,isInt(c.talent?.[k],0,20)?c.talent[k]:null]));
      const row={key,level:c.level,ascension:c.ascension,constellation:c.constellation,talent,element};
      data.characters.push(row);
      const previous=roster.get(key);
      if(previous){
        // Keep every scan in the saved export. Conflicting rows share one unresolved entry.
        previous.records.push(row);
        warnings.add(previous.name+' 有重复角色记录，按一个角色计数。');
        if(!previous.conflict && JSON.stringify(previous.records[0])!==JSON.stringify(row)){
          previous.conflict=true;
          previous.issues.push('角色记录不一致');
          warnings.add(previous.name+' 的等级、命座、元素或天赋不一致，已暂停自动估算。');
        }
        continue;
      }
      const id=key==='Traveler' ? 'traveler-'+element : spec?.guide;
      if(!spec || !id) warnings.add('未匹配角色 '+c.key);
      if(key==='Traveler' && !element) warnings.add('旅行者没有元素记录，请手动选择形态');
      roster.set(key,{...row,records:[row],duplicates:new Set(),id,name:spec?.name || key, spec, weapon:null,artifacts:{},issues:[]});
    }
    function attach(item,slot) {
      if(!item.location) return;
      const person=roster.get(item.location);
      if(!person) {warnings.add('装备归属未匹配到角色 '+item.location);return;}
      if(slot==='weapon' ? person.weapon : person.artifacts[slot]){
        if(!person.duplicates.has(slot)){
          const label=slot==='weapon'?'武器':slots[slot];
          person.duplicates.add(slot);
          person.issues.push(label+'归属冲突');
          warnings.add(person.name+'有多件'+label+'记录，已保留全部装备，未自动选用。');
        }
      } else if(slot==='weapon') person.weapon=item;
      else person.artifacts[slot]=item;
    }
    const locationOf = x => text(x.location)?charKey(x.location):'';
    for(const [i,w] of (raw.weapons || []).entries()){
      if(!obj(w)||!text(w.key)||!isInt(w.level,1,90)||!isInt(w.ascension,0,6)||!isInt(w.refinement,1,5)){
        warnings.add('已跳过第 '+(i+1)+' 件无效武器'); continue;
      }
      const key=weaponMap.get(norm(w.key)) || w.key;
      if(!own(tables.weapons,key)) warnings.add('未识别武器 '+key);
      const item={key,level:w.level,ascension:w.ascension,refinement:w.refinement,location:locationOf(w),lock:!!w.lock};
      data.weapons.push(item);attach(item,'weapon');
    }
    for(const [i,a] of (raw.artifacts || []).entries()){
      if(!obj(a)||!text(a.setKey)||!text(a.slotKey)||!text(a.mainStatKey)||!own(slots,a.slotKey)||!own(props,a.mainStatKey)||!isInt(a.rarity,1,5)||
        !isInt(a.level,0,a.rarity*4)||mainValue(a)==null||!Array.isArray(a.substats)||a.substats.length>4||
        a.substats.some(s=>!obj(s)||typeof s.key!=='string'||(!own(props,s.key) && !(s.key===''&&s.value===0))||!Number.isFinite(s.value)||s.value<0||s.value>5000)){
        warnings.add('已跳过第 '+(i+1)+' 件无效圣遗物'); continue;
      }
      const setKey=setMap.get(norm(a.setKey)) || a.setKey;
      if(!own(tables.sets,setKey)) warnings.add('未识别套装 '+setKey);
      const item={setKey,slotKey:a.slotKey,level:a.level,rarity:a.rarity,mainStatKey:a.mainStatKey,
        substats:a.substats.filter(s=>s.key).map(({key,value})=>({key,value})),location:locationOf(a),lock:!!a.lock};
      data.artifacts.push(item);attach(item,a.slotKey);
    }
    if(!data.weapons.length || !data.artifacts.length) warnings.add('武器或圣遗物数据为空，部分面板需要手动填写');
    for(const c of roster.values()){
      if(!c.weapon)warnings.add(c.name+' 缺少武器记录');
    }
    return {data,roster,warnings:[...warnings]};
  }
  const percent = new Set(['暴击率','暴击伤害','元素充能效率','治疗加成','物理伤害加成']);
  const editable = ['生命值','攻击力','防御力','元素精通',...percent,'基础攻击力'];
  function artifactGap(c){
    const missing=Object.keys(slots).filter(slot=>!c.artifacts[slot]);
    if(!missing.length)return null;
    const n=Object.keys(slots).length-missing.length;
    if(!n)return {kind:'bare',label:'未佩戴圣遗物',detail:'未佩戴圣遗物'};
    const label='圣遗物 '+n+'/5 件';
    return {kind:'partial',label,detail:label+'，缺'+missing.map(s=>slots[s]).join('、')};
  }
  function estimate(c,guide) {
    const w=c.weapon, weapon=w && lookup(tables.weapons,w.key), issues=[...c.issues];
    if(!c.spec) issues.push('未识别角色');
    if(!weapon || weapon.type!==guide.weapon) issues.push(!w?'未读取到武器':'武器未识别或类型不符');
    const artifacts=Object.values(c.artifacts);
    const gap=artifactGap(c);
    if(gap)issues.push(gap.detail);
    if(artifacts.some(a=>!own(tables.sets,a.setKey))) issues.push('套装未识别');
    const stats=c.conflict ? {} : {'角色等级':c.level,'护盾所需命座':c.constellation};
    if(issues.length) return {stats,issues};
    const p=baseProps(c);
    const pieces=new Map();
    for(const a of artifacts){
      const n=(pieces.get(a.setKey)||0)+1;
      pieces.set(a.setKey,n);
      if(n===2) addProps(p,tables.sets[a.setKey].bonus);
      addProps(p,artifactProps(a));
    }
    return {stats:panel(c,p,stats),issues};
  }
  function addProps(p,block){
    for(const [k,v] of Object.entries(block||{})) p[k]=(p[k]||0)+v;
  }
  function artifactProps(a){
    const p={[props[a.mainStatKey][0]]:mainValue(a)};
    for(const sub of a.substats){
      const k=props[sub.key][0];
      p[k]=(p[k]||0)+sub.value/(sub.key.endsWith('_')?100:1);
    }
    return p;
  }
  function baseProps(c){
    const w=c.weapon,weapon=tables.weapons[w.key];
    const p={23:1};
    const add=block=>addProps(p,block);
    function grow(spec,lv) {
      for(const [key,v] of Object.entries(spec.base))
        add({[key]:v*(tables.curves[spec.growth[key]]?.[lv-1]??1)});
    }
    grow(c.spec,c.level); add(c.spec.asc[c.ascension]);
    grow(weapon,w.level); add({4:weapon.asc[w.ascension]}); add(weapon.refine[w.refinement-1]);
    return p;
  }
  function panel(c,p,stats={}){
    const w=c.weapon;
    const total=k=>p[k]*(1+(p[k+2]||0))+(p[k+1]||0);
    const hp=total(1), r=w.refinement-1;
    let atk=total(4);
    if(w.key==='EngulfingLightning') atk+=p[4]*Math.min(.8+.1*r,(p[23]-1)*(.28+.07*r));
    if(w.key==='StaffOfHoma') atk+=hp*(.008+.002*r);
    if(w.key==='PrimordialJadeCutter') atk+=hp*(.012+.003*r);
    const pct=k=>Math.round((p[k]||0)*1000)/10;
    Object.assign(stats,{'生命值':Math.round(hp),'攻击力':Math.round(atk),'基础攻击力':Math.round(p[4]),
      '防御力':Math.round(total(7)),'暴击率':pct(20),'暴击伤害':pct(22),'元素充能效率':pct(23),
      '元素精通':Math.round(p[28]||0),'治疗加成':pct(26),'物理伤害加成':pct(30)});
    return stats;
  }
  // Only resolve conditions we can infer from the equipped item or constellation.
  function conditionFor(label,c) {
    if(!c || c.conflict || c.duplicates?.size) return null;
    const w=c.weapon && lookup(tables.weapons,c.weapon.key);
    const cons=c.constellation;
    const condition=label.match(/（(.+)）/)?.[1] || (label==='西风暴击率'?'西风':'');
    switch(condition){
      case '零至一命':return cons<2;
      case '二命起':return cons>=2;
      case '零至三命':return cons<4;
      case '四命起':return cons>=4;
      case '治疗冠':return c.artifacts.circlet ? c.artifacts.circlet.mainStatKey==='heal_' : null;
    }
    if(!w) return null;
    switch(condition){
      case '西风':return w.name.startsWith('西风');
      case '西风大剑':case '西风长枪':return w.name===condition;
      case '精通武器':return 28 in w.base;
      case '充能武器':return 23 in w.base;
      case '精五金珀':return w.name==='试作金珀' && c.weapon.refinement===5;
      case '西风·零至五命':return cons<6 && w.name.startsWith('西风');
      case '祭礼·零至五命':return cons<6 && w.name.startsWith('祭礼');
      default:return null;
    }
  }
  function compare([label,target],stats,manual={},c) {
    const stat=label.split('（')[0].replace(/^(西风|天赋满额|战技满额|增益满额)/,'');
    const condition=conditionFor(label,c);
    const value=lookup(manual,stat)??lookup(stats,stat);
    const unit=percent.has(stat)?'%':stat==='护盾所需命座'?'命':'';
    const current=Number.isFinite(value)?value+unit:'—';
    const row={label,target,current,manual:own(manual,stat),status:'参考',tone:''};
    if(condition===false) return {...row,status:'不适用'};
    const match=target.replace(/,/g,'').replace(/^约\s*/,'').replace(/^(\d)命$/,'$1').match(/^(\d+(?:\.\d+)?)%?(?:\s*[–~—-]\s*(\d+(?:\.\d+)?)%?)?\s*(?:起|即可|\+)?$/);
    if(!match || (label!==stat && condition==null)) return {...row,status:'看条件'};
    if(current==='—') return {...row,status:'待补充'};
    row.stat=stat;
    row.goal=Number(match[1]);
    const diff=Math.round((row.goal-value)*10)/10;
    if(diff>0) return {...row,status:'差 '+diff+unit,tone:'low'};
    if(match[2] && value>Number(match[2])) return {...row,status:'高于区间',tone:'high'};
    return {...row,status:'达标',tone:'met'};
  }
  return {slots,props,parse,lookup,artifactGap,estimate,baseProps,artifactProps,panel,compare,mainValue,editable,percent};
})();
