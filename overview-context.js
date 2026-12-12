export function fundingDemandStrip(ui,core,tic,fed){
 const {el,fmt}=ui;
 const list=el('nav','market-context');
 list.setAttribute('aria-label','融资、持仓与流动性快照');
 const auction=core.auctions.filter(r=>r.group==='名义国债 10年').at(-1);
 const signed=change=>Number.isFinite(change)?(change<0?'−':change>0?'+':'')+fmt(Math.abs(change)):'—';
 const last=fed.rows.at(-1),prior=fed.rows.at(-2);
 const weekly=prior && Date.parse(last.date)-Date.parse(prior.date)===7*86400000
  ? Math.round((last.treasuries-prior.treasuries)*100)/100:null;
 const metrics=[
  ['债务上限剩余空间',fmt(core.debt.headroom),'亿美元',core.debt.date,'debt'],
  ['10年期美债投标倍数',fmt(auction?.btc),'倍',auction?.date,'auctions'],
  ['美联储美债持仓周变化',signed(weekly),'亿美元',last.date,'fed'],
  ['外国持仓月度变化',signed(tic.overview.change1m),'亿美元',tic.latest,'foreign']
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
