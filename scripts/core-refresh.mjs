import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {prepare} from './core-prepare.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.env.TRACKER_DATA_DIR || path.join(root,'dist','data');
const asof=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
const usDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
const base='https://api.fiscaldata.treasury.gov/services/api/fiscal_service';
const sources={
 m1:'/v1/debt/mspd/mspd_table_1',m3:'/v1/debt/mspd/mspd_table_3',avg:'/v2/accounting/od/avg_interest_rates',
 auc:'/v1/accounting/od/auctions_query',dts:'/v1/accounting/dts/debt_subject_to_limit',
 direct:'https://www.treasurydirect.gov/TA_WS/securities/auctioned?format=json',
 yields:'https://fred.stlouisfed.org/graph/fredgraph.csv?id=GS3M,GS6M,GS1,GS2,GS3,GS5,GS7,GS10,GS20,GS30'
};
const iso=d=>d.toISOString().slice(0,10);
function month(date,offset,day=1){const d=new Date(date+'T00:00:00Z');return iso(new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+offset,day)));}
async function fetchText(url){let last; for(let i=0;i<3;i++){try{const r=await fetch(url,{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('HTTP '+r.status);return await r.text()}catch(e){last=e;console.error('重试',url.split('?')[0],i+1,e.message)}}throw last}
async function fiscal(key,params,latest=false){
 let rows=[],expected=0;
 for(let page=1;;page++){
  const q=new URLSearchParams({...params,'page[size]':latest?'1':'10000','page[number]':String(page)});
  const obj=JSON.parse(await fetchText(base+sources[key]+'?'+q));
  if(!Array.isArray(obj.data)||!obj.meta)throw Error('Invalid Fiscal Data response '+key);
  rows.push(...obj.data);expected=obj.meta['total-count'];if(latest||page>=obj.meta['total-pages'])break;
 }
 if(!rows.length||(!latest&&rows.length!==expected))throw Error('Incomplete Fiscal Data response '+key+' '+rows.length+'/'+expected);
 return {data:rows};
}
async function latest(key){let k=key==='auc'?'auction_date':'record_date';return (await fiscal(key,{filter:k+':lte:'+asof,sort:'-'+k},true)).data[0][k]}
async function download(){
 const keys=['m1','m3','avg','dts'];const dates=Object.fromEntries(await Promise.all(keys.map(async k=>[k,await latest(k)])));
 const stockEnd=[dates.m1,dates.m3].sort()[0], stockStart=month(stockEnd,-59,0);
 const auctionStart=month(usDate,-60),endFilter=(key,from,to,field='record_date')=>field+':gte:'+from+','+field+':lte:'+to+(key==='m3'?',security_type_desc:eq:Marketable':'');
 console.log('Official latest',dates);
 const [m1,m3,avg,auc,dts,directRows,yieldCsv]=await Promise.all([
 fiscal('m1',{filter:endFilter('m1',stockStart,stockEnd),sort:'record_date,src_line_nbr'}),
 fiscal('m3',{filter:endFilter('m3',stockStart,stockEnd),sort:'record_date,src_line_nbr'}),
 fiscal('avg',{filter:endFilter('avg',month(dates.avg,-59,0),dates.avg),sort:'record_date,src_line_nbr'}),
 fiscal('auc',{filter:endFilter('auc',auctionStart,asof,'auction_date'),sort:'auction_date,cusip'}),
 fiscal('dts',{filter:endFilter('dts',month(dates.dts,-12),dates.dts),sort:'record_date,src_line_nbr'}),
 fetchText(sources.direct).then(JSON.parse),fetchText(sources.yields)
 ]);
 if(!Array.isArray(directRows)||!directRows.length||!yieldCsv.startsWith('observation_date,GS3M,GS6M,GS1,GS2,GS3,GS5,GS7,GS10,GS20,GS30'))throw Error('Unexpected market-data schema');
 return {m1,m3,avg,auc,dts,direct:{url:sources.direct,retrieved:asof,data:directRows},yieldCsv,asof,auctionStart};
}
const bucketYears=[1,3,5,7,10,20], productNames=['Bills短期国库券','Notes中期票据','Bonds长期国债','TIPS通胀保值债','FRN浮息票据'];
const groupBy=(a,fn)=>{const m=new Map();for(const r of a){const k=fn(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}return m};
const round=(x,n=8)=>+x.toFixed(n);
const keyOfAuction=a=>a.date+'|'+a.cusip;
const price=x=>Number.isFinite(x);
function ensure(ok,msg){if(!ok)throw Error(msg)}
function build(p,previous,auctionStart){
 const byDate=groupBy(p.stocks,r=>r.date);
 const stock=p.controls.map(control=>{
  const date=control.date, rows=byDate.get(date), bounds=bucketYears.map(y=>{const d=new Date(date+'T00:00:00Z'); const targetYear=d.getUTCFullYear()+y;return iso(new Date(Date.UTC(targetYear,d.getUTCMonth(),Math.min(d.getUTCDate(),new Date(Date.UTC(targetYear,d.getUTCMonth()+1,0)).getUTCDate()))))});
  const buckets=Array(7).fill(0),counts=Array(7).fill(0),products=Array(5).fill(0),productCounts=Array(5).fill(0);
  let weighted=0;
  for(const r of rows){let b=bounds.findIndex(v=>v>=r.maturity);if(b<0)b=6;
   ensure(price(r.amount)&&r.amount>=0&&r.maturity>date,'Invalid CUSIP row');buckets[b]+=r.amount;counts[b]++;const ix=productNames.indexOf(r.product);ensure(ix>=0,'Unmapped security type');products[ix]+=r.amount;productCounts[ix]++;weighted+=r.amount*(Date.parse(r.maturity)-Date.parse(date))/86400000;}
  ensure(Math.abs(control.stock-control.unmaturedControl)<.01,'MSPD source and CUSIPs disagree '+date);
  return {date,total:round(control.stock),count:rows.length,wam:round(weighted/control.stock/365.25),buckets:buckets.map(x=>round(x)),counts,products:products.map(x=>round(x)),productCounts,control};
 });
 const avg=[...groupBy(p.avg,r=>r.date)].map(([date,rows])=>{
  const get=k=>{const r=rows.find(r=>r.security===k);ensure(r&&Number.isFinite(r.rate),'Missing weighted average '+date);return round(r.rate*100)};
  return {date,all:get('Total Interest-bearing Debt'),marketable:get('Total Marketable'),nonmarketable:get('Total Non-marketable'),detail:rows.map(r=>[r.type,r.security,r.rate===null?null:round(r.rate*100)])}
 });
 const yields=p.yields.map(({date,rates})=>{const values=rates.map(x=>x===null?null:round(x*100));const raw30=values[9];if(date>='2002-03-01'&&date<'2006-02-01')values[9]=null;return {date,rates:values,raw30};});
 const debtHistory=[...groupBy(p.dts,r=>r.date)].map(([date,rows])=>{
  const value=(category,description)=>{const r=rows.find(r=>r.category===category&&(!description||r.description===description));return r?.value};
  const held=value('Debt Held by the Public'),intra=value('Intragovernmental Holdings');
  const exclusions=rows.filter(r=>r.category==='Debt Not Subject to Limit'),inclusions=rows.filter(r=>r.category==='Other Debt Subject to Limit');
  ensure(price(held)&&price(intra)&&exclusions.length&&exclusions.every(r=>price(r.value))&&inclusions.every(r=>price(r.value)),'Incomplete DTS components '+date);
  const gross=round(held+intra,2),subject=round(gross-exclusions.reduce((s,r)=>s+r.value,0)+inclusions.reduce((s,r)=>s+r.value,0),2);
  const reported=value('Statutory Debt Limit'),limit=price(reported)&&reported>0?reported:null;
  return {date,limit,subject,gross,headroom:limit===null?null:round(limit-subject,2),parts:rows.map(r=>[r.category,r.description==='null'?'':r.description,r.value])}
 });
 const debt=debtHistory.at(-1), amap=new Map((previous?.auctions||[]).filter(r=>r.date>=auctionStart&&r.date<=asof).map(r=>[keyOfAuction(r),r]));
 p.auctions.forEach(r=>amap.set(keyOfAuction(r),r));const auctions=Array.from(amap.values()).sort((a,b)=>a.date.localeCompare(b.date)||a.group.localeCompare(b.group));
 const after=a=>a.every((r,i)=>i===0||r.date>a[i-1].date);
 ensure(stock.length===61&&avg.length===61&&[stock,avg,yields,debtHistory].every(after),'Incomplete or unordered time series');
 ensure(yields[0].date==='2000-01-01'&&price(yields.at(-1).rates[7]),'Incomplete monthly yields');
 ensure(p.meta.maxBtcRoundingDiff<=.0051&&auctions.every(r=>price(r.btc)&&r.btc>0),'Auction bid-to-cover reconciliation failed');
 if(previous?.debt){for(const [series,last] of [['debt',debt.date],['stock',stock.at(-1).date],['avg',avg.at(-1).date],['yields',yields.at(-1).date],['auctions',auctions.at(-1).date]])ensure(last>=(series==='debt'?previous.debt.date:previous[series].at(-1).date),'Source regressed: '+series)}
 return {checked:asof,usDate,debt,debtHistory,stock,avg,yields,auctions,auctionStart,productNames};
}
const cacheArg=process.argv.indexOf('--reuse-raw'), seedArg=process.argv.indexOf('--seed-auctions');
let raw;
if(cacheArg>=0){raw=JSON.parse(await fs.readFile(process.argv[cacheArg+1],'utf8'));ensure(raw.asof===asof,'Invalid cache date')}
else {raw=await download();if(process.env.TREASURY_CORE_RAW_CACHE)await fs.writeFile(process.env.TREASURY_CORE_RAW_CACHE,JSON.stringify(raw));}
const p=prepare({...structuredClone(raw),asof:usDate});
let prev;try{prev=JSON.parse(await fs.readFile(path.join(output,'core.json'),'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
if(!prev&&seedArg>=0)prev={auctions:JSON.parse(await fs.readFile(process.argv[seedArg+1],'utf8')).auctions};
const payload=build(p,prev,raw.auctionStart);
const history=JSON.parse(await fs.readFile(new URL('./core-events.json',import.meta.url),'utf8'));
Object.assign(payload,history);
payload.historyReview=payload.debt.limit===null || Math.abs(history.events.at(-1).newLimit-payload.debt.limit)>0.51;
const details=p.stocks.map(r=>[r.date,r.cusip,r.product,r.issue,r.maturity,round(r.amount),r.sourceLine]).reverse();
const rawJson=JSON.stringify(details),hash=createHash('sha256').update(rawJson).digest('hex').slice(0,16);
payload.stockFile='core-stock-'+hash+'.json';
await fs.mkdir(output,{recursive:true});
async function atomic(filename,content){const tmp=filename+'.'+randomUUID()+'.tmp';await fs.writeFile(tmp,content);await fs.rename(tmp,filename)}
await atomic(path.join(output,payload.stockFile),rawJson);
await atomic(path.join(output,'core.json'),JSON.stringify(payload));
console.log('Verified',JSON.stringify({debt:payload.debt,stock:payload.stock.at(-1).date,avg:payload.avg.at(-1).date,yields:payload.yields.at(-1).date,auctions:payload.auctions.at(-1).date,auctionCount:payload.auctions.length,stockRows:details.length,historyReview:payload.historyReview}));
