import {stockCounts} from './stock-counts.js';
import {yieldCurve} from './yield-curve.js';
import {chartPair,disclosure} from './topic-layout.js';
const money='亿美元',basis='基点',percent='%',ratio='倍';
const buckets=['≤1年','1–3年','3–5年','5–7年','7–10年','10–20年','>20年'];
const bucketColors=['#297e75','#e4a047','#486ca4','#d47a65','#826498','#68aebc','#89994f'];
const tenors=['3个月','6个月','1年','2年','3年','5年','7年','10年','20年','30年'];
const pages={
 debt:'https://fiscaldata.treasury.gov/datasets/daily-treasury-statement/',
 stock:'https://fiscaldata.treasury.gov/datasets/monthly-statement-public-debt/',
 avg:'https://fiscaldata.treasury.gov/datasets/average-interest-rates-treasury-securities/',
 rates:'https://www.federalreserve.gov/releases/h15/',
 auctions:'https://www.treasurydirect.gov/auctions/auction-query/'
};
const reverse=a=>a.slice().reverse();
const day=86400000;
const average=a=>a.length?a.reduce((s,r)=>s+r.btc,0)/a.length:null;
const diff=(a,b,factor=1)=>Number.isFinite(a)&&Number.isFinite(b)?(a-b)*factor:null;
const signed=(fmt,n,digits=2)=>Number.isFinite(n)?(n>0?'+':'')+fmt(n,digits):'—';
const month=d=>d.slice(0,7);
function line(ui,title,subtitle,unit,rows,lines,extra={}){
 return ui.chart({title,subtitle,unit,dates:rows.map(r=>r.date),series:lines.map(([name,fn,color])=>({name,color,values:rows.map(fn)})),...extra});
}
function debtView(ui,d){
 const k=d.debt,prior=d.debtHistory.at(-2),fmt=ui.fmt;
 const history=d.events.map((r,i)=>{const prior=i?d.events[i-1]:{actual:'1997-08-05',newLimit:59500};return {r,change:r.newLimit-prior.newLimit,prior:prior.newLimit,interval:(Date.parse(r.actual)-Date.parse(prior.actual))/day}});
 return ui.stack(ui.kpis([
 {label:'距法定上限',value:fmt(k.headroom),unit:money,detail:k.limit===null?'上限处于暂停或缺报期':k.date+' · 较前一报告日 '+signed(fmt,diff(k.headroom,prior?.headroom))+' 亿美元'},
 {label:'受上限约束债务',value:fmt(k.subject),unit:money,detail:k.limit>0&&Number.isFinite(k.subject)?'已使用法定上限的 '+fmt(100*k.subject/k.limit)+'%':k.date},
 {label:'法定债务上限',value:fmt(k.limit),unit:money,detail:k.date},
 {label:'联邦债务总额',value:fmt(k.gross),unit:money,detail:'公众持有与政府内部持有之和'}
 ]),line(ui,'债务上限剩余空间','按财政部营业日日终余额计算。法定上限缺报或暂停期间留空。',money,d.debtHistory,[['剩余空间',r=>r.headroom]]),
 ui.table({title:'历次债务上限调整',subtitle:'2000 年以来，金额按亿美元取整。间隔按实际生效日计算，2002 年首次调整的比较基准为 1997-08-05。',columns:['实际生效日','增加额（亿美元）','距前次（天）','调整后上限（亿美元）','调整方式','调整前上限（亿美元）','法律签署日','法律','暂停期或备注','经济阶段'],rows:reverse(history).map(({r,prior,change,interval})=>[r.actual,fmt(change,0),interval,fmt(r.newLimit,0),r.method,fmt(prior,0),r.lawDate,r.law,r.suspension,r.stage])}),
 d.historyReview?ui.note('最新财政部日表已显示上限状态变动。历史事件表目前核实至 '+d.events.at(-1).actual+'，新增立法日期、额度与来源待核实。'):null,
 ui.source('财政部每日国库报表',pages.debt));
}
function stockView(ui,d){
 const data=d.stock,k=data.at(-1),prev=data.at(-2),year=data.at(-13),first=data[0],fmt=ui.fmt;
 function comparisons(labels,field,countField){return labels.map((label,i)=>[label,fmt(k[field][i]),fmt(k[field][i]/k.total*100,2),fmt(k[field][i]-prev[field][i]),fmt(k[field][i]-year[field][i]),fmt(k[field][i]-first[field][i]),k[countField][i],k[countField][i]-prev[countField][i],k[countField][i]-year[countField][i],k[countField][i]-first[countField][i]])}
 const cols=['分组','余额（亿美元）','占比（%）','环比（亿美元）','同比（亿美元）','五年变化（亿美元）','券数（只）','券数环比（只）','券数同比（只）','券数五年变化（只）'];
 return ui.stack(ui.kpis([
 {label:'未到期可交易国债',value:fmt(k.total),unit:money,detail:k.date+' · 环比 '+signed(fmt,diff(k.total,prev?.total))+' 亿美元'},
 {label:'一年内到期占比',value:fmt(k.buckets[0]/k.total*100,1),unit:percent,detail:'占当月可交易国债余额'},
 {label:'加权剩余期限',value:fmt(k.wam),unit:'年',detail:'可交易国债 · 环比 '+signed(fmt,diff(k.wam,prev?.wam))+' 年'},
 {label:'存量券数',value:fmt(k.count,0),unit:'只',detail:'按 CUSIP 去重 · 环比 '+signed(fmt,diff(k.count,prev?.count),0)+' 只'}]),
 line(ui,'按剩余期限划分的余额','色带厚度表示各期限余额。横向移动查看当月各期限占比，点选可固定月份。点击图例可显示或隐藏期限。',money,data,buckets.map((x,i)=>[x,r=>r.buckets[i],bucketColors[i]]),{stacked:true,height:370,maturityTotals:data.map(r=>r.total)}),
 line(ui,'可交易国债加权剩余期限','逐券月末余额加权，实际剩余天数除以 365.25。','年',data,[['加权剩余期限',r=>r.wam]]),
 stockCounts(ui,d,buckets),
 ui.table({title:'各剩余期限的余额与数量变化',subtitle:k.date+' · 五年基准 '+first.date+'。分组包含右侧端点，数量按不同 CUSIP 统计。',columns:cols,rows:comparisons(buckets,'buckets','counts')}),
 ui.table({title:'按券种比较余额与数量',subtitle:'TIPS 本金含通胀调整。范围覆盖未到期的可交易国债。',columns:cols,rows:comparisons(d.productNames,'products','productCounts')}),
 disclosure(ui,'月末存量核对 · 财政部报表与逐券汇总',()=>ui.table({title:'月末存量核对',subtitle:'财政部 MSPD 表 I 与表 III。可交易总额另含联邦融资银行债券与部分到期未兑付债务。',columns:['月末','联邦债务（亿美元）','公众持有（亿美元）','政府内部（亿美元）','可交易总额（亿美元）','不可交易总额（亿美元）','未到期可交易（亿美元）','表III与逐券差额（亿美元）','券数（只）','加权期限（年）'],rows:reverse(data).map(r=>[r.date,...[r.control.total,r.control.public,r.control.intragov,r.control.marketable,r.control.nonmarketable,r.total,r.control.unmaturedControl-r.total].map(x=>fmt(x)),r.count,fmt(r.wam)])})),
 ui.source('财政部月度公共债务报表',pages.stock));
}
function rateView(ui,d){
 const data=d.yields,a=d.avg,k=data.at(-1),cost=a.at(-1),fmt=ui.fmt;
 const monthFrom=(date,offset)=>{const t=new Date(date+'T00:00:00Z');return new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+offset,1)).toISOString().slice(0,7)};
 const get=(arr,off)=>arr.find(r=>month(r.date)===monthFrom(arr.at(-1).date,off));
 const refs=[-1,-12,-60].map(v=>get(data,v)),arefs=[-1,-12,-60].map(v=>get(a,v));
 const spread=(r,lo,hi)=>diff(r.rates[hi],r.rates[lo]);
 const tenorColors={3:'#087e71',7:'#b97821',9:'#89559e'};
 const curve=(low,high)=>line(ui,tenors[low]+'期、'+tenors[high]+'期收益率及期限利差','2000 年以来。收益率单位为 %，期限利差单位为百分点。','% / 百分点',data,[[tenors[low]+'期',r=>r.rates[low],tenorColors[low]],[tenors[high]+'期',r=>r.rates[high],tenorColors[high]],[tenors[high]+' − '+tenors[low],r=>spread(r,low,high),'#435f86']]);
 const highlights=[3,7,9].map(i=>({
  label:tenors[i]+'期月均收益率',value:fmt(k.rates[i]),unit:percent,
  detail:month(k.date)+' · 环比 '+signed(fmt,diff(k.rates[i],refs[0]?.rates[i],100),0)+' 基点'
 }));
 highlights.push({label:'全部付息债务平均利率',value:fmt(cost.all,3),unit:percent,detail:cost.date+' · 环比 '+signed(fmt,diff(cost.all,arefs[0]?.all,100),1)+' 基点'});
 return ui.stack(ui.kpis(highlights),yieldCurve(ui,data),
 chartPair(ui,curve(3,7),curve(7,9)),
 ui.table({title:'收益率曲线与期限利差变化',subtitle:'交易日固定期限收益率的月均值。利率水平按 %、利差水平按百分点列示，变化均按基点。',columns:['期限或利差','本期 '+month(k.date),'上月 '+(refs[0]?month(refs[0].date):'—'),'环比（基点）','同比（基点）','五年变化（基点）'],rows:[...tenors.map((x,i)=>[x,r=>r.rates[i]]),['10年 − 2年',r=>spread(r,3,7)],['30年 − 10年',r=>spread(r,7,9)]].map(([name,fn])=>[name,fmt(fn(k)),fmt(refs[0]&&fn(refs[0])),...refs.map(r=>fmt(r?diff(fn(k),fn(r),100):null,0))])}),
 line(ui,'全部付息债务加权利率','财政部月末存量口径，分别展示全部付息债务、可交易和不可交易债务的平均利率。',percent,a,[['全部付息债务',r=>r.all],['可交易债务',r=>r.marketable],['不可交易债务',r=>r.nonmarketable]],{digits:3}),
 ui.table({title:'存量债务各类别平均利率',subtitle:'财政部公布值，涵盖短期国库券、中期票据、长期债券、TIPS、FRN 及不可交易债务。',columns:['类别','总类','当前利率（%）','环比（基点）','同比（基点）','五年变化（基点）'],rows:cost.detail.map(([type,s,v])=>[s,type,fmt(v,3),...arefs.map(r=>fmt(diff(v,r?.detail.find(q=>q[1]===s)?.[2],100),1))])}),
 disclosure(ui,'月度收益率源数据 · 2000 年以来',()=>ui.table({title:'月度收益率源数据',subtitle:'单位为 %。30 年期停发期间（2002-03 至 2006-01）的完整月份留空，原下载值另列。',columns:['月份',...tenors,'30年原下载值'],rows:reverse(data).map(r=>[month(r.date),...r.rates.map(x=>fmt(x)),fmt(r.raw30)])})),
 disclosure(ui,'月末平均利率源数据 · 按债务类别',()=>ui.table({title:'月末平均利率源数据',columns:['月末','总类','细分类别','平均利率（%）'],rows:reverse(a).flatMap(r=>r.detail.map(([type,s,v])=>[r.date,type,s,fmt(v,3)]))})),
 ui.source('美联储 H.15 市场利率',pages.rates),ui.source('财政部存量债务平均利率',pages.avg));
}
function auctionView(ui,d){
 const data=d.auctions,fmt=ui.fmt,current=data.at(-1).date;
 const lastClosed=month(d.usDate||d.checked),closed=data.filter(r=>month(r.date)<lastClosed);
 const groups=Array.from(new Set(data.map(r=>r.group))),byGroup=new Map(groups.map(g=>[g,data.filter(r=>r.group===g)]));
 const byMonth=new Map();for(const r of closed){const m=month(r.date);if(!byMonth.has(m))byMonth.set(m,new Map());const groups=byMonth.get(m);if(!groups.has(r.group))groups.set(r.group,[]);groups.get(r.group).push(r)}
 const months=[...byMonth].map(([m,values])=>({date:m+'-01',values}));
 const trend=(t,gs)=>line(ui,t,'同期限逐场倍数的算术均值，仅纳入已结束月份。',ratio,months,gs.map(g=>[g,r=>average(r.values.get(g)||[])]));
 const years=[...new Set(closed.map(r=>r.date.slice(0,4)))];
 const selected=ui.el('select'),detail=ui.el('div','auction-selected');selected.setAttribute('aria-label','选择拍卖期限');for(const g of groups){const o=ui.el('option','',g);o.value=g;selected.append(o)}selected.value=groups.includes('名义国债 10年')?'名义国债 10年':groups[0];
 const choice=ui.el('label','topic-choice','拍卖期限');
 choice.append(selected);
 function change(){
  const group=selected.value,list=byGroup.get(group),last=list.at(-1),previous=list.at(-2);
  const historical=list.filter(r=>month(r.date)<lastClosed);
  detail.querySelectorAll('.chart-card').forEach(c=>c.disposeChart?.());
  detail.replaceChildren(ui.kpis([
   {label:'最新投标倍数',value:fmt(last.btc),unit:ratio,detail:group+' · '+last.date},
   {label:'较前次变化',value:signed(fmt,diff(last.btc,previous?.btc)),unit:ratio,detail:previous?previous.date+' · '+fmt(previous.btc)+' 倍':'—'},
   {label:'近五年平均倍数',value:fmt(average(historical)),unit:ratio,detail:'完整月份 · '+historical.length+' 场'},
   {label:'本次计划发行额',value:fmt(last.offer),unit:money,detail:last.cusip}
  ]),line(ui,'逐场拍卖倍数 · '+group,'按拍卖日展示，同期限比较。',ratio,list,[['投标倍数',r=>r.btc]],{initial:'近1年'}));
 }
 selected.onchange=change;change();
 const summary=groups.map(g=>{const a=byGroup.get(g),latest=a.at(-1),prior=a.at(-2),hist=a.filter(r=>month(r.date)<lastClosed),recentMonths=new Set(months.slice(-12).map(r=>month(r.date)));return [g,latest.date,fmt(latest.btc),fmt(prior?.btc),fmt(diff(latest.btc,prior?.btc)),fmt(average(hist)),hist.length,hist.filter(r=>recentMonths.has(month(r.date))).length,fmt(latest.offer),fmt(latest.indirect/latest.comp*100,1),fmt(latest.rate,3),latest.rateType]});
 return ui.stack(ui.section('按期限追踪拍卖需求','所有期限最新拍卖日 '+current+'。选择期限可查看最近一场及其历史水平。',choice,detail),
 chartPair(ui,trend('附息国债投标倍数（月均）',['名义国债 2年','名义国债 5年','名义国债 10年','名义国债 30年']),trend('短期国库券投标倍数（月均）',['Bills 4周','Bills 13周','Bills 26周','Bills 52周'])),
 ui.table({title:'各期限最近拍卖与五年均值',subtitle:'同期限逐场比较。近五年均值的月份范围为 '+month(months[0].date)+' 至 '+month(months.at(-1).date)+'。',columns:['期限组','最近拍卖日','最近倍数','前次倍数','较前次变化','五年均值（倍）','五年场数','近12个完整月场数','计划发行额（亿美元）','间接获配占比（%）','中标利率或利差（%）','利率口径'],rows:summary}),
 disclosure(ui,'分年度平均拍卖倍数与场数',()=>ui.table({title:'分年度平均拍卖倍数',subtitle:'每格为均值与场数。首尾年度仅覆盖查询区间内已结束的月份。',columns:['期限组',...years],rows:groups.map(g=>[g,...years.map(y=>{const a=byGroup.get(g).filter(r=>r.date.startsWith(y)&&month(r.date)<lastClosed);return a.length?fmt(average(a))+' 倍 · '+a.length+' 场':'—'})])})),
 ui.source('财政部拍卖查询',pages.auctions));
}
export function renderCore(view,ui,data){const handlers={debt:debtView,stock:stockView,rates:rateView,auctions:auctionView};return handlers[view](ui,data)}
