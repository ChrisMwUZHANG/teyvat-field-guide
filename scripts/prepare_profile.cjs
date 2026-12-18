// Produce a normalized, public character and equipment snapshot only on explicit request.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
global.window=global;
require('../data/stats.js');
require('../good.js');
function prepare(input){
  const {data,roster}=TeyvatGood.parse(input);
  const T=TEYVAT_STATS;
  const known=(set,key)=>Object.hasOwn(set,key);
  if(data.characters.some(c=>!known(T.characters,c.key)) ||
     data.weapons.some(w=>!known(T.weapons,w.key)) ||
     data.artifacts.some(a=>!known(T.sets,a.setKey)) ||
     [...data.artifacts,...data.weapons].some(item=>item.location&&!roster.has(item.location))){
    throw Error('存在未匹配的名称或装备归属，请核对原文件。');
  }
  if(data.artifacts.length!==input.artifacts?.length || data.weapons.length!==input.weapons?.length)
    throw Error('装备数量与原文件不一致，请检查扫描结果。');
  // Inventory locks are not used by the guide.
  for(const item of [...data.weapons,...data.artifacts])delete item.lock;
  return data;
}
if(require.main===module){
  const [file,stamp]=process.argv.slice(2);
  if(!file || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(stamp||'') || !Number.isFinite(Date.parse(stamp)))
    throw Error('请指定 GOOD 文件路径和带东八区时区的扫描时间。');
  const data=prepare(JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
  const content=JSON.stringify({stamp,data}).replace(/</g,'\\u003c');
  fs.writeFileSync(path.resolve(__dirname,'../data/profile.js'),'window.TEYVAT_PROFILE='+content+';\n');
  console.log('已生成图鉴档案',new Set(data.characters.map(c=>c.key)).size,data.weapons.length,data.artifacts.length);
}
module.exports=prepare;
