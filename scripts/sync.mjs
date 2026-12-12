import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),dataDir=path.join(root,'data');
const baseNames=['core.json','acm.json','tic.json','fed.json'];
async function payloadNames(dir){
 const core=JSON.parse(await fs.readFile(path.join(dir,'core.json'),'utf8'));
 if(!/^core-stock-[a-f0-9]{16}\.json$/.test(core.stockFile))throw Error('Invalid stock file name');
 return [...baseNames,core.stockFile];
}
function run(exe,argv,dir){return new Promise((resolve,reject)=>{
 const p=spawn(exe,argv,{cwd:root,stdio:['ignore','inherit','inherit'],env:{...process.env,TRACKER_DATA_DIR:dir,PYTHONDONTWRITEBYTECODE:'1'}});
 p.on('error',reject);p.on('exit',code=>code===0?resolve():reject(Error(exe+' exit '+code)));
})}
async function refresh(){
 const dir=await fs.mkdtemp(path.join(tmpdir(),'treasury-'));
 try{
  const oldNames=await payloadNames(dataDir);
  for(const name of oldNames)await fs.copyFile(path.join(dataDir,name),path.join(dir,name));
  const jobs=[[process.execPath,['scripts/core-refresh.mjs']],[process.env.PYTHON||(process.platform==='win32'?'python':'python3'),['scripts/acm_refresh.py','--out-dir',dir]],[process.execPath,['scripts/tic-refresh.mjs',path.join(dir,'tic.json')]]];
  jobs.push([process.execPath,['scripts/fed-refresh.mjs',path.join(dir,'fed.json')]]);
  const states=await Promise.allSettled(jobs.map(([exe,argv])=>run(exe,argv,dir)));
  const failed=states.flatMap((r,i)=>r.status==='rejected'?[['财政部','ACM','TIC','美联储 H.4.1'][i]]:[]);
  if(failed.length===jobs.length)throw Error('All upstream updates failed');
  const names=await payloadNames(dir);
  for(const name of [...names.filter(n=>n!=='core.json'),'core.json']){
   const target=path.join(dataDir,name),stage=target+'.'+randomUUID()+'.tmp';
   await fs.copyFile(path.join(dir,name),stage);await fs.rename(stage,target);
  }
  for(const name of oldNames.filter(name=>!names.includes(name)))await fs.unlink(path.join(dataDir,name));
  const core=JSON.parse(await fs.readFile(path.join(dir,'core.json'),'utf8'));
  const fed=JSON.parse(await fs.readFile(path.join(dir,'fed.json'),'utf8'));
  console.log(JSON.stringify({debt:core.debt.date,stock:core.stock.at(-1).date,auctions:core.auctions.at(-1).date,fed:fed.latest,legalReview:core.historyReview,retained:failed}));
  if(core.historyReview)console.warn('::warning::法定债务上限的立法历史需要根据财政部和国会记录核实');
  if(failed.length)console.warn('::warning::以下数据沿用最近一次核实的快照：'+failed.join('、'));
 }finally{await fs.rm(dir,{recursive:true,force:true})}
}
await refresh();
