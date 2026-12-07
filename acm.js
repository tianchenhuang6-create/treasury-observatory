import {chartPair,disclosure} from './topic-layout.js';
const model = [
  {key:'fit', name:'ACM 拟合收益率', color:'#525e6b'},
  {key:'rn', name:'名义短端路径', color:'#31699c'},
  {key:'tp', name:'期限溢价', color:'#89559e'}
];
const market = [
  {key:'nominal', name:'市场名义收益率', color:'#525e6b'},
  {key:'real', name:'TIPS 实际收益率', color:'#087e71'},
  {key:'inflation', name:'通胀补偿', color:'#ab6a1a'}
];

function slices(rows, prefixLength) {
  const lastPerPeriod = new Map();
  for (const r of rows) lastPerPeriod.set(r.date.slice(0,prefixLength), r);
  let start = rows[0];
  const segments = [];
  for (const [label, end] of lastPerPeriod) {
    if (end.date > start.date) segments.push({label,start,end});
    start = end;
  }
  return segments;
}

export function renderAcm(view, ui, data) {
  const {el,stack,section,kpis,chart,table,note,source,fmt} = ui;
  const {rows,windows,latest,sourceLatest} = data;
  const last = rows.at(-1), win = Object.fromEntries(windows.map(w=>[w.id,w]));
  const year = rows.filter(r=>r.date>=win['1y'].start);
  const five = rows.filter(r=>r.date>=win['5y'].start);
  const bp = (end,start,key) => 100*(end[key]-start[key]);
  const signed = (v,d=1) => (v>0?'+':'')+fmt(v,d);
  const share = (part,total) => Math.abs(total)<1?'—':fmt(100*part/total,1)+'%';
  const dates = rr => rr.map(r=>r.date);
  function plot(title, rr, fields, cumulative, height=340, base=rr[0]) {
    return chart({title, subtitle:cumulative
      ? `以 ${base.date} 为 0 bp。拖动时间轴可缩放，累计贡献始终以该日为基准。`
      : `${rr[0].date} 至 ${rr.at(-1).date} · 按实际观察日连线`,
      unit:cumulative?'bp':'%',dates:dates(rr),height,digits:cumulative?1:3,
      series:fields.map(({key,name,color})=>({name,color,values:rr.map(r=>cumulative?bp(r,base,key):r[key])}))});
  }
  function intervalTable(rr, monthly) {
    return table({title:monthly?'近一年逐月贡献':'近五年分年贡献',subtitle:'相邻端点的变化可以加总。日历期首尾按表内实际日期计算，首末段可能只覆盖部分月份或年份。',
      columns:['期间','共同起点','共同终点','短端路径（bp）','期限溢价（bp）','拟合变动（bp）'],
      rows:slices(rr,monthly?7:4).map(({label,start,end})=>[label,start.date,end.date,...['rn','tp','fit'].map(k=>signed(bp(end,start,k)))]),
      pageSize:14});
  }
  function windowTable(isMarket) {
    return table({title:isMarket?'各窗口的实际利率与通胀补偿贡献':'各窗口的短端路径与期限溢价贡献',
      subtitle:'各行采用同一终点。窗口相互重叠。净变动绝对值低于 1 bp 时占比留空，反向抵消时占比可为负数或超过 100%。',
      columns:['窗口','共同起点','共同终点',...(isMarket?['名义变动（bp）','实际贡献（bp）','通胀贡献（bp）','实际占净变动']:['拟合变动（bp）','短端路径（bp）','期限溢价（bp）','溢价占净变动'])],
      rows:windows.map(w=>[w.name,w.start,w.end,...(isMarket?[w.nominal,w.real,w.inflation]:[w.fit,w.rn,w.tp]).map(v=>signed(v)),
        isMarket?share(w.real,w.nominal):share(w.tp,w.fit)])});
  }
  function levelTable(rr) {
    return table({title:'期初、期末与区间极值',subtitle:'极值日期列显示区间内首次出现该数值的共同观察日。',
      columns:['ACM 指标','期初（%）','期末（%）','净变动（bp）','最低（%）','最低日期','最高（%）','最高日期'],
      rows:model.map(({key,name})=>{
        const min=rr.reduce((a,b)=>a[key]<=b[key]?a:b), max=rr.reduce((a,b)=>a[key]>=b[key]?a:b);
        return [name,fmt(rr[0][key],3),fmt(last[key],3),signed(bp(last,rr[0],key)),fmt(min[key],3),min.date,fmt(max[key],3),max.date];
      })});
  }
  function dailyTable(rr) {
    return table({title:'日度水平与累计贡献明细',subtitle:'水平单位为 %，累计贡献相对当前分析窗口的起点。最新日期在前。',
      columns:['观察日期',...model.map(f=>f.name+'（%）'),...model.map(f=>f.name+'累计（bp）')],
      rows:rr.slice().reverse().map(r=>[r.date,...model.map(f=>fmt(r[f.key],5)),...model.map(f=>signed(bp(r,rr[0],f.key),2))])});
  }
  function attributionCard(w,fields,byModel){
    const [total,...parts]=fields,card=el('article','card attribution-card');
    const header=el('div','attribution-head');
    header.append(el('h3','',byModel?'ACM 模型拆解':'TIPS 市场拆解'),el('span','meta',w.start+' 至 '+w.end));
    const headline=el('div','attribution-total');
    headline.append(el('span','',total.name+'变动'),el('strong','',signed(w[total.key])),el('span','meta','bp'));
    const list=el('dl','attribution-parts');
    for(const part of parts){
      const row=el('div'),name=el('dt','',part.name),v=el('dd','',signed(w[part.key])+' bp');
      name.style.setProperty('--component-color',part.color);
      row.append(name,v);list.append(row);
    }
    card.append(header,headline,list,el('p','sub',(byModel?'期限溢价占拟合变动 '+share(w.tp,w.fit):'实际利率占市场变动 '+share(w.real,w.nominal))));
    return card;
  }
  function modelPanel(id) {
    const annual = id==='1y', rr = annual?year:five, w=win[id], label=annual?'近一年':'近五年';
    return stack(chartPair(ui,attributionCard(w,model,true),attributionCard(w,market,false)),
      plot(label+'累计贡献',rr,model,true,annual?398:340),
      plot(label+'日度利率水平',rr,model,false,annual?350:310),
      windowTable(false),intervalTable(rr,annual),
      disclosure(ui,'期初、期末与区间极值',()=>levelTable(rr)),
      disclosure(ui,'日度水平与累计贡献 · '+rr.length+' 个共同观察日',()=>dailyTable(rr)));
  }
  function marketPanel() {
    const monthRows = [five[0],...slices(five,7).map(p=>p.end)];
    return stack(note('市场名义收益率可拆解为 TIPS 实际收益率与通胀补偿。ACM 同时对名义收益率作另一种分解，两套贡献应分别加总。'),
      kpis(market.map(({key,name})=>({label:name,value:fmt(last[key],2),unit:'%',detail:'近一年变化 '+signed(win['1y'][key])+' bp'}))),
      plot('近一年市场收益率的累计变化',year,market,true,370),
      plot('近五年月末市场收益率的累计变化',monthRows,market,true,330),
      windowTable(true),
      table({title:'市场收益率与模型拟合收益率之差',subtitle:'市场序列采用 10 年期固定期限国债收益率，ACM 采用模型拟合的零息收益率，两者的差额保留各自的度量口径。',
        columns:['窗口','共同起点','共同终点','市场变动（bp）','拟合变动（bp）','差额变化（bp）'],
        rows:windows.map(w=>[w.name,w.start,w.end,signed(w.nominal),signed(w.fit),signed(w.nominal-w.fit)])}));
  }
  function rawPanel() {
    const links=el('div','source-links');
    links.append(source('纽约联储 ACM 模型','https://www.newyorkfed.org/research/data_indicators/term-premia-tabs'),
      source('DGS10 · 名义收益率','https://fred.stlouisfed.org/series/DGS10'),
      source('DFII10 · 实际收益率','https://fred.stlouisfed.org/series/DFII10'),
      source('T10YIE · 盈亏平衡通胀率','https://fred.stlouisfed.org/series/T10YIE'));
    return stack(section('数据口径与观察日',`最新共同观察日 ${latest}；ACM、名义和实际收益率取日期交集，周末和缺失观测跳过。`,
      note('ACM 拟合收益率等于风险中性收益率（名义短端路径）加期限溢价。短端路径近似反映未来短期名义利率的平均预期，期限溢价是模型估计的持有长期债券风险补偿。纽约联储可能随样本更新修订历史估计。'),
      note('通胀补偿用 DGS10 减 DFII10 计算，其中包含预期通胀、风险溢价和流动性等影响。独立公布的 T10YIE 用于同日核对。实际利率贡献与期限溢价贡献分别属于市场拆解和模型拆解。'),
      note('滚动区间以最近共同观察日倒推，遇休市日取该日之前最近共同观察值。区间净变动使用首尾之差，1 个百分点等于 100 bp。'),
      links),
      table({title:'数据源与最新观察日',columns:['序列','来源','最新观察日'],rows:[
        ['ACM 拟合、短端路径、期限溢价','纽约联储',sourceLatest.acm],['DGS10','FRED / 美联储理事会',sourceLatest.nominal],
        ['DFII10','FRED / 美联储理事会',sourceLatest.real],['T10YIE（对照）','FRED / 圣路易斯联储',sourceLatest.bei]]}),
      table({title:'共同日度输入与核对',subtitle:`从 ${rows[0].date} 至 ${latest}，共 ${rows.length.toLocaleString('zh-CN')} 个共同观测。利率及其分项均以 % 展示。`,
        columns:['日期','ACM 拟合','短端路径','期限溢价','市场名义','TIPS 实际','通胀补偿','T10YIE','模型误差（bp）','通胀对照差（bp）'],
        rows:rows.slice().reverse().map(r=>[r.date,...['fit','rn','tp','nominal','real','inflation','bei'].map(k=>fmt(r[k],4)),
          fmt(100*(r.fit-r.rn-r.tp),4),r.bei==null?'—':fmt(100*(r.inflation-r.bei),4)])}));
  }
  const nav=el('div','tools acm-switcher'), content=el('div');
  nav.setAttribute('aria-label','ACM 分析内容');nav.setAttribute('role','group');
  const choices = [['1y','近一年大图'],['5y','近五年拆解'],['tips','实际利率与通胀'],['data','数据与方法']];
  const buttons=new Map();
  function show(id){
    for(const [key,b] of buttons)b.setAttribute('aria-pressed',String(key===id));
    for(const c of content.querySelectorAll('.chart-card'))c.disposeChart?.();
    content.replaceChildren(id==='tips'?marketPanel():id==='data'?rawPanel():modelPanel(id));
  }
  for(const [key,label] of choices){
    const b=el('button','',label);b.type='button';b.addEventListener('click',()=>show(key));
    nav.append(b);buttons.set(key,b);
  }
  show('1y');
  return stack(nav,content);
}
