// Normalize US Treasury source rows against their published control totals.
export function prepare({m1,m3,avg,auc,dts,direct,yieldCsv,asof,auctionStart}){
const num=x=>x==null||x==='null'||x===''||x==='*'?null:Number(x);
let directSupplement=null;
{
 const existing=new Map(auc.data.map(r=>[r.auction_date+'|'+r.cusip,r]));let added=0,completed=0,overlap=0;
 const map={bid_to_cover_ratio:'bidToCoverRatio',offering_amt:'offeringAmount',total_tendered:'grandTotalParRecognized',total_accepted:'grandTotalParAwarded',soma_tendered:'somaNoncompetitiveParRecognized',soma_accepted:'somaNoncompetitiveParAwarded',indirect_bidder_accepted:'indirectBiddersCompetitiveParAwarded',direct_bidder_accepted:'directBiddersCompetitiveParAwarded',primary_dealer_accepted:'primaryDealersCompetitiveParAwarded',high_investment_rate:'investmentRate',high_yield:'highYield',high_discnt_margin:'highDiscountMargin'};
 const completedDates=[];
 for(const r of direct.data){
  const date=(r.competitiveAuctionCloseDate||'').slice(0,10);if(!date||date<auctionStart||date>asof||num(r.bidToCoverRatio)===null)continue;
  const key=date+'|'+r.cusip,old=existing.get(key),mapped=Object.fromEntries(Object.entries(map).map(([a,b])=>[a,r[b]||'null']));
  mapped.comp_accepted=String(Number(r.subtotalCompetitiveParAwardedInsideOfOfferingAmount)+Number(r.subtotalCompetitiveParAwardedOutsideOfOfferingAmount));
  Object.assign(mapped,{auction_date:date,cusip:r.cusip,security_type:r.securityType,security_term:r.securityTerm,original_security_term:r.originalSecurityTerm,issue_date:r.issueDate.slice(0,10),maturity_date:r.maturityDate.slice(0,10),reopening:r.reopening,cash_management_bill_cmb:r.cashManagementBill==='Yes'?'Yes':'No',floating_rate:r.floatingRate,inflation_index_security:r.inflationProtected,pdf_filenm_comp_results:r.treasuryAuctionResultsPressReleaseFileName});
  if(old&&num(old.bid_to_cover_ratio)!==null){
   for(const field of ['bid_to_cover_ratio','offering_amt','total_tendered','total_accepted','soma_tendered','soma_accepted','comp_accepted','indirect_bidder_accepted','direct_bidder_accepted','primary_dealer_accepted']){
    if(num(old[field])===null||num(mapped[field])===null||Math.abs(Number(old[field])-Number(mapped[field]))>0.00001)throw new Error('Official auction sources disagree '+key+' '+field+' '+old[field]+' '+mapped[field]);
   }
   overlap++;continue;
  }
  for(const field of ['bid_to_cover_ratio','offering_amt','total_tendered','total_accepted','soma_tendered','soma_accepted','comp_accepted','indirect_bidder_accepted','direct_bidder_accepted','primary_dealer_accepted'])if(num(mapped[field])===null||!Number.isFinite(Number(mapped[field])))throw new Error('Missing TreasuryDirect result '+key+' '+field);
  if(old){Object.assign(old,mapped);completed++;}else{auc.data.push(mapped);existing.set(key,mapped);added++;}completedDates.push(date);
 }
 directSupplement={url:direct.url,retrieved:direct.retrieved,added,completed,overlap,latest:completedDates.sort().at(-1)};
 console.log('AUCTION_OFFICIAL_CROSSCHECK',JSON.stringify(directSupplement));
}
const product={'Bills Maturity Value':'Bills短期国库券','Notes':'Notes中期票据','Bonds':'Bonds长期国债','Inflation-Protected Securities':'TIPS通胀保值债','Floating Rate Notes':'FRN浮息票据'};
const stockMap=new Map();
for(const r of m3.data.filter(r=>/^[0-9A-Z]{9}$/.test(r.security_class2_desc)&&num(r.outstanding_amt)!==null)){
 const key=r.record_date+'|'+r.security_class2_desc;
 if(stockMap.has(key)){const x=stockMap.get(key);x.amount+=num(r.outstanding_amt)/100;x.sourceLine+=','+r.src_line_nbr;}
 else stockMap.set(key,{date:r.record_date,cusip:r.security_class2_desc,product:product[r.security_class1_desc],issue:r.issue_date,maturity:r.maturity_date,amount:num(r.outstanding_amt)/100,sourceLine:r.src_line_nbr});
}
const stocks=[...stockMap.values()];
const months=[...new Set(m1.data.map(r=>r.record_date))].sort();
const dup=stocks.length-new Set(stocks.map(r=>r.date+'|'+r.cusip)).size;
if(dup)throw new Error('Duplicate stock CUSIPs '+dup);
if(stocks.some(r=>!r.product||r.maturity<=r.date))throw new Error('Invalid stock record');
const controls=months.map(date=>{
 const a=m1.data.filter(r=>r.record_date===date),b=m3.data.filter(r=>r.record_date===date);
 const get=(type,cl,field='total_mil_amt')=>num(a.find(r=>r.security_type_desc===type&&r.security_class_desc===cl)?.[field])/100;
 const issued=get('Total Marketable','_');
 const ffb=get('Marketable','Federal Financing Bank');
 const matured=b.filter(r=>r.security_class2_desc?.startsWith('Total Matured')).map(r=>({class:r.security_class1_desc,value:num(r.outstanding_amt)/100}));
 const stock=stocks.filter(r=>r.date===date).reduce((x,r)=>x+r.amount,0);
 const unmaturedControl=Object.keys(product).reduce((s,k)=>{const rows=b.filter(r=>r.security_class1_desc===k&&!/^[0-9A-Z]{9}$/.test(r.security_class2_desc));const control=rows.find(r=>r.security_class2_desc?.startsWith('Total Unmatured'))||rows.find(r=>r.security_class2_desc?.startsWith('Total Treasury'));if(!control)throw new Error('Missing stock control '+date+' '+k);return s+num(control.outstanding_amt)/100;},0);
 return {date,bills:get('Marketable','Bills'),notes:get('Marketable','Notes'),bonds:get('Marketable','Bonds'),tips:get('Marketable','Treasury Inflation-Protected Securities'),frn:get('Marketable','Floating Rate Notes'),ffb,marketable:issued,nonmarketable:get('Total Nonmarketable','_'),total:get('Total Public Debt Outstanding','_'),public:get('Total Public Debt Outstanding','_','debt_held_public_mil_amt'),intragov:get('Total Public Debt Outstanding','_','intragov_hold_mil_amt'),stock,excluded:issued-stock,unmaturedControl,matured};
});
function agroup(r){
 if(r.security_type==='Bill'){
  if(r.cash_management_bill_cmb==='Yes')return 'CMB现金管理券';
  const official=r.security_term.match(/^(4|6|8|13|17|26|52)-Week$/);
  if(official)return `Bills ${official[1]}周`;
  const d=Math.round((new Date(r.maturity_date)-new Date(r.issue_date))/86400000);
  const term={28:'4周',42:'6周',56:'8周',91:'13周',119:'17周',182:'26周',364:'52周'}[d];
  return term?`Bills ${term}`:'Bills其他期限';
 }
 if(r.floating_rate==='Yes')return 'FRN 2年';
 const exact=r.security_term.match(/^(2|3|5|7|10|20|30)-Year$/);
 const y=exact?exact[1]+'年':r.original_security_term.replace('-Year','年');
 return `${r.inflation_index_security==='Yes'?'TIPS':'名义国债'} ${y}`;
}
const auctions=auc.data.filter(r=>num(r.bid_to_cover_ratio)!==null&&r.auction_date<=asof).map(r=>({
 date:r.auction_date,cusip:r.cusip,group:agroup(r),term:r.security_term,original:r.original_security_term,reopening:r.reopening==='Yes'?'续发行':'新发',btc:num(r.bid_to_cover_ratio),offer:num(r.offering_amt)/1e8,tendered:num(r.total_tendered)/1e8,accepted:num(r.total_accepted)/1e8,somaTendered:num(r.soma_tendered)/1e8,somaAccepted:num(r.soma_accepted)/1e8,comp:num(r.comp_accepted)/1e8,indirect:num(r.indirect_bidder_accepted)/1e8,direct:num(r.direct_bidder_accepted)/1e8,dealer:num(r.primary_dealer_accepted)/1e8,rate:num(r.security_type==='Bill'?r.high_investment_rate:r.floating_rate==='Yes'?r.high_discnt_margin:r.high_yield),rateType:r.security_type==='Bill'?'投资收益率':r.floating_rate==='Yes'?'贴现利差':r.inflation_index_security==='Yes'?'实际收益率':'名义收益率',pdf:r.pdf_filenm_comp_results,issue:r.issue_date,maturity:r.maturity_date
})).sort((a,b)=>a.date.localeCompare(b.date)||a.group.localeCompare(b.group));
const adup=auctions.length-new Set(auctions.map(r=>r.date+'|'+r.cusip)).size;
if(adup)throw new Error('Duplicate auction records');
let maxBtc=0;for(const r of auctions)maxBtc=Math.max(maxBtc,Math.abs((r.tendered-r.somaTendered)/(r.accepted-r.somaAccepted)-r.btc));
const csv=yieldCsv.trim().split(/\r?\n/).map(l=>l.split(','));
const priorMonth=new Date(asof+'T00:00:00Z');priorMonth.setUTCDate(1);priorMonth.setUTCMonth(priorMonth.getUTCMonth()-1);
const lastMonth=priorMonth.toISOString().slice(0,10);
const yields=csv.slice(1).filter(r=>r[0]>='2000-01-01'&&r[0]<=lastMonth).map(r=>({date:r[0],rates:r.slice(1).map(x=>x===''||x==='.'?null:Number(x)/100)}));
const out={asof,months,stocks,controls,auctions,yields,avg:avg.data.map(r=>({date:r.record_date,type:r.security_type_desc,security:r.security_desc,rate:num(r.avg_interest_rate_amt)===null?null:num(r.avg_interest_rate_amt)/100})),dts:dts.data.map(r=>({date:r.record_date,category:r.debt_catg,description:r.debt_catg_desc,value:num(r.close_today_bal)===null?null:num(r.close_today_bal)/100})),meta:{stockRows:stocks.length,auctionRows:auctions.length,maxBtcRoundingDiff:maxBtc,stockMaxReconciliationDiff:Math.max(...controls.map(r=>Math.abs(r.stock-r.unmaturedControl))),directSupplement}};
return out;
}
