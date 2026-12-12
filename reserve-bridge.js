// Reconcile changes in Wednesday stocks using integer millions to avoid rounding drift.
const labels = ['总资产','财政部存款（TGA）','逆回购总额','联储券净额','其他负债与资本'];
const fields = ['total','tga','rrp','currency','reserves'];
export function contributions(start,end){
 if(!start||!end||!fields.every(k=>Number.isFinite(start[k])&&Number.isFinite(end[k])))return null;
 const change=fields.map(k=>Math.round(end[k]*100)-Math.round(start[k]*100));
 const [assets,tga,rrp,notes,net]=change;
 const other=assets-tga-rrp-notes-net;
 const deltas=[assets,tga,rrp,notes,other];
 return {net:net/100,items:deltas.map((v,i)=>({label:labels[i],delta:v/100,effect:(i===0?v:-v)/100}))};
}

export function reserveBridge(ui,fed){
 const {el,fmt}=ui;
 const root=el('article','card reserve-bridge'),head=el('div','rb-head'),titles=el('div');
 const asOf=el('p','sub'),switches=el('div','rb-switches');
 switches.setAttribute('role','group');switches.setAttribute('aria-label','准备金拆解区间');
 titles.append(el('h3','','准备金变动拆解'),asOf);head.append(titles,switches);
 const body=el('div','rb-body'),guide=el('p','sub rb-guide',
  '准备金变化等于总资产变化减去其余负债及资本变化。其他负债与资本按差额计算，包含报表舍入差异。各项为会计贡献。');
 root.append(head,body,guide);
 const rows=new Map(fed.rows.map(row=>[row.date,row]));
 let end=fed.rows.at(-1),weeks=1;
 const buttons=new Map(),signed=v=>(v>0?'+':v<0?'−':'')+fmt(Math.abs(v));
 const prior=w=>rows.get(new Date(Date.parse(end.date)-w*7*86400000).toISOString().slice(0,10));
 for(const w of [1,4,13,52]){
  const b=el('button','',w+' 周');b.type='button';b.onclick=()=>{weeks=w;paint()};
  buttons.set(w,b);switches.append(b);
 }
 function paint(){
  const start=prior(weeks),split=contributions(start,end);
  for(const [w,b] of buttons){b.disabled=!prior(w);b.setAttribute('aria-pressed',String(weeks===w))}
  asOf.textContent=(start?start.date+' 至 ':'')+end.date+' · 亿美元';
  body.replaceChildren();
  if(!split){body.append(el('p','sub','该区间缺少对应的期初数据。请选择更短区间，或在上方调整观察日。'));return}
  const {items,net}=split;
  const high=Math.max(...items.map(d=>Math.abs(d.effect)),0.01);
  const largest=items.reduce((a,b)=>Math.abs(a.effect)>=Math.abs(b.effect)?a:b);
  const summary=el('div','rb-summary');
  summary.setAttribute('aria-live','polite');
  const fig=el('div','rb-fig');
  fig.append(el('span','','准备金净变化'),el('b','',signed(net)));
  const reason=largest.effect===0?'各项余额保持不变。':
   largest.label+(largest.delta<0?'下降':'上升')+' '+fmt(Math.abs(largest.delta))+' 亿美元，对准备金的'+
   (largest.effect>0?'正向':'负向')+'贡献最大。';
  summary.append(fig,el('span','rb-reason',reason));
  const grid=el('div','rb-grid'),legend=el('div','rb-row rb-labels');
  const axis=el('span','rb-axis');
  axis.append(el('span','','减少准备金'),el('span','','增加准备金'));
  legend.append(el('span','','项目'),el('span','','余额变化'),axis,el('span','','准备金贡献'));
  grid.append(legend);
  for(const {label,delta,effect} of items){
   const item=el('div','rb-row'),track=el('div','rb-track');
   item.dataset.direction=effect===0?'zero':effect<0?'down':'up';
   const bar=el('div','rb-bar');
   bar.style.width=(Math.abs(effect)/high*50)+'%';
   track.append(bar);track.setAttribute('aria-hidden','true');
   item.append(el('span','rb-key',label),el('span','rb-delta',signed(delta)),track,el('b','rb-value',signed(effect)));
   grid.append(item);
  }
  body.append(summary,grid);
 }
 root.setDate=date=>{if(rows.has(date)){end=rows.get(date);paint()}};
 paint();
 return root;
}
