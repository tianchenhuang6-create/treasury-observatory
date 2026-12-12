import {holdingsComparison} from './holdings.js';
import {yieldCurve} from './yield-curve.js';
import {fundingDemandStrip} from './overview-context.js';
import {renderFedOverview} from './fed.js';

const topics=[
 ['yields','收益率曲线','rates','利率与利差'],
 ['attribution','收益率归因','acm','ACM 拆解'],
 ['funding','存量与融资成本','stock','存量与期限'],
 ['supply','债务上限与拍卖','auctions','国债拍卖'],
 ['fed','美联储资产负债表','fed','美联储'],
 ['holdings','外国持仓','foreign','外国持仓']
];
const difference=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a-b:null;

export function renderOverview(ui,{core,acm,tic,fed}){
 const {el,fmt,kpis,chart,stack}=ui;
 const root=el('div','manager-overview');
 const link=(text,hash)=>{const a=el('a','',text);a.href='#'+hash;return a};
 const pair=(left,right)=>{const row=el('div','two');row.append(left,right);return row};
 function signed(value,digits=1){
  if(!Number.isFinite(value))return '—';
  const n=Number(value.toFixed(digits));return (n<0?'−':n>0?'+':'')+fmt(Math.abs(n),digits);
 }
 function line(rows,title,fields,unit,subtitle,options={}){
  return chart({title,subtitle,unit,dates:rows.map(r=>r.date),series:fields.map(([name,read,color])=>({name,color,values:rows.map(read)})),...options});
 }
 function linkedPair(first,second){
  let left,right;
  left=first(range=>right?.setDateRange(range));
  right=second(range=>left.setDateRange(range));
  return pair(left,right);
 }
 const last=acm.rows.at(-1),oneMonth=acm.windows.find(w=>w.id==='1m'),year=acm.windows.find(w=>w.id==='1y');
 const summary=el('section','pm-snapshot'),summaryHeading=el('div','pm-snapshot-head');
 summaryHeading.append(el('h2','','10年期美债定价'),el('span','','日度 · '+last.date));
 const metrics=el('div','pm-quotes');
 for(const [key,label] of [['nominal','名义收益率'],['real','TIPS 实际收益率'],['inflation','通胀补偿'],['tp','ACM 期限溢价']]){
  const card=el('div','pm-quote'+(key==='nominal'?' pm-primary':'')),value=el('div','pm-quote-value');
  value.append(el('strong','',fmt(last[key])),el('span','','%'));
  const change=el('div','pm-change'),delta=oneMonth?.[key];
  change.append(el('span','','近一月'),el('b','',signed(delta)+' 基点'));
  card.append(el('h3','',label),value,change);metrics.append(card);
 }
 summary.append(summaryHeading,metrics);
 if(oneMonth)summary.append(el('p','pm-basis','近一月变动按 '+oneMonth.start+' 至 '+oneMonth.end+' 的共同观察日计算。'));
 const nav=el('nav','pm-topics'),buttons=new Map(),panels=new Map();
 nav.setAttribute('aria-label','切换总览分析主题');
 const container=el('div','pm-panels');
 const stock=core.stock.at(-1),avg=core.avg.at(-1);
 function renderYields(){
  function history(low,high,lo,hi){
   const colors={3:'#087e71',7:'#b56e1c',9:'#825995'};
   return onRangeChange=>line(core.yields,lo+' 年期、'+hi+' 年期收益率与利差',[
    [lo+' 年期',r=>r.rates[low],colors[low]],[hi+' 年期',r=>r.rates[high],colors[high]],
    [hi+' 年−'+lo+' 年',r=>difference(r.rates[high],r.rates[low]),'#435f86']
   ],'% / 百分点','收益率为月均值，期限利差单位为百分点。',{height:250,initial:'近5年',onRangeChange});
  }
  return stack(yieldCurve(ui,core.yields),linkedPair(history(3,7,'2','10'),history(7,9,'10','30')));
 }
 function attribution(){
  if(!year)return ui.note('近期共同观察日不足。');
  const recent=acm.rows.filter(r=>r.date>=year.start&&r.date<=year.end);
  function contributions(title,columns){
   return onRangeChange=>line(recent,title,columns.map(([name,key,color])=>[name,r=>(r[key]-recent[0][key])*100,color]),'基点',
    '相对 '+year.start+' 的累计变动。',{height:270,periods:false,digits:1,onRangeChange});
  }
  const comparison=el('div','pm-attribution');
  for(const [name,total,left,right] of [
   ['市场收益率','nominal',['实际利率','real'],['通胀补偿','inflation']],
   ['ACM 拟合收益率','fit',['预期短端路径','rn'],['期限溢价','tp']]
  ]){
   const box=el('div'),head=el('div','pm-attrib-title');
   head.append(el('b','',name),el('strong','',signed(year[total])+' 基点'));box.append(head);
   box.append(el('p','',left[0]+' '+signed(year[left[1]])+' 基点　'+right[0]+' '+signed(year[right[1]])+' 基点'));
   comparison.append(box);
  }
  return stack(el('p','pm-asof','近一年贡献 · '+year.start+' 至 '+year.end),comparison,
   linkedPair(contributions('市场收益率拆解',[['名义收益率','nominal','#475c75'],['TIPS 实际收益率','real','#087e71'],['通胀补偿','inflation','#ad6b1d']]),
    contributions('ACM 模型拆解',[['拟合收益率','fit','#475c75'],['预期短端路径','rn','#31699c'],['期限溢价','tp','#805893']])));
 }
 function funding(){
  const metrics=kpis([
   {label:'未到期可交易国债余额',value:fmt(stock.total),unit:'亿美元',detail:'月末 · '+stock.date},
   {label:'全部付息债务加权利率',value:fmt(avg.all,3),unit:'%',detail:'月末 · '+avg.date},
   {label:'可交易国债加权剩余期限',value:fmt(stock.wam),unit:'年',detail:'月末 · '+stock.date}
  ]);
  return stack(metrics,pair(
   line(core.avg,'全部付息债务加权利率',[['全部付息债务',r=>r.all]],'%','含可交易及不可交易付息债务。',{digits:3}),
   line(core.stock,'可交易国债加权剩余期限',[['余额加权剩余期限',r=>r.wam]],'年','按未到期可交易国债月末余额加权。')));
 }
 function supply(){
  const debt=core.debt,auctionDate=core.auctions.at(-1).date;
  const metrics=kpis([
   {label:'债务上限剩余空间',value:fmt(debt.headroom),unit:'亿美元',detail:'财政部日报 · '+debt.date},
   {label:'受上限约束的债务',value:fmt(debt.subject),unit:'亿美元',detail:'财政部日报 · '+debt.date},
   {label:'法定债务上限',value:fmt(debt.limit),unit:'亿美元',detail:'财政部日报 · '+debt.date}
  ]);
  return stack(metrics,pair(line(core.debtHistory,'距法定上限的剩余空间',[['剩余空间',r=>r.headroom]],'亿美元','法定上限减去受上限约束的债务。'),
   ui.table({title:'最新一日拍卖结果',subtitle:auctionDate,columns:['品种','投标倍数','发行额（亿美元）'],
    rows:core.auctions.filter(r=>r.date===auctionDate).map(r=>[r.group,fmt(r.btc)+' 倍',fmt(r.offer)])})));
 }
 function holdings(){
  return stack(kpis([
   {label:'外国持有美债',value:fmt(tic.overview.total),unit:'亿美元',detail:'TIC 月末 · '+tic.latest},
   {label:'较上月持仓变化',value:signed(tic.overview.change1m,2),unit:'亿美元',detail:'TIC 月末余额之差 · '+tic.latest},
   {label:'前十持有地占比',value:fmt(tic.overview.top10Share),unit:'%',detail:'占全部外国持仓 · '+tic.latest}
  ]),holdingsComparison(ui,tic));
 }
 const factories={yields:renderYields,attribution,funding,supply,fed:()=>renderFedOverview(ui,fed),holdings};
 for(const [id,name,route,detail] of topics){
  const jump=link(name,'overview/'+id),panel=el('section','overview-section pm-topic-panel'),head=el('div','pm-topic-head');
  const short={funding:'存量与成本',supply:'上限与拍卖',fed:'美联储'}[id];
  if(short){
   jump.setAttribute('aria-label',name);
   jump.replaceChildren(el('span','pm-long-name',name),el('span','pm-short-name',short));
  }
  jump.setAttribute('aria-controls','overview/'+id);buttons.set(id,jump);nav.append(jump);
  panel.id='overview/'+id;panel.tabIndex=-1;panel.hidden=true;panel.setAttribute('aria-label',name);
  const links=el('div','pm-detail-links');
  if(id==='supply')links.append(link('债务上限专题','debt'));
  links.append(link(detail+'专题',route));head.append(el('h2',id==='yields'?'sr':'',name),links);
  panel.append(head);panels.set(id,panel);container.append(panel);
 }
 function selectTopic(requested){
  const key=panels.has(requested)?requested:'yields';
  for(const [id,panel] of panels){
   panel.hidden=id!==key;
   if(id===key){
    buttons.get(id).setAttribute('aria-current','true');
    if(panel.children.length===1){
     panel.append(factories[key]());
     const curveSubtitle=key==='yields'&&panel.querySelector('.pm-curve-head .sub');
     if(curveSubtitle){
      const head=panel.firstElementChild;
      curveSubtitle.append('　',head.querySelector('a'));
      head.hidden=true;
     }
    }
   }else buttons.get(id).removeAttribute('aria-current');
  }
  requestAnimationFrame(()=>{
   if(!nav.isConnected)return;
   const item=buttons.get(key).getBoundingClientRect(),bounds=nav.getBoundingClientRect();
   if(item.left<bounds.left)nav.scrollLeft+=item.left-bounds.left;
   else if(item.right>bounds.right)nav.scrollLeft+=item.right-bounds.right;
  });
 }
 root.selectOverviewSection=selectTopic;
 root.append(summary,fundingDemandStrip(ui,core,tic,fed),nav,container);selectTopic(location.hash.split('/')[1]);return root;
}

