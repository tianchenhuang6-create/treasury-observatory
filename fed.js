import {reserveBridge} from './reserve-bridge.js';
import {chartPair} from './topic-layout.js';

const measures={
 total:['美联储总资产','#435f86'],
 securities:['持有证券合计','#546e7d'],
 treasuries:['美联储持有美债','#00796a'],
 bills:['短期国库券','#00796a'],
 notesBonds:['中长期国债','#b26b14'],
 mbs:['抵押贷款支持证券（MBS）','#8662a0'],
 agency:['联邦机构债','#516f91'],
 loans:['贷款','#9c5b22'],
 reserves:['存款机构准备金','#366294'],
 tga:['财政部存款（TGA）','#a65f1c'],
 rrp:['逆回购合计','#35738c'],
 rrpForeign:['外国官方及国际机构逆回购','#6765a0'],
 rrpOther:['其他逆回购','#97702b'],
 currency:['联储券净额','#8662a0']
};
const weeks=[1,4,13,52];
const priorDate=(date,n)=>new Date(Date.parse(date)-n*7*86400000).toISOString().slice(0,10);
const diff=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)?Math.round((x-y)*100)/100:null;
const signed=(ui,n)=>n==null?'—':(n>0?'+':n<0?'−':'')+ui.fmt(Math.abs(n));
const byDate=rows=>new Map(rows.map(row=>[row.date,row]));

function summary(ui,rows){
 const current=rows.at(-1),prev=byDate(rows).get(priorDate(current.date,1));
 const group=ui.kpis(['total','treasuries','reserves','tga'].map(key=>({
  label:measures[key][0],value:ui.fmt(current[key]),unit:'亿美元',
  detail:'较上周  '+signed(ui,diff(current[key],prev?.[key]))
 })));
 group.classList.add('fed-metrics');
 return group;
}

// Compare changes on a common time window, retaining a separate value axis for each balance.
function balanceCharts(ui,rows,compact){
 const dates=rows.map(row=>row.date),{el,fmt}=ui;
 const cards=[],wrappers=[el('div','fed-series'),el('div','fed-series')];
 const options=[['treasuries','total','securities','bills','notesBonds','mbs','agency','loans'],
                ['reserves','tga','rrp','rrpForeign','rrpOther','currency']];
 const summaries=[];
 const render=(index,key)=>{
  const [title,color]=measures[key];
  const range=cards[index]?.getDateRange();
  cards[index]?.disposeChart();
  const card=ui.chart({
   title,unit:'亿美元',height:compact?228:262,dates,showLegend:false,initial:'近3年',
   series:[{name:title,color,values:rows.map(row=>row[key])}],
   onRangeChange:window=>{
    cards[1-index].setDateRange(window);
    for(const update of summaries)update(window);
   }
  });
  cards[index]=card;
  if(range)card.setDateRange(range);
  const head=card.querySelector('.chart-head');
  const choice=el('select');
  choice.setAttribute('aria-label',index?'切换负债项目':'切换资产项目');
  for(const field of options[index]){
   choice.add(new Option(measures[field][0],field,false,field===key));
  }
  choice.onchange=()=>{render(index,choice.value);wrappers[index].querySelector('select').focus({preventScroll:true})};
  head.querySelector('h3').classList.add('sr');
  const side=el('span','fed-side',index?'负债':'资产');
  side.style.setProperty('--fed-series',color);
  head.append(side,choice);
  const facts=el('div','fed-window');
  head.after(facts);
  summaries[index]=({start,end})=>{
   const visible=rows.filter(r=>r.date>=start&&r.date<=end);
   const a=visible[0]?.[key],b=visible.at(-1)?.[key];
   facts.replaceChildren(el('span','','期初 '+fmt(a)),el('span','','期末 '+fmt(b)),
                         el('strong','','净变动 '+signed(ui,diff(b,a))));
  };
  summaries[index](card.getDateRange());
  wrappers[index].replaceChildren(card);
 };
 options.forEach(([key],i)=>render(i,key));
 return chartPair(ui,...wrappers);
}

function comparison(ui,rows,bridge){
 const {el,fmt}=ui;
 const index=byDate(rows);
 const card=el('article','card fed-comparison');
 const tools=el('div','fed-choose'),date=el('input'),slider=el('input');
 date.type='date';date.min=rows[0].date;date.max=rows.at(-1).date;
 date.setAttribute('aria-label','观察日，非周三自动取此前最近一期');
 slider.type='range';slider.min='0';slider.max=String(rows.length-1);slider.step='1';
 slider.setAttribute('aria-label','拖动选择周三观察日');
 const latest=el('button','','最新'),prev=el('button','','上周'),next=el('button','','下周');
 for(const button of [prev,next,latest])button.type='button';
 tools.append(el('span','meta','观察日'),date,prev,next,latest);
 const top=el('div','fed-controls');
 top.append(el('h3','','主要项目余额与变化'),tools);
 const timeline=el('div','fed-timeline');
 timeline.append(el('span','meta',date.min),slider,el('span','meta',date.max));
 const host=el('div','fed-table');
 card.append(top,el('p','sub','单位为亿美元。拖动观察日，同步查看下方准备金拆解。非周三取此前最近一期。'),timeline,host);
 let active;
 function show(i){
  const end=rows[i];if(!end)return;
  date.value=end.date;slider.value=String(i);slider.setAttribute('aria-valuetext',end.date);
  if(active===i)return;
  active=i;prev.disabled=i===0;next.disabled=latest.disabled=i===rows.length-1;
  const starts=weeks.map(n=>index.get(priorDate(end.date,n)));
  const keys=Object.keys(measures);
  const table=ui.table({
   title:'美联储资产负债表 '+end.date,
   columns:['项目（亿美元）','余额',...weeks.map(n=>n+' 周变化')],
   rows:keys.map(key=>[measures[key][0],fmt(end[key]),...starts.map(start=>signed(ui,diff(end[key],start?.[key])))]),
   pageSize:keys.length
  });
  table.querySelector('h3').remove();
  const controls=table.querySelector('.table-controls');
  controls.querySelector('input').remove();
  controls.prepend(el('span','meta',end.date+' · 周三余额'));
  table.querySelector('.pager').remove();
  const subitems=['bills','notesBonds','rrpForeign','rrpOther'];
  table.querySelectorAll('tbody tr').forEach((row,j)=>{
   const key=keys[j];
   if(key==='reserves')row.classList.add('fed-split');
   if(subitems.includes(key))row.classList.add('fed-subitem');
   const cells=Array.from(row.cells);
   cells[0].style.setProperty('--fed-series',measures[key][1]);
   for(const cell of cells.slice(2)){
    if(cell.textContent.startsWith('+'))cell.classList.add('fed-positive');
    if(cell.textContent.startsWith('−'))cell.classList.add('fed-negative');
   }
  });
  const offset=host.querySelector('.scroll')?.scrollLeft??0;
  host.replaceChildren(table);
  table.querySelector('.scroll').scrollLeft=offset;
  bridge.setDate(end.date);
 }
 slider.oninput=()=>show(Number(slider.value));
 date.onchange=()=>{
  if(!date.value||!date.reportValidity()){date.value=rows[active].date;return}
  show(rows.findLastIndex(row=>row.date<=date.value));
 };
 latest.onclick=()=>show(rows.length-1);prev.onclick=()=>show(active-1);next.onclick=()=>show(active+1);
 show(rows.length-1);
 card.append(el('p','sub','持有证券包括美债、MBS 和联邦机构债。美债与逆回购的分项缩进列示，中长期国债含通胀保值债及通胀补偿。变动按相隔整周的余额相减，缺失值显示为“—”。'));
 return card;
}

function detailCharts(ui,rows){
 const index=byDate(rows),dates=rows.map(r=>r.date);
 let asset,liability;
 const series=(key,delta=false)=>({
  name:measures[key][0],color:measures[key][1],
  values:rows.map(r=>delta?diff(r[key],index.get(priorDate(r.date,13))?.[key]):r[key])
 });
 asset=ui.chart({title:'美债持仓的 13 周变化',subtitle:'每周与 13 周前比较，正值表示该类持仓增加。',
  dates,unit:'亿美元',initial:'近3年',height:250,series:[series('bills',true),series('notesBonds',true)],
  onRangeChange:r=>liability?.setDateRange(r)});
 liability=ui.chart({title:'财政部存款与逆回购余额',subtitle:'逆回购合计涵盖外国官方、国际机构和其他交易对手。',
  dates,unit:'亿美元',initial:'近3年',height:250,series:[series('tga'),series('rrp')],
  onRangeChange:r=>asset.setDateRange(r)});
 return chartPair(ui,asset,liability);
}

export function renderFedOverview(ui,fed){
 if(!fed?.rows?.length)return ui.note('暂缺美联储周度数据。');
 return ui.stack(ui.el('p','pm-asof','H.4.1 · '+fed.latest+' 周三余额，单位为亿美元。左右图时间区间联动。'),
  summary(ui,fed.rows),balanceCharts(ui,fed.rows,true));
}

export function renderFed(ui,fed){
 if(!fed?.rows?.length)return ui.note('暂缺美联储周度数据。');
 const bridge=reserveBridge(ui,fed);
 const source=ui.el('p','sub');
 source.append(ui.source('美联储 H.4.1 周报','https://www.federalreserve.gov/releases/h41/current/'),
  '　采用周三时点。持债余额会随到期、结算和通胀补偿等因素变化，不能直接推算净买入额。');
 return ui.stack(summary(ui,fed.rows),
  ui.section('资产与负债走势','选择两项余额进行比较。拖动任一图的时间轴，两图同步显示所选区间及净变动。',
    balanceCharts(ui,fed.rows,false)),
  comparison(ui,fed.rows,bridge),bridge,detailCharts(ui,fed.rows),source);
}
