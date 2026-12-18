// Local account review. A complete roster is not a claim about damage or team viability.
window.TeyvatPlanner = (() => {
  'use strict';
  const G=window.TeyvatGood;
  const talents={auto:'普攻',skill:'战技',burst:'爆发'};
  // Only mark a suggested investment where we have a character-specific priority.
  const priorities={
    '战技':'菲谢尔 纳西妲 迪奥娜 钟离 阿贝多 八重神子 希诺宁 申鹤 基尼奇 久岐忍 千织 莱依拉 白术 九条裟罗 芙宁娜 妮露 绮良良 茜特菈莉 夏沃蕾 瑶瑶',
    '爆发':'香菱 班尼特 行秋 雷电将军 夜兰 达妮卡 珐露珊 北斗 云堇 闲云 神里绫华 莫娜 琴 五郎 米卡 夏洛蒂 玛薇卡 罗莎莉亚',
    '普攻':'那维莱特 荒泷一斗 瓦雷莎 魈 甘雨 胡桃 提纳里 莱欧斯利 烟绯 宵宫 林尼 流浪者 诺艾尔 可莉'
  };
  function talentCheck(c,g,b){
    if(c.conflict)return [];
    let main=Object.keys(priorities).find(k=>priorities[k].split(' ').includes(g.name));
    if(g.name==='安娜丝塔夏') main=b.roles.includes('站场输出')?'爆发':'战技';
    if(g.name==='达妮卡'&&b.roles.includes('站场输出')) main='战技';
    if(/超绽放|烈绽放/.test(b.name)) main=null;
    return Object.entries(talents).map(([key,name])=>({name,value:c.talent[key]||null,priority:main===name}));
  }
  function allowed(b,slot,prop){
    const options=b[slot].split(/\s*[/／]\s*/).map(s=>s.split('（')[0]);
    return options.includes('高充能散件') || options.includes(G.props[prop][1]);
  }
  function audit(c,g,b,stats,manual,setName,mainSets){
    const art=Object.values(c.artifacts), faults=[], unknown=[], pending=[];
    if(c.conflict || c.duplicates.size) unknown.push('扫描归属有冲突');
    else{
      const missing=Object.entries(G.slots).filter(([s])=>!c.artifacts[s]).map(([,label])=>label);
      if(missing.length) unknown.push('未读到'+missing.join('、'));
      if(art.some(x=>!G.lookup(window.TEYVAT_STATS.sets,x.setKey))) unknown.push('有套装未识别');
      if(!unknown.length){
        for(const s of mainSets(b)){
          const n=art.filter(a=>setName(a)===s.name).length;
          if(n<Number(s.pieces)) faults.push(s.name+' '+n+'/'+s.pieces+' 件');
        }
        for(const a of art){
          if(b[a.slotKey] && !allowed(b,a.slotKey,a.mainStatKey))
            faults.push(G.slots[a.slotKey]+'用'+G.props[a.mainStatKey][1]+'，推荐'+b[a.slotKey]);
          if(a.level<a.rarity*4)pending.push(G.slots[a.slotKey]+' +'+a.level);
        }
      }
    }
    const rows=b.stats.map(s=>G.compare(s,stats,manual,c));
    const low=rows.filter(s=>s.tone==='low');
    return {faults,unknown,pending,rows,low};
  }
  const rosterKey=ids=>[...ids].sort().join('.');
  function plan({guides,index,matched,manualFor,mainSets,setName}){
    const people=new Map(), candidates=new Map();
    for(const g of guides){
      const c=matched.get(g.id);
      if(!c)continue;
      const options=index.get(g.id);
      const entry=options[c.play||0];
      const b=entry.gear;
      const {stats,issues}=G.estimate(c,g);
      const manual=manualFor(c);
      const checks=audit(c,g,b,stats,manual,setName,mainSets);
      const skills=talentCheck(c,g,b);
      const missingSkills=skills.filter(t=>t.value==null);
      const unmaxed=skills.filter(t=>t.value!=null && t.value<10);
      const keySkill=skills.find(t=>t.priority);
      const priority=keySkill && keySkill.value>0 && keySkill.value<9 ? keySkill:null;
      const complete=!issues.length;
      const trained=complete && c.level>=80 && c.weapon.level>=80;
      const row={g,c,entry,b,stats,manual,checks,skills,missingSkills,unmaxed,priority,complete,trained,
        teams:[],near:[],index:people.size};
      people.set(g.id,row);
      for(const e of options){
        const {choice}=e;
        const id=rosterKey(choice.members);
        const previous=candidates.get(id);
        const weight=choice.plan ? (choice.focus===g.id?4:2) : choice.build?3:1;
        if(!previous || previous.weight<weight)candidates.set(id,{owner:row,entry:e,weight,id});
      }
    }
    const teams=[];
    for(const team of candidates.values()){
      const {choice,gear}=team.entry;
      const members=choice.members.map(id=>people.get(id));
      if(members.some(x=>!x)) continue;
      const g=team.owner.g;
      team.name=choice.build?(members[0].g.id===g.id?'':members[0].g.name+'队 · ')+g.name+' · '+gear.name:choice.name;
      team.members=members;
      team.notes=choice.plan || choice.build?.teamNote || gear.play.summary;
      team.tip=choice.tip || choice.build?.play.steps.join(' ') || '';
      team.requirements=[];
      for(const [name,need] of [['班尼特',6],['烟绯',4]]){
        const p=members.find(m=>m.g.name===name);
        if(p && (team.name+team.notes+team.tip).includes('零一二三四五六'[need]+'命'+name) &&
          (p.c.conflict||p.c.constellation<need)) team.requirements.push(name+'需'+need+'命');
      }
      team.ready=members.filter(p=>p.trained).length;
      team.score=team.ready*1000 + members.reduce((s,m)=>s+Math.min(m.c.level,90)+
        (m.complete?30:0)+m.skills.reduce((n,t)=>n+(t.value||0),0),0);
      teams.push(team);
      for(const m of members){
        if(team.requirements.length)continue;
        m.teams.push(team);
        if(members.every(x=>x===m||x.trained))m.near.push(team);
      }
    }
    teams.sort((a,b)=>a.requirements.length-b.requirements.length||b.score-a.score);
    const rows=[...people.values()];
    for(const m of rows){
      const {c,priority}=m;
      const actions=[];
      if(!c.conflict && !c.duplicates.size){
        const reaction=/超绽放|烈绽放|精通扩散/.test(m.b.name);
        if(c.level<80 || (reaction&&c.level<90)) actions.push('角色 '+c.level+' → '+(reaction?90:80)+' 级');
        if(c.weapon && c.weapon.level<80)actions.push('确认常用武器后升至 80 级（当前 '+c.weapon.level+' 级）');
        if(priority) actions.push(priority.name+' '+priority.value+' → '+(priority.value<6?6:9)+' 级');
        if(!priority && m.unmaxed.length===3 && m.unmaxed.every(t=>t.value<6) && !reaction)
          actions.push('先确定玩法，再把核心天赋升到 6 级');
      }
      m.actions=actions;
    }
    return {people,rows,teams};
  }
  // Suggest one idle max-level piece, without breaking any currently active set threshold.
  function replacement(row,idle,setName,mainSets){
    const {c,b,g,checks,manual}=row;
    if(!row.complete || Object.keys(manual).length || !checks.low.length) return;
    const worn=Object.values(c.artifacts);
    const existing=mainSets(b);
    const losses=stats=>b.stats.map(pair=>{
      const r=G.compare(pair,stats,{},c);
      if(!r.tone)return 0;
      const goal=parseFloat(pair[1].replace(/,/g,'').replace(/^约\s*/,''));
      return goal?Math.max(0,1-parseFloat(r.current)/goal):0;
    });
    const before=losses(row.stats);
    let best;
    for(const a of idle){
      const old=c.artifacts[a.slotKey];
      if(a.location || a.level!==20 || !old || (b[a.slotKey] && !allowed(b,a.slotKey,a.mainStatKey)))continue;
      if(old.setKey!==a.setKey){
        const n=worn.filter(x=>x.setKey===old.setKey).length;
        if(n===2 || n===4 || !existing.some(x=>x.name===setName(a)))continue;
      }
      const changed={...c,artifacts:{...c.artifacts,[a.slotKey]:a}};
      const {stats,issues}=G.estimate(changed,g);
      if(issues.length)continue;
      const after=losses(stats);
      if(after.some((v,i)=>v>before[i]+.0001))continue;
      const gain=before.reduce((sum,v,i)=>sum+v-after[i],0);
      if(gain<.01 || (best && gain<=best.gain))continue;
      const changes=b.stats.map(([key])=>key).filter(k=>stats[k]!=null && stats[k]!==row.stats[k]).map(k=>{
        const unit=G.percent.has(k)?'%':'';
        return k+' '+row.stats[k]+unit+' → '+stats[k]+unit;
      });
      if(changes.length)best={gain,a,changes};
    }
    return best;
  }
  return {plan,replacement,allowed};
})();
