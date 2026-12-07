export function fundingDemandStrip(ui,core,tic){
 const {el,fmt}=ui;
 const list=el('nav','market-context');
 list.setAttribute('aria-label','融资与投资者需求快照');
 const auction=core.auctions.filter(r=>r.group==='名义国债 10年').at(-1);
 const change=tic.overview.change1m;
 const signed=Number.isFinite(change)?(change<0?'−':change>0?'+':'')+fmt(Math.abs(change)):'—';
 const metrics=[
  ['债务上限剩余空间',fmt(core.debt.headroom),'亿美元',core.debt.date,'debt'],
  ['10年期名义国债投标倍数',fmt(auction?.btc),'倍',auction?.date,'auctions'],
  ['外国持仓月度变化',signed,'亿美元',tic.latest,'foreign']
 ];
 for(const [label,value,unit,period,route] of metrics){
  const a=el('a','context-item'),number=el('div','context-value');
  a.href='#'+route;
  number.append(el('strong','',value),el('small','',unit));
  a.append(el('span','context-label',label),el('time','',period||'暂无观察'),number);
  list.append(a);
 }
 return list;
}
