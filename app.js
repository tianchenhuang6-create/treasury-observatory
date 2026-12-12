import * as ui from './ui.js';
import {renderOverview} from './overview.js';
const {el,stack,note}=ui;
const views={
 overview:['投研总览','美国国债投研看板'],
 rates:['利率与利差','收益率与付息成本','市场定价'],
 acm:['ACM 拆解','十年期收益率拆解','市场定价'],
 stock:['存量与期限','国债存量与期限结构','供给与融资'],
 debt:['债务上限','债务上限与历次调整','供给与融资'],
 auctions:['国债拍卖','国债拍卖需求','供给与融资'],
 fed:['美联储资产负债表','美联储资产负债表','持仓与流动性'],
 foreign:['外国持仓','外国投资者持仓','持仓与流动性'],
 sources:['数据与口径','数据来源与更新记录']
};
const main=document.querySelector('#main'),nav=document.querySelector('#nav');let data,sequence=0;
function link(label,view){const a=el('a','',label);a.href='#'+view;return a}
nav.append(link(views.overview[0],'overview'));
for(const group of ['市场定价','供给与融资','持仓与流动性']){
 const section=el('div','nav-group');
 section.append(el('span','nav-caption',group));
 for(const [key,[label,,category]] of Object.entries(views))if(category===group)section.append(link(label,key));
 nav.append(section);
}
const menu=document.querySelector('.nav-trigger'),rail=document.querySelector('.workspace-rail');
function toggleMenu(open){menu.setAttribute('aria-expanded',String(open));rail.classList.toggle('menu-open',open)}
menu.onclick=()=>toggleMenu(menu.getAttribute('aria-expanded')!=='true');
rail.addEventListener('click',e=>{
 const target=e.target.closest('a');if(!target)return;
 toggleMenu(false);if(location.hash===target.hash)window.scrollTo(0,0);
});
document.addEventListener('pointerdown',e=>{if(rail.classList.contains('menu-open')&&!rail.contains(e.target))toggleMenu(false)});
document.addEventListener('focusin',e=>{if(rail.classList.contains('menu-open')&&!rail.contains(e.target))toggleMenu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&rail.classList.contains('menu-open')){toggleMenu(false);menu.focus()}});
matchMedia('(min-width:1024px)').addEventListener('change',()=>toggleMenu(false));
document.querySelector('.skip-link').onclick=e=>{e.preventDefault();main.focus();main.scrollIntoView()};
const month=d=>d?.slice(0,7)||'—';

function pageJump(){
 const select=el('select','page-jump');select.setAttribute('aria-label','跳至本页图表或明细');
 const prompt=new Option('跳至图表或明细','');select.add(prompt);
 let targets=[];
 function refresh(){
  targets=[...main.querySelectorAll('h2,h3,details > summary')].filter(n=>n.getClientRects().length);
  const options=targets.map((n,i)=>new Option(n.textContent.trim(),String(i)));
  select.replaceChildren(prompt,...options);select.value='';
 }
 select.onfocus=refresh;select.onpointerdown=refresh;
 select.onchange=()=>{
  if(select.value==='')return;
  const target=targets[Number(select.value)];
  if(target?.isConnected){
   if(target.tagName==='SUMMARY')target.parentElement.open=true;
   target.tabIndex=-1;target.scrollIntoView({block:'start'});target.focus({preventScroll:true});
  }
  select.value='';
 };
 return select;
}
function header(v){
 const [,title,group]=views[v],head=el('header','head'),name=el('div','page-name');
 if(group)name.append(el('span','page-group',group));
 name.append(el('h1','',title));
 const {core,acm,tic}=data;
 const periods={
  overview:'最近核对  '+data.checked, sources:'最近核对  '+data.checked,
  rates:'月均曲线 '+month(sDate(core.yields))+'　·　付息成本 '+month(sDate(core.avg)),
  acm:'共同观察日  '+acm.latest, stock:'月末观察  '+sDate(core.stock),
  debt:'国库日报  '+core.debt.date, auctions:'最近拍卖  '+sDate(core.auctions),
  fed:'H.4.1 · 周三余额  '+data.fed.latest, foreign:'TIC 持仓月末  '+tic.latest
 };
 const tools=el('div','page-actions');tools.append(el('span','page-period',periods[v]));
 if(v!=='overview'&&v!=='sources')tools.append(pageJump());
 head.append(name,tools);return head;
}
function sources(){const {core:c,acm:a,tic:t}=data;const entries=[
 ['长期收益率与利差',month(sDate(c.yields)),'2000 年以来的月均收益率。利率用 % 表示，1 个百分点等于 100 个基点。','FRED','https://fred.stlouisfed.org/series/GS10'],
 ['ACM 与市场利率',a.latest,'模型与市场利率取共同交易日。ACM 模型贡献与市场实际利率分解分别核对加总。','纽约联储','https://www.newyorkfed.org/research/data_indicators/term-premia-tabs'],
 ['存量与剩余期限',sDate(c.stock),'月末未到期可交易国债按剩余期限分组，金额为亿美元。','MSPD','https://fiscaldata.treasury.gov/datasets/monthly-statement-public-debt/'],
 ['全部付息债务利率',sDate(c.avg),'财政部公布的月末余额加权年利率，保留三位小数。','财政部平均利率','https://fiscaldata.treasury.gov/datasets/average-interest-rates-treasury-securities/'],
 ['债务上限与剩余空间',c.debt.date,'每日更新。以法定上限减受上限约束债务，财政部暂停适用上限时单列状态。','财政部日报','https://fiscaldata.treasury.gov/datasets/daily-treasury-statement/'],
 ['债务上限立法',c.events.at(-1).actual,'调整金额及间隔按历史事件顺序计算。暂停适用、恢复和定额上调按事件类型区分。','债务上限','https://home.treasury.gov/policy-issues/financial-markets-financial-institutions-and-fiscal-service/debt-limit'],
 ['拍卖需求',sDate(c.auctions),'采用有结果的拍卖，投标与获配总额分别扣除 SOMA 后计算投标倍数。月度比较使用完整月份。','TreasuryDirect','https://www.treasurydirect.gov/auctions/announcements-data-results/'],
 ['美联储资产负债表',data.fed.latest,'采用 H.4.1 周三时点余额，原表百万美元除以 100 折算为亿美元。每周随官方披露更新。','美联储 H.4.1','https://www.federalreserve.gov/releases/h41/current/'],
 ['外国持仓',t.latest,'TIC 按报告持有地统计。历史数据随财政部修订，观察月份及核对日期分别列示。','财政部 TIC','https://home.treasury.gov/data/treasury-international-capital-tic-system']];
 const panel=el('section','card source-catalog');panel.append(el('h2','','各序列的最新观察期'));
 for(const [label,date,desc,name,url] of entries){
  const row=el('div','source-row'),id=el('div','source-series');
  id.append(el('strong','',label),el('time','',date));
  row.append(id,el('p','sub',desc),ui.source(name,url));panel.append(row);
 }
 const dates=el('section','card source-history');dates.append(el('h2','','最近一次核对'));
 const log=el('dl','check-dates');
 for(const [n,d] of [['财政部数据与月均收益率',c.checked],['美联储 H.4.1',shanghaiDate(data.fed.checkedAt)],['外国持仓',shanghaiDate(t.checkedAt)],['ACM 日度拆解',shanghaiDate(a.retrievedAt)]]){
  const item=el('div');item.append(el('dt','',n),el('dd','',d+'（北京时间）'));log.append(item);
 }
 dates.append(log);
 if (location.protocol === 'file:') {
  dates.append(ui.source('打开在线版查看最新数据', 'https://tianchenhuang6-create.github.io/treasury-observatory/'));
 } else {
  const button = el('button', '', '重新读取网站最新数据');
  button.onclick = async () => {
   button.disabled = true;
   try {
    await loadData();
    await render();
   } catch {
    button.disabled = false;
    button.textContent = '读取失败，点击重试';
   }
  };
  dates.append(button);
 }
 return stack(panel,dates,note('近一年和近五年以相应序列的最新有效观察日为终点。日期选择、前十排名和图表均随数据更新。未公布或缺失的观察值保留为空。'))}
function sDate(rows){return rows.at(-1).date}
async function loadData() {
  const snapshot = document.getElementById('treasury-snapshot');
  if (!data && snapshot) {
    const initial = JSON.parse(snapshot.textContent);
    snapshot.remove();
    return setData(initial.core, initial.acm, initial.tic, initial.fed);
  }
  async function read(name) {
    const url = new URL('./data/' + name + '.json', document.baseURI);
    const response = await fetch(url, {cache:'no-store', signal: AbortSignal.timeout(20000)});
    if (!response.ok) throw Error('读取数据失败');
    return response.json();
  }
  const [core, acm, tic, fed] = await Promise.all(['core', 'acm', 'tic', 'fed'].map(read));
  setData(core, acm, tic, fed);
}
function shanghaiDate(time){return new Date(time).toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'})}
function setData(core, acm, tic, fed) {
  const checked = [core.checked, shanghaiDate(acm.retrievedAt), shanghaiDate(tic.checkedAt), shanghaiDate(fed.checkedAt)].sort().at(-1);
  data = {core, acm, tic, fed, checked};
}
let activeView, shownData;
function goToSection(view,key){
 if(view==='overview')main.querySelector('.manager-overview')?.selectOverviewSection?.(key);
 const target=key&&document.getElementById(view+'/'+key);
 if(target){target.scrollIntoView({block:'start'});target.focus({preventScroll:true})}
 else window.scrollTo(0,0);
}
async function render(){
 const seq=++sequence;
 const [route,sectionKey]=location.hash.slice(1).split('/');
 const v=Object.prototype.hasOwnProperty.call(views,route)?route:'overview';
 document.title=views[v][1]+' · 美国国债观察';
 toggleMenu(false);
 for(const a of [...nav.querySelectorAll('a'),document.querySelector('.source-nav')]){
  if(a.hash==='#'+v)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
 }
 if(activeView!==v||shownData!==data){
  let content;
  if(v==='overview') content=renderOverview(ui,data);
  else if(v==='sources') content=sources();
  else if(v==='acm') content=await (await import('./acm.js')).renderAcm(v,ui,data.acm);
  else if(v==='fed') content=(await import('./fed.js')).renderFed(ui,data.fed);
  else if(v==='foreign') content=await (await import('./tic.js')).renderTic(v,ui,data.tic);
  else content=await (await import('./core.js')).renderCore(v,ui,data.core);
  if(seq!==sequence){content.querySelectorAll('.chart-card').forEach(c=>c.disposeChart?.());return}
  main.querySelectorAll('.chart-card').forEach(c=>c.disposeChart?.());
  main.replaceChildren(header(v),content);
  activeView=v;shownData=data;
 }
 goToSection(v,sectionKey);
}
function fail(){const p=el('div','msg-error','当前页面读取失败。'),b=el('button','','重新加载');b.onclick=()=>location.reload();p.append(' ',b);main.replaceChildren(p)}
window.addEventListener('hashchange',()=>{if(data)render().catch(e=>{console.error(e);fail()})});loadData().then(render).catch(e=>{console.error(e);fail()});
