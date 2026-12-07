import { readFile, writeFile, rename, mkdir, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const treasury = 'https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/';
const sources = { holdings: treasury + 'slt_table3.txt', holders: treasury + 'slt_table5.txt' };
const totalName = 'Grand Total';
const officialName = 'Of Which: Foreign Official';
const privateName = 'Of Which: Foreign Non-Official';
const names = {
  Japan:'日本', 'United Kingdom':'英国', 'China, Mainland':'中国内地', Belgium:'比利时', Canada:'加拿大',
  'Cayman Islands':'开曼群岛', Luxembourg:'卢森堡', France:'法国', Ireland:'爱尔兰', Taiwan:'台湾地区',
  Switzerland:'瑞士', Singapore:'新加坡', 'Hong Kong':'香港地区', Norway:'挪威', India:'印度', Brazil:'巴西',
  'Saudi Arabia':'沙特阿拉伯', 'Korea, South':'韩国', 'United Arab Emirates':'阿联酋', Israel:'以色列',
  Bermuda:'百慕大', 'All Other':'其他持有地', [totalName]:'外国合计', [officialName]:'外国官方',
  [privateName]:'外国非官方', 'Of Which: Foreign Official Treasury Bills':'官方短期国债',
  'Of Which: Foreign Official T-Bonds & Notes':'官方长期国债', 'All Countries':'各国合计',
  'Total Europe':'欧洲合计','Total Latin America':'拉美合计','Total Caribbean':'加勒比地区合计',
  'Total Asia':'亚洲合计','Total Africa':'非洲合计','Total Other':'其他地区合计','Total IROs':'国际和地区组织合计',
  Austria:'奥地利',Cyprus:'塞浦路斯',Denmark:'丹麦',Finland:'芬兰',Germany:'德国',Greece:'希腊',Italy:'意大利',
  Netherlands:'荷兰',Portugal:'葡萄牙',Spain:'西班牙',Sweden:'瑞典',Turkey:'土耳其',Guernsey:'根西岛',Jersey:'泽西岛',
  Serbia:'塞尔维亚',Hungary:'匈牙利',Poland:'波兰',Romania:'罗马尼亚',Russia:'俄罗斯',Ukraine:'乌克兰',Kazakhstan:'哈萨克斯坦',
  'Memo: Euro Area':'欧元区（备忘项）','Memo: European Union':'欧盟（备忘项）',Argentina:'阿根廷',Chile:'智利',
  Colombia:'哥伦比亚','Costa Rica':'哥斯达黎加',Ecuador:'厄瓜多尔',Guatemala:'危地马拉',Mexico:'墨西哥',Panama:'巴拿马',
  Peru:'秘鲁',Uruguay:'乌拉圭',Venezuela:'委内瑞拉',Barbados:'巴巴多斯',Anguilla:'安圭拉',Jamaica:'牙买加',
  'Trinidad and Tobago':'特立尼达和多巴哥',Aruba:'阿鲁巴',Bahamas:'巴哈马','British Virgin Islands':'英属维尔京群岛',
  Curacao:'库拉索','Saint Kitts and Nevis':'圣基茨和尼维斯',Indonesia:'印度尼西亚',Kuwait:'科威特',Lebanon:'黎巴嫩',
  Malaysia:'马来西亚',Philippines:'菲律宾',Syria:'叙利亚',Thailand:'泰国',Liberia:'利比里亚',Mauritius:'毛里求斯',
  Morocco:'摩洛哥','South Africa':'南非',Egypt:'埃及',Australia:'澳大利亚','New Zealand':'新西兰',International:'国际组织',
  'Total Regional Orgs.':'地区组织合计'
};
const originalPalette = ['#2F75B5','#D17A25','#56834F','#825A9B','#B84B5D','#157F87','#9C673E','#A34E8D','#7C882F','#536878'];
const colorByName = Object.fromEntries(Object.keys(names).slice(0,10).map((name,i)=>[name,originalPalette[i]]));
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const cells = text => text.trim().split(/\r?\n/).map(line => line.split('\t').map(s => s.trim()));
const nameOf = key => names[key] || key;
const endOfMonth = month => new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).toISOString().slice(0,10);
const shift = (month,n) => new Date(Date.UTC(+month.slice(0,4),+month.slice(5)-1+n,1)).toISOString().slice(0,7);
const delta = (a,b) => Number.isFinite(a)&&Number.isFinite(b) ? +(a-b).toFixed(2) : null;
const percent = (a,b) => Number.isFinite(a)&&Number.isFinite(b)&&b!==0 ? a/b*100 : null;
function numeric(value, factor) {
  if (value === undefined || /^(?:|n\.?a\.?|n\/a|na|\.\.|s|-)$/i.test(value)) return null;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) throw new Error('Unrecognized TIC numeric cell: '+value);
  return +(Number(value)*factor).toFixed(2);
}

export function parseTic(text3,text5,checkedAt=new Date().toISOString(),previous=null) {
  const rows3=cells(text3), rows5=cells(text5);
  if (!rows3.some(r=>r[0]==='Millions of dollars') || !rows5.some(r=>r[0]==='Billions of dollars'))
    throw new Error('TIC source units changed');
  const codes=rows3.find(r=>r[0]==='country'&&r.includes('for_treas_pos'));
  const keys=['for_treas_pos','for_lt_treas_pos','for_st_treas_pos','for_treas_net','for_lt_treas_net','for_st_treas_net','for_lt_treas_valchg'];
  if (!codes || codes.slice(0,3).join()!=='country,country_code,date' || !keys.every(key=>codes.includes(key)))
    throw new Error('Unrecognized Table 3 fields');
  const fields=keys.map(key=>codes.indexOf(key));
  const groups=new Map(), monthSet=new Set();
  for (const [name,code,month,...rest] of rows3) {
    if (!monthPattern.test(month||'') || !/^\d+$/.test(code||'')) continue;
    if (!groups.has(name)) groups.set(name,{key:name,name:nameOf(name),code,series:{}});
    const group=groups.get(name);
    if (group.series[month] || group.code!==code) throw new Error('Duplicate or renamed TIC identifier: '+name);
    group.series[month]=fields.map(i=>numeric(rest[i-3],0.01));
    monthSet.add(month);
  }
  const latest=Array.from(monthSet).sort().at(-1);
  const header=rows5.find(row=>row[0]==='Country');
  if (!header||header[1]!==latest||!header.slice(1).every(m=>monthPattern.test(m))) throw new Error('TIC tables have different latest periods or changed headers');
  if (previous?.latest>latest) throw new Error('TIC source moved backwards');
  const table5=rows5.slice(rows5.indexOf(header)+1).filter(r=>r.length>=header.length&&r[0]&&r[1])
    .map(r=>({key:r[0],name:nameOf(r[0]),values:r.slice(1,header.length).map(v=>numeric(v,10))}));
  const countryRows=table5.filter(r=>r.key!=='All Other'&&r.key!==totalName&&!r.key.startsWith('Of Which:'));
  if (countryRows.length<10 || [totalName,officialName,privateName].some(k=>!groups.get(k)?.series[latest]))
    throw new Error('TIC ranking or aggregate coverage missing');
  const balance=(key,month,field=0)=>groups.get(key)?.series[month]?.[field]??null;
  const first=shift(latest,-60), months=Array.from({length:61},(_,i)=>shift(first,i));
  if (!months.every(m=>balance(totalName,m)>0)) throw new Error('Five-year TIC series incomplete');
  const latestTotal=balance(totalName,latest);
  const latestCountries=countryRows.map(r=>r.key).sort((a,b)=>(balance(b,latest)??-1)-(balance(a,latest)??-1));
  if (latestCountries.some(k=>!Number.isFinite(balance(k,latest)))) throw new Error('Incomplete latest holdings for a Table 5 country');
  let matches=0,maxDifference=0;
  for (const row of table5.filter(r=>groups.has(r.key))) {
    header.slice(1).forEach((month,i)=>{
      const diff=delta(balance(row.key,month),row.values[i]);
      if (diff===null) return;
      if (Math.abs(diff)>0.51) throw new Error('Table 3/5 difference outside rounding tolerance: '+row.key+' '+month);
      matches++; maxDifference=Math.max(Math.abs(diff),maxDifference);
    });
  }
  if (matches<countryRows.length) throw new Error('Insufficient Table 3/5 cross-checks');
  const leaders=latestCountries.slice(0,10);
  const inUse=new Set(leaders.map(key=>previous?.overview?.top10?.find(s=>s.key===key)?.color||colorByName[key]).filter(Boolean));
  const spareColors=originalPalette.filter(color=>!inUse.has(color));
  const top10=leaders.map(key=>({key,name:nameOf(key),color:previous?.overview?.top10?.find(s=>s.key===key)?.color||colorByName[key]||spareColors.shift(),values:months.map(m=>balance(key,m))}));
  const sum10=top10.reduce((n,s)=>n+s.values.at(-1),0);
  const sumGap=delta(latestTotal,balance(officialName,latest)+balance(privateName,latest));
  if (sumGap===null||Math.abs(sumGap)>0.02) throw new Error('Foreign official and private balances do not reconcile');
  // Keep previously published early observations if Treasury later shortens the download window.
  if (previous?.groups?.length) {
    const oldestIncoming=Array.from(monthSet).sort()[0];
    for (const old of previous.groups) {
      const early=Object.entries(old.series).filter(([month])=>month<oldestIncoming);
      if (!early.length) continue;
      if (!groups.has(old.key)) groups.set(old.key,{key:old.key,name:old.name,code:old.code,series:{}});
      for (const [month,values] of early) groups.get(old.key).series[month]=values;
    }
  }
  return {
    latest, first, checkedAt, sources, months, countries:latestCountries,groups:Array.from(groups.values()),
    table5:{months:header.slice(1),rows:table5},checks:{comparisons:matches,maxDifference},
    overview:{total:latestTotal,official:balance(officialName,latest),private:balance(privateName,latest),
      top10Share:percent(sum10,latestTotal),change1m:delta(latestTotal,balance(totalName,shift(latest,-1))),
      dates:months.map(endOfMonth),top10}
  };
}

async function retrieve(url) {
  let failure;
  for(let attempt=0;attempt<3;attempt++) {
    try {
      const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(40000)});
      if (!r.ok) throw new Error('HTTP '+r.status);
      return await r.text();
    } catch(e) {
      failure=e;
      if (attempt<2) await new Promise(done=>setTimeout(done,1000*(attempt+1)));
    }
  }
  throw new Error(url+' '+failure.message);
}
export async function refreshTic(output=new URL('../dist/data/tic.json',import.meta.url)) {
  let previous=null;
  try {previous=JSON.parse(await readFile(output,'utf8'));} catch(e){if(e.code!=='ENOENT')throw e;}
  const [t3,t5]=await Promise.all([retrieve(sources.holdings),retrieve(sources.holders)]);
  const snapshot=parseTic(t3,t5,new Date().toISOString(),previous);
  const target=typeof output==='string'?pathToFileURL(output):output;
  const temp=new URL('tic-'+randomUUID()+'.tmp',target);
  await mkdir(new URL('.',target),{recursive:true});
  try {
    await writeFile(temp,JSON.stringify(snapshot));
    await rename(temp,target);
  } finally {await rm(temp,{force:true});}
  return snapshot;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const result=await refreshTic(process.argv[2]);
  console.log(JSON.stringify({latest:result.latest,total:result.overview.total,top10Share:result.overview.top10Share,checks:result.checks}));
}
