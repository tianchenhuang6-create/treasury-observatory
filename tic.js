import {holdingsComparison} from './holdings.js';
import {disclosure} from './topic-layout.js';
const totalKey='Grand Total';
const officialKey='Of Which: Foreign Official';
const privateKey='Of Which: Foreign Non-Official';
const ratio=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&b!==0?100*a/b:null;
const delta=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?+(a-b).toFixed(2):null;
const shift=(month,n)=>new Date(Date.UTC(+month.slice(0,4),+month.slice(5)-1+n,1)).toISOString().slice(0,7);
const signed=(ui,v,digits=2)=>v==null?'—':(v>0?'+':'')+ui.fmt(v,digits);
const pct=(ui,v)=>v==null?'—':ui.fmt(v,2)+'%';
const signedPct=(ui,v)=>v==null?'—':signed(ui,v)+'%';

export function renderTic(view,ui,data) {
  const {latest,first,months,overview}=data;
  const index=new Map(data.groups.map(g=>[g.key,g]));
  const get=(key,month=latest,field=0)=>index.get(key)?.series[month]?.[field]??null;
  const translate=key=>index.get(key)?.name||key;
  const {dates,top10}=overview;
  const prev=shift(latest,-1),quarter=shift(latest,-3),yoy=shift(latest,-12),ytd=(+latest.slice(0,4)-1)+'-12';
  const change=(key,base)=>delta(get(key),get(key,base));
  const growth=(key,base)=>ratio(change(key,base),get(key,base));
  const concentration=key=>pct(ui,ratio(get(key),overview.total));
  const kpis=ui.kpis([
    {label:'外国持仓合计',value:ui.fmt(overview.total),unit:'亿美元',detail:latest+' 月末 · 环比 '+signed(ui,overview.change1m)+' 亿美元'},
    {label:'外国官方持仓',value:ui.fmt(overview.official),unit:'亿美元',detail:'占外国持仓 '+concentration(officialKey)},
    {label:'外国非官方持仓',value:ui.fmt(overview.private),unit:'亿美元',detail:'占外国持仓 '+concentration(privateKey)},
    {label:'前十持仓占比',value:ui.fmt(overview.top10Share),unit:'%',detail:'按 '+latest+' 月末持仓排名'}
  ]);
  const trends=holdingsComparison(ui,data,{growth:true});
  const stage=disclosure(ui,'前十持有地阶段变化 · 近三个月、年初至今及更长区间',()=>ui.table({
    title:'前十持有地的阶段变化',subtitle:'金额为亿美元。近三个月与年初至今分别以 '+quarter+'、'+ytd+' 为基期。增长率使用各自基期余额。',
    columns:['持有地','近三月变化额','近三月变化率','年初至今变化额','年初至今变化率','同比变化额','同比变化率','五年变化额','五年变化率'],
    rows:top10.map(({key,name})=>[name,...[quarter,ytd,yoy,first].flatMap(base=>[signed(ui,change(key,base)),signedPct(ui,growth(key,base))])]),
    pageSize:10
  }));
  const positions=ui.chart({title:'外国合计、官方与非官方持仓',subtitle:'按持有人类别汇总 · '+first+' 至 '+latest,unit:'亿美元',dates,
    series:[totalKey,officialKey,privateKey].map(key=>({name:translate(key),values:months.map(m=>get(key,m))}))});
  const rankings=ui.table({
    title:'主要持有地排名与持仓结构',subtitle:latest+' 月末 · 金额为亿美元，份额分母为同期外国持仓合计。债券期限按原始发行期限划分。',
    columns:['排名','持有地','持仓余额','占外国持仓','环比变化额','环比变化率','同比变化额','同比变化率','五年变化额','五年变化率','短期占比'],
    rows:data.countries.map((key,i)=>[i+1,translate(key),ui.fmt(get(key)),concentration(key),
      ...[prev,yoy,first].flatMap(base=>[signed(ui,change(key,base)),signedPct(ui,growth(key,base))]),pct(ui,ratio(get(key,latest,2),get(key)))]),
    pageSize:10});
  const flowBody=ui.el('div'),flowControl=ui.el('div','tools'),selector=ui.el('select');
  selector.id='tic-flow-holder';
  const selectLabel=ui.el('label','','选择持有地');selectLabel.htmlFor=selector.id;
  for(const key of [totalKey,officialKey,privateKey,...data.countries]){
    const option=ui.el('option','',translate(key));option.value=key;selector.append(option);
  }
  flowControl.append(selectLabel,selector);
  const paintFlow=()=>{
    const key=selector.value, monthly=months.map((m,i)=>{
      const movement=delta(get(key,m),get(key,i?months[i-1]:shift(m,-1)));
      const net=get(key,m,3),valuation=get(key,m,6),residual=delta(delta(movement,net),valuation);
      return [movement,net,valuation,residual];
    });
    for(const chart of flowBody.children) chart.disposeChart?.();
    flowBody.replaceChildren(ui.chart({title:translate(key)+' · 月度持仓变动',subtitle:'短期国库券按财政部口径以余额变化估算净交易，估值变化按零计。未发布的分项留空。',
      dates,unit:'亿美元',series:['持仓变化','净买入','长期债估值变化','其他调整及差额'].map((name,i)=>({name,values:monthly.map(row=>row[i])}))}));
  };
  selector.onchange=paintFlow;paintFlow();
  const flows=ui.section('净交易与估值变化','持仓变化等于本月末减上月末。其他调整及差额等于持仓变化减净买入、再减长期债估值变化。',flowControl,flowBody);
  const raw=disclosure(ui,'持仓、交易与估值源数据（TIC Table 3）',()=>{
    const rows=data.groups.flatMap(g=>Object.entries(g.series).map(([m,v])=>[m,g.name,g.key,g.code,...v])).sort((a,b)=>b[0].localeCompare(a[0])||a[2].localeCompare(b[2]));
    return ui.table({title:'持仓、交易与估值明细',subtitle:'金额已由百万美元换算为亿美元。可检索观察月、名称或地区代码。空值表示未发布；分地区记录、区域小计和全球合计分列。',
      columns:['观察月末','持有地','原表名称','地区代码','持仓合计','长期持仓','短期持仓','净买入合计','长期净买入','短期净买入','长期债估值变化'],rows,pageSize:15});
  });
  const crosscheck=disclosure(ui,'财政部主要持有地公布表（TIC Table 5）',()=>ui.table({
    title:'主要外国持有地月末持仓',subtitle:'从十亿美元换算为亿美元；原表保留一位小数。与 Table 3 共核对 '+data.checks.comparisons+' 个值，最大舍入差 '+ui.fmt(data.checks.maxDifference)+' 亿美元。',
    columns:['持有地',...data.table5.months],rows:data.table5.rows.map(row=>[row.name,...row.values]),pageSize:15
  }));
  const links=ui.el('div','source-links');links.append(ui.source('美国财政部 · 持仓与净交易',data.sources.holdings),ui.source('美国财政部 · 主要外国持有地',data.sources.holders));
  const movers=ui.el('section','foreign-movers'),moves=top10.map(({key,name})=>({key,name,value:change(key,prev)}))
    .filter(r=>Number.isFinite(r.value)).sort((a,b)=>b.value-a.value);
  movers.setAttribute('aria-label','前十持有地环比变动');
  const moveHead=ui.el('div','foreign-move-head');
  moveHead.append(ui.el('strong','','前十持有地环比变动'),ui.el('small','meta',prev+' 至 '+latest));
  movers.append(moveHead);
  function addMove(label,row){
    const cell=ui.el('div','foreign-move');
    cell.append(ui.el('span','meta',label));
    if(row){
      const button=ui.el('button','link-btn',row.name);
      button.type='button';button.title='查看'+row.name+'的净交易与估值变化';
      button.addEventListener('click',()=>{
        selector.value=row.key;paintFlow();flows.scrollIntoView({block:'start'});selector.focus({preventScroll:true});
      });
      cell.append(button,ui.el('strong','',signed(ui,row.value)+' 亿美元'));
    }else cell.append(ui.el('span','','—'));
    movers.append(cell);
  }
  addMove('余额增加最多',moves.find(r=>r.value>0));
  addMove('余额减少最多',moves.at(-1)?.value<0?moves.at(-1):null);
  flows.classList.add('foreign-flow-section');
  return ui.stack(kpis,movers,trends,flows,positions,rankings,stage,
    ui.section('数据与统计口径','TIC 以报告的持有地归属统计。第三地托管可能影响对最终受益人的识别。外国合计包含官方与非官方投资者。',raw,crosscheck,links));
}
