const tenors=['3个月','6个月','1年','2年','3年','5年','7年','10年','20年','30年'];
const month=row=>row.date.slice(0,7);
const bp=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?(a-b)*100:null;

export function yieldCurve(ui,rows){
 const {el,fmt}=ui;
 const card=el('article','card chart-card pm-curve');
 if(!rows.length){card.append(el('h3','','国债收益率曲线'),ui.note('暂无月均利率数据。'));return card}
 let index=rows.length-1;
 const head=el('div','pm-curve-head'),title=el('div'),tools=el('div','curve-pickers'),picker=el('label','curve-period','观察月 '),select=el('select');
 const compare=el('select'),baseLabel=el('label','curve-period','对照 '),periods=new Map([[1,'上月'],[12,'上年同月'],[60,'五年前同月']]);
 for(const [n,label] of periods){const option=el('option','',label);option.value=n;compare.append(option)}
 baseLabel.append(compare);compare.setAttribute('aria-label','曲线对照期');
 title.append(el('h3','','国债收益率曲线'),el('p','sub','3个月至30年期，各期限月均收益率。'));
 rows.forEach((r,i)=>{const opt=el('option','',month(r));opt.value=String(i);select.prepend(opt)});
 select.setAttribute('aria-label','收益率曲线观察月份');picker.append(select);tools.append(picker,baseLabel);head.append(title,tools);
 const layout=el('div','curve-layout'),main=el('div','curve-main'),legend=el('div','curve-legend'),now=el('span','curve-now'),before=el('span','curve-before');
 legend.append(now,before);const plot=el('div','curve-plot'),canvas=el('canvas','curve-canvas'),tip=el('div','curve-tooltip');tip.hidden=true;
 tip.setAttribute('role','status');plot.append(canvas,tip);canvas.tabIndex=0;
 canvas.setAttribute('role','img');canvas.setAttribute('aria-label','各期限月均收益率曲线。左右方向键切换期限，可展开期限数据查看完整数值。');
 const slide=el('input');slide.type='range';slide.min='0';slide.max=String(rows.length-1);slide.step='1';
 slide.setAttribute('aria-label','拖动选择收益率曲线月份');
 const slider=el('label','curve-slider');slider.append(el('span','',month(rows[0])),slide,el('span','',month(rows.at(-1))));
 main.append(legend,plot,slider);
 const rail=el('aside','curve-rail');
 const details=el('details','curve-data'),summary=el('summary','','各期限数据与导出'),dataBody=el('div');details.append(summary,dataBody);
 layout.append(main,rail);card.append(head,layout,details);
 const current=()=>rows[index];
 function previous(){
  const date=new Date(month(current())+'-01T00:00:00Z');date.setUTCMonth(date.getUTCMonth()-Number(compare.value));
  const baseMonth=date.toISOString().slice(0,7);return rows.find(r=>month(r)===baseMonth);
 }
 function signed(value,digits=0){
  if(!Number.isFinite(value))return '—';
  const rounded=Number(value.toFixed(digits));return (rounded>0?'+':rounded<0?'−':'')+fmt(Math.abs(rounded),digits);
 }
 let inspected=-1;
 function paint(){
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  const dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
  const currentRates=current().rates,priorRates=previous()?.rates||[];
  const both=[...currentRates,...priorRates].filter(Number.isFinite);if(!both.length)return;
  const left=43,right=w-23,top=24,bottom=h-30;
  const min=Math.min(...both),max=Math.max(...both),approx=Math.max((max-min)/4,.04);
  const mag=10**Math.floor(Math.log10(approx)),step=([1,2,2.5,5,10].find(v=>v>=approx/mag)||10)*mag;
  const lo=Math.floor((min-step*.12)/step)*step,hi=Math.ceil((max+step*.12)/step)*step;
  const x=i=>left+i*(right-left)/(tenors.length-1),y=v=>bottom-(v-lo)*(bottom-top)/(hi-lo);
  ctx.font='12px system-ui,"Microsoft YaHei",sans-serif';ctx.textBaseline='middle';ctx.textAlign='right';ctx.fillStyle='#526779';
  for(let j=0;j<=Math.round((hi-lo)/step);j++){
   const v=lo+j*step,yy=y(v);ctx.strokeStyle='#e0e8ec';ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.fillText(fmt(v,Math.abs(step*10-Math.round(step*10))>.001?2:1)+'%',left-5,yy);
  }
  ctx.textAlign='center';
  tenors.forEach((t,i)=>{if(w>540||[0,2,3,5,7,9].includes(i))ctx.fillText(t,x(i),bottom+18)});
  function draw(values,color,dashed){
   ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=dashed?2.2:3;ctx.setLineDash(dashed?[5,4]:[]);let connected=false;
   values.forEach((v,i)=>{if(!Number.isFinite(v)){connected=false;return}if(connected)ctx.lineTo(x(i),y(v));else ctx.moveTo(x(i),y(v));connected=true});ctx.stroke();ctx.setLineDash([]);
   if(!dashed)values.forEach((v,i)=>{if(!Number.isFinite(v))return;ctx.beginPath();ctx.arc(x(i),y(v),3.6,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke()});
  }
  if(inspected>=0){
   ctx.beginPath();ctx.strokeStyle='#63888c';ctx.lineWidth=1;ctx.setLineDash([3,4]);
   ctx.moveTo(x(inspected),top);ctx.lineTo(x(inspected),bottom);ctx.stroke();ctx.setLineDash([]);
  }
  draw(priorRates,'#8995aa',true);draw(currentRates,'#08786e',false);
  tip.hidden=inspected<0;
  if(inspected>=0){
   const value=currentRates[inspected],prior=priorRates[inspected],ref=previous();
   tip.replaceChildren(el('strong','',tenors[inspected]+'期'),el('span','',month(current())+'　'+fmt(value)+(Number.isFinite(value)?'%':'')),
    el('span','',ref?month(ref)+'　'+fmt(prior)+(Number.isFinite(prior)?'%':''):'对照期暂无数据'),
    el('span','','变动　'+signed(bp(value,prior))+' 基点'));
   const pointer=x(inspected),side=pointer+tip.offsetWidth+14<=w?pointer+9:pointer-tip.offsetWidth-9;
   tip.style.left=Math.max(0,side)+'px';
  }
 }
 function dataTable(){
  if(!details.open)return;
  const r=current(),p=previous();
  dataBody.replaceChildren(ui.table({title:'月均收益率与对照期',subtitle:month(r)+' 对比 '+(p?month(p):'无可用观察'),columns:['期限',month(r)+'（%）',(p?month(p):'对照期')+'（%）','变动（基点）'],
   rows:tenors.map((t,i)=>[t,fmt(r.rates[i]),fmt(p?.rates[i]),signed(bp(r.rates[i],p?.rates[i]))])}));
 }
 function update(i){
  index=i;const r=current(),p=previous();
  select.value=String(i);slide.value=String(i);slide.setAttribute('aria-valuetext',month(r));
  const basis=periods.get(Number(compare.value));
  now.textContent=month(r)+' 当月';before.textContent=p?month(p)+' '+basis:basis+'无可用数据';
  rail.replaceChildren(el('h4','','曲线斜率'));
  for(const [label,high,low] of [['10年 − 2年',7,3],['30年 − 10年',9,7]]){
   const cell=el('div','curve-slope'),v=bp(r.rates[high],r.rates[low]),prior=bp(p?.rates[high],p?.rates[low]),number=el('div','slope-value');
   number.append(el('strong','',signed(v)),el('small','','基点'));
   const change=Number.isFinite(v)&&Number.isFinite(prior)?v-prior:null;
   cell.append(el('span','',label),number,el('small','slope-change','较'+basis+' '+signed(change)+' 基点'));rail.append(cell);
  }
  paint();dataTable();
 }
 compare.onchange=()=>update(index);select.onchange=()=>update(Number(select.value));slide.oninput=()=>update(Number(slide.value));details.ontoggle=dataTable;
 function inspect(next){if(inspected!==next){inspected=next;paint()}}
 function point(event){
  const rect=canvas.getBoundingClientRect(),xx=event.clientX-rect.left;
  inspect(Math.max(0,Math.min(tenors.length-1,Math.round((xx-43)/(rect.width-66)*(tenors.length-1)))));
 }
 canvas.onpointermove=event=>{if(event.pointerType!=='touch')point(event)};
 canvas.onclick=point;canvas.onpointerleave=event=>{if(event.pointerType!=='touch')inspect(-1)};
 canvas.onblur=()=>inspect(-1);
 canvas.onkeydown=event=>{
  if(!['ArrowLeft','ArrowRight','Escape','Home','End'].includes(event.key))return;
  event.preventDefault();
  if(event.key==='Escape')inspect(-1);
  else if(event.key==='Home')inspect(0);
  else if(event.key==='End')inspect(tenors.length-1);
  else inspect(Math.max(0,Math.min(tenors.length-1,inspected+(event.key==='ArrowRight'?1:-1))));
 };
 const resize=new ResizeObserver(paint);resize.observe(canvas);card.disposeChart=()=>resize.disconnect();
 update(index);return card;
}
