'use strict';
const assert=require('node:assert/strict');
global.window=global;
require('../data/atlas.js');
require('../data/stats.js');
require('../good.js');
const {parse,estimate,compare}=TeyvatGood;
const character=key=>({key,level:90,ascension:6,constellation:3,talent:{auto:8,skill:10,burst:10}});
const person=character('RaidenShogun');
const weapon={key:'EngulfingLightning',level:90,ascension:6,refinement:1,location:person.key,lock:true};
const artifacts=Object.keys(TeyvatGood.slots).map((slotKey,i)=>({
  setKey:'EmblemOfSeveredFate',slotKey,level:20,rarity:5,mainStatKey:['hp','atk','enerRech_','atk_','critRate_'][i],
  substats:[{key:'critDMG_',value:18.7},{key:'eleMas',value:42}],location:person.key,lock:true
}));
const input={format:'GOOD',version:3,source:'yas-GOODScanner',characters:[person,{...character('Traveler'),element:'cryo'}],
  weapons:[weapon],artifacts:artifacts.concat({...artifacts[0],location:''}),metadata:{uid:'ignore-me'}};
const profile=parse(input);
assert(!JSON.stringify(profile.data).includes('ignore-me'));
assert.equal(profile.data.artifacts.length,6);
assert.equal(profile.roster.get('Traveler').id,'traveler-cryo');
const raiden=profile.roster.get(person.key);
const guide=TEYVAT_ATLAS.characters.find(c=>c.id===raiden.id);
const {stats,issues}=estimate(raiden,guide);
assert.deepEqual(issues,[]);
assert.equal(stats.暴击率,36.1);
assert.equal(stats.元素充能效率,258.9);
assert.equal(stats.元素精通,210);
assert.equal(stats.攻击力,2117);
assert.equal(stats.暴击伤害,143.5);
assert.equal(compare(['攻击力','1,800–2,000'],stats).tone,'high');
assert.equal(compare(['暴击率','60–70%'],stats).status,'差 23.9%');
assert.equal(compare(['暴击率','60–70%'],stats,{暴击率:64}).tone,'met');
assert.equal(compare(['暴击率（西风）','60%'],stats).status,'看条件');
assert.equal(compare(['元素充能效率','150%（两次战技）'],stats).status,'看条件');
assert.throws(()=>parse({characters:[]}));
const duplicate=parse({...input,characters:[person,person]});
assert.equal(duplicate.roster.size,1);
assert.equal(duplicate.data.characters.length,2);
assert.deepEqual(estimate(duplicate.roster.get(person.key),guide).issues,[]);
const conflict=parse({...input,characters:[person,{...person,level:50}],weapons:[weapon,weapon]});
const restored=parse(conflict.data).roster.get(person.key);
assert.equal(restored.records.length,2);
assert(restored.conflict && restored.duplicates.has('weapon'));
assert.deepEqual(estimate(restored,guide).stats,{});
assert.throws(()=>parse({...input,characters:[{...person,constellation:10}]}));
for(const change of [{weapons:null},{artifacts:artifacts.slice(1)},{artifacts:artifacts.concat(artifacts[0])},
  {weapons:[{...weapon,key:'__proto__'}]},{artifacts:[{...artifacts[0],slotKey:'invalid'}]}]){
  const incomplete=estimate(parse({...input,...change}).roster.get(person.key),guide);
  assert(incomplete.issues.length);
  assert.equal(compare(['暴击率','60%'],incomplete.stats).status,'待补充');
}
const table=TEYVAT_STATS;
const all=parse({...input,characters:Object.keys(table.characters).map(character),weapons:[],artifacts:[]});
assert.equal(all.roster.size,Object.keys(table.characters).length);
for(const [key,c] of all.roster){
  if(key==='Traveler') continue;
  const g=TEYVAT_ATLAS.characters.find(x=>x.id===c.id);
  if(!g) continue;
  const w=Object.keys(table.weapons).find(k=>table.weapons[k].type===g.weapon);
  if(!w) continue;
  const equipped={...c,level:100,weapon:{...weapon,key:w},artifacts:raiden.artifacts};
  const v=estimate(equipped,g);
  assert.equal(v.issues.length,0,key);
  assert(Object.values(v.stats).every(Number.isFinite),key);
}
console.log('GOOD import, stat calculation, target comparison and incomplete data tests passed.');
assert.equal(compare(['元素精通（充能武器）','650–800'],stats,{},raiden).tone,'low');
assert.equal(compare(['元素精通（精通武器）','800–950'],stats,{},raiden).status,'不适用');
assert.equal(compare(['护盾所需命座','4命'],stats,{},raiden).status,'差 1命');

require('../planner.js');
const {plan,replacement}=TeyvatPlanner;
// Four synthetic copies of the same equipment fixture. Each member lists the same team.
const guides=['雷电将军','香菱','钟离','胡桃'].map(name=>TEYVAT_ATLAS.characters.find(g=>g.name===name));
const matched=new Map(guides.map(g=>[g.id,{...raiden,talent:{auto:10,skill:10,burst:8}}]));
const members=guides.map(g=>g.id);
const gear=guide.builds[0];
const index=new Map(guides.map((g,i)=>[g.id,[{choice:{build:gear,members:i?[...members].reverse():members},gear}]]));
const mainSets=()=>[{name:'绝缘之旗印',pieces:'4'}];
const setName=a=>table.sets[a.setKey].name;
const review=()=>plan({guides,index,matched,manualFor:()=>({}),mainSets,setName});
const result=review();
assert.equal(result.teams.length,1);
assert.equal(result.teams[0].ready,4);
const first=result.people.get(guide.id);
assert.equal(first.priority.name,'爆发');
assert.equal(first.unmaxed.length,1);
assert.deepEqual(first.checks.faults,[]);
const idle={...artifacts[0],location:'',substats:artifacts[0].substats.concat({key:'critRate_',value:10})};
const swap=list=>replacement(first,list,setName,mainSets);
assert.equal(swap([idle]).a,idle);
assert.equal(swap([{...idle,location:person.key},{...idle,level:16}]),undefined);
assert.equal(first.c.artifacts.flower.location,person.key);
assert.equal(replacement({...first,manual:{暴击率:45}},[idle],setName,mainSets),undefined);
matched.set(guide.id,restored);
const pending=review();
assert.equal(pending.teams[0].ready,3);
assert.equal(pending.people.get(guide.id).near.length,1);
assert.equal(pending.people.get(guide.id).skills.length,0);
assert.equal(pending.people.get(guide.id).checks.faults.length,0);
matched.delete(members[3]);
assert.equal(review().teams.length,0);
console.log('Training, team availability and idle artifact tests passed.');

require('../optimizer.js');
async function testLoadout(){
  const {pool,solve}=TeyvatOptimizer;
  const loan={...idle,location:'Xiangling',level:18};
  const zero={...idle,level:0,substats:[{key:'critRate_',value:50}]};
  const snapshot=parse({...input,characters:[person,character('Xiangling')],artifacts:artifacts.concat(loan,zero)});
  const c=snapshot.roster.get(person.key);
  const before=JSON.stringify(snapshot.data);
  const items=pool(snapshot,c,true);
  assert.equal(items.length,6);
  assert.equal(pool(snapshot,c,false).length,5);
  const request={c,g:guide,b:gear,items,required:mainSets()};
  const result=await solve(request);
  assert.equal(result.after.artifacts.flower.location,'Xiangling');
  assert.equal(result.after.artifacts.flower.level,18);
  assert.equal(Object.keys(result.after.artifacts).length,5);
  assert.equal(result.fixed,true);
  assert.deepEqual(result.stats,estimate(result.after,guide).stats);
  assert.equal(JSON.stringify(snapshot.data),before);
  const free=await solve({...request,items:items.concat({...loan,location:''})});
  assert.equal(free.after.artifacts.flower.location,'');
  const absent=await solve({...request,items:items.filter(x=>x.slotKey!=='flower').concat(zero)});
  assert.match(absent.error,/生之花/);
  const partial=await solve({...request,c:{...c,artifacts:{}}});
  assert.deepEqual(partial.stats,result.stats);
  const conflict=await solve({...request,c:restored});
  assert(conflict.error);
  // Compare against all 3^5 combinations, including two separate 2-piece bonuses.
  const variants=artifacts.map((a,i)=>[a,
    {...a,setKey:'GladiatorsFinale',location:'',substats:[{key:'critRate_',value:5+i}]},
    {...a,setKey:'WanderersTroupe',location:'Xiangling',substats:[{key:'critDMG_',value:20+i}]}
  ]);
  const b={...gear,stats:[['暴击率','64%'],['暴击伤害','160%'],['元素充能效率','250%'],['攻击力','2400']]};
  const required=['GladiatorsFinale','WanderersTroupe'].map(key=>({name:table.sets[key].name,pieces:2}));
  for(const mode of ['free','set']){
    let best=Infinity;
    function visit(pieces){
      if(pieces.length<5){
        for(const piece of variants[pieces.length])visit([...pieces,piece]);
        return;
      }
      if(mode==='set' && required.some(s=>pieces.filter(x=>setName(x)===s.name).length<2))return;
      const {stats}=estimate({...c,artifacts:Object.fromEntries(pieces.map(x=>[x.slotKey,x]))},guide);
      const loss=b.stats.reduce((v,[k,t])=>v+Math.max(0,1-stats[k]/parseFloat(t))**2,0);
      best=Math.min(best,loss);
    }
    visit([]);
    const r=await solve({...request,b,required,mode,items:variants.flat()});
    assert(!r.truncated);
    assert.equal(r.loss,best);
    assert.deepEqual(r.stats,estimate(r.after,guide).stats);
  }
  console.log('Five-slot optimization and exhaustive reference tests passed.');
}
testLoadout().catch(e=>{console.error(e);process.exitCode=1;});

// Public snapshot uses only normalized guide data, never scanner metadata or arbitrary identifiers.
const prepare=require('./prepare_profile.cjs');
const exported=prepare({...input,account:'ignore-me',characters:input.characters.map(c=>({...c,nickname:'ignore-me'}))});
assert(!JSON.stringify(exported).includes('ignore-me'));
assert(!('lock' in exported.artifacts[0]));
assert.throws(()=>prepare({...input,weapons:[{...weapon,location:'unverified-owner'}]}));
assert.throws(()=>prepare({...input,characters:[character('unverified-name')]}));
require('../data/profile.js');
const published=TeyvatGood.parse(TEYVAT_PROFILE.data);
assert.deepEqual(prepare(TEYVAT_PROFILE.data),TEYVAT_PROFILE.data);
assert(published.roster.size>0);
console.log('Published snapshot validated',published.roster.size,published.data.weapons.length,published.data.artifacts.length);

// Equipment coverage is based on occupied slots, independent of enhancement level.
const {artifactGap}=TeyvatGood;
const unequipped={...raiden,artifacts:{}};
assert.equal(artifactGap(unequipped).kind,'bare');
assert(estimate(unequipped,guide).issues.includes('未佩戴圣遗物'));
const withoutGoblet={...raiden,artifacts:{...raiden.artifacts}};
delete withoutGoblet.artifacts.goblet;
assert.equal(artifactGap(withoutGoblet).detail,'圣遗物 4/5 件，缺空之杯');
const unenhanced={...raiden,artifacts:{...raiden.artifacts,flower:{...raiden.artifacts.flower,level:0}}};
assert.equal(artifactGap(unenhanced),null);
assert.equal(estimate(unenhanced,guide).issues.length,0);
