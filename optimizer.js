// Local five-slot search. Uses the same stat model and conditional targets as the account page.
window.TeyvatOptimizer=(()=>{
  'use strict';
  const G=window.TeyvatGood, sets=window.TEYVAT_STATS.sets, slots=Object.keys(G.slots);
  const allowed=(b,a)=>!b[a.slotKey] || window.TeyvatPlanner.allowed(b,a.slotKey,a.mainStatKey);
  const known=a=>!!G.lookup(sets,a.setKey);
  const name=a=>sets[a.setKey].name;
  function pool(state,c,borrow){
    return state.data.artifacts.filter(a=>a.level>0 && known(a) &&
      (borrow || !a.location || a.location===c.key) &&
      !state.roster.get(a.location)?.duplicates.has(a.slotKey));
  }
  // Enumerate assignments for a recommended 4-piece or 2+2 set, leaving one flexible slot.
  function patterns(groups,required){
    const result=[], partial=[], left=required.map(s=>Number(s.pieces));
    function visit(i,free){
      if(i===groups.length){
        if(!left.some(Boolean))result.push(partial.slice());
        return;
      }
      if(free){partial.push(groups[i]);visit(i+1,false);partial.pop();}
      for(let k=0;k<left.length;k++){
        if(!left[k])continue;
        const matching=groups[i].filter(x=>name(x.a)===required[k].name);
        if(!matching.length)continue;
        partial.push(matching);left[k]--;visit(i+1,free);left[k]++;partial.pop();
      }
    }
    visit(0,true);
    return result;
  }
  // Only properties used by G.panel. All are monotone for the supported weapon passives.
  const keys=[2,3,5,6,8,9,20,22,23,26,28,30];
  const vector=props=>keys.map(k=>props[k]||0);
  function objectives(c,b,hat){
    const sample={...c,artifacts:{circlet:hat}};
    const stats=G.panel(c,G.baseProps(c));
    return b.stats.map(pair=>G.compare(pair,stats,{},sample))
      .filter(r=>r.goal>0 && r.stat!=='基础攻击力');
  }
  function distance(stats,targets){
    let score=0;
    for(const t of targets){
      const gap=Math.max(0,1-stats[t.stat]/t.goal);
      score+=gap*gap;
    }
    return score;
  }
  async function solve({c,g,b,items,required,mode='set',cancelled=()=>false,exhaustive=false}){
    if(!c.spec || c.conflict || c.duplicates.size)return {error:'角色或装备归属有冲突，请核对扫描记录。'};
    if(!c.weapon || G.lookup(window.TEYVAT_STATS.weapons,c.weapon.key)?.type!==g.weapon)
      return {error:'需要先导入该角色可识别的武器，才能估算换装面板。'};
    const seen=new Map();
    const all=slots.map(slot=>items.filter(a=>a.slotKey===slot && a.level>0 && known(a)).map(a=>{
      if(!seen.has(a.setKey))seen.set(a.setKey,seen.size);
      return {a,v:vector(G.artifactProps(a)),set:seen.get(a.setKey),
        cost:a.location===c.key?0:a.location?7:1};
    }));
    const missing=slots.filter((s,i)=>!all[i].length);
    if(missing.length)return {error:'候选中缺少已强化的'+missing.map(s=>G.slots[s]).join('、')+'，无法配齐五件。'};
    const preferred=all.map(group=>group.filter(x=>allowed(b,x.a)));
    const mainMode=mode!=='free' && preferred.every(xs=>xs.length);
    const groups=mainMode?preferred:all;
    const plans=mode==='set' && mainMode?patterns(groups,required):[];
    const fixed=plans.length>0;
    if(!fixed)plans.push(groups);
    const bonuses=[...seen.keys()].map(k=>vector(sets[k].bonus));
    // For a set to add a bonus, it needs either two remaining slots or an existing singleton.
    const zero=keys.map(()=>0);
    const counts=new Uint8Array(seen.size);
    const base=G.baseProps(c);
    if(fixed){
      for(const set of required){
        const bonus=bonuses[seen.get(groups.flat().find(x=>name(x.a)===set.name).a.setKey)];
        keys.forEach((k,j)=>{base[k]=(base[k]||0)+bonus[j];});
      }
    }
    const goals=objectives(c,b,groups[4][0].a);
    const byHat=b.stats.some(([key])=>key.includes('（治疗冠）'));
    if(!goals.length&&!byHat)return {error:'该玩法没有可自动比较的静态面板目标，请切换玩法或检查武器条件。'};
    const baseStats=G.panel(c,base);
    // Visit promising items first. Ties prefer fewer loans, then fewer changes.
    for(const group of groups){
      for(const x of group){
        const p={...base};
        keys.forEach((k,j)=>{p[k]=(base[k]||0)+x.v[j];});
        const stats=G.panel(c,p);
        x.rank=goals.reduce((v,t)=>v+(stats[t.stat]-baseStats[t.stat])/t.goal,0);
      }
      group.sort((a,b)=>b.rank-a.rank || a.cost-b.cost);
    }
    for(const plan of plans){
      for(const group of plan)group.sort((a,b)=>b.rank-a.rank || a.cost-b.cost);
      plan.sort((a,b)=>byHat && a[0].a.slotKey==='circlet'?-1:byHat && b[0].a.slotKey==='circlet'?1:a.length-b.length);
    }
    const props=Array.from({length:6},()=>({...base})), bound={...base}, stats={}, chosen=[];
    const hats=byHat?new Map(groups[4].map(x=>[x,objectives(c,b,x.a)])):null;
    let best=null, nodes=0, truncated=false;
    function consider(loss,cost){
      if(!best || loss<best.loss || (loss===best.loss && cost<best.cost)){
        best={loss,cost,artifacts:Object.fromEntries(chosen.map(x=>[x.a.slotKey,x.a]))};
      }
    }
    // Keep a feasible existing loadout as a baseline even on very large imports.
    for(const plan of plans){
      const current=plan.map(xs=>xs.find(x=>!x.cost));
      if(current.every(x=>x && x.a===c.artifacts[x.a.slotKey])){
        chosen.splice(0,5,...current);
        consider(distance(G.estimate(c,g).stats,byHat?hats.get(current[0]):goals),0);
        break;
      }
    }
    function* search(plan,width,wideSlot){
      const lists=plan.map((xs,i)=>i===wideSlot?xs:xs.slice(0,width));
      // Upper bounds on every remaining stat give a lower bound on the attainable deficit.
      const rest=[,,,,,keys.map(()=>0)], minCost=[0,0,0,0,0,0];
      for(let i=4;i>=0;i--){
        rest[i]=keys.map((_,j)=>rest[i+1][j]+Math.max(...lists[i].map(x=>x.v[j])));
        minCost[i]=minCost[i+1]+Math.min(...lists[i].map(x=>x.cost));
      }
      const future=lists.map((_,i)=>{
        const available=bonuses.map(()=>0);
        for(const group of lists.slice(i+1)){
          for(const set of new Set(group.map(x=>x.set)))available[set]++;
        }
        const max=keys.map((_,j)=>Math.max(0,...bonuses.map((v,s)=>available[s]>=2?v[j]:0)));
        return {available,max};
      });
      function* walk(i,cost,active,targets){
        const next=props[i+1];
        for(const x of lists[i]){
          if(++nodes%8192===0)yield;
          const price=cost+x.cost;
          if(best?.loss===0 && price+minCost[i+1]>=best.cost)continue;
          if(i===0 && byHat)targets=hats.get(x);
          const pair=!fixed && counts[x.set]===1;
          const extra=pair?bonuses[x.set]:null;
          const pairs=active+Number(pair);
          const possible=fixed?0:Math.min(4-i,2-pairs);
          chosen[i]=x;
          const possibleSets=future[i];
          const bonusLimit=possible?possibleSets.max.slice():zero;
          if(possible){
            for(let t=0;t<=i;t++){
              const set=chosen[t].set;
              if(counts[set]+Number(set===x.set)!==1 || !possibleSets.available[set])continue;
              for(let j=0;j<keys.length;j++)bonusLimit[j]=Math.max(bonusLimit[j],bonuses[set][j]);
            }
          }
          for(let j=0;j<keys.length;j++){
            const k=keys[j];
            next[k]=(props[i][k]||0)+x.v[j]+(extra?extra[j]:0);
            bound[k]=next[k]+rest[i+1][j]+possible*bonusLimit[j]+1e-10;
          }
          if(i===4){
            consider(distance(G.panel(c,next,stats),targets),price);
          }else{
            const optimistic=distance(G.panel(c,bound,stats),targets);
            if(best && (optimistic>best.loss || (optimistic===best.loss && price+minCost[i+1]>=best.cost)))continue;
            counts[x.set]++;
            yield* walk(i+1,price,pairs,targets);
            counts[x.set]--;
          }
        }
      }
      yield* walk(0,0,0,goals);
    }
    // Widen in rounds so every feasible set layout is sampled before a large search is capped.
    const start=performance.now();
    let last=start;
    const rounds=[[4,-1]];
    // Include all items in a first pass, even when an unrestricted search will be very large.
    if(!fixed)for(let i=0;i<5;i++)rounds.push([3,i]);
    rounds.push([12,-1],[Infinity,-1]);
    outer: for(const [width,wideSlot] of rounds){
      for(const plan of plans){
        for(const _ of search(plan,width,wideSlot)){
          if(cancelled())return null;
          const now=performance.now();
          if(!exhaustive && (now-start>3000 || nodes>3500000)){truncated=true;break outer;}
          if(now-last>20){await new Promise(done=>setTimeout(done,0));last=performance.now();}
        }
        if(best?.loss===0 && best.cost===0)break outer;
      }
      if(groups.every(xs=>xs.length<=width))break;
    }
    const artifacts=Object.fromEntries(slots.map(s=>[s,best.artifacts[s]]));
    const after={...c,artifacts};
    const result=G.estimate(after,g);
    if(result.issues.length)return {error:result.issues.join('，')};
    return {after,stats:result.stats,truncated,fixed,mainMode,loss:best.loss};
  }
  return {pool,solve};
})();
