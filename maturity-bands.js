// Interaction and direct labels for the remaining-maturity balance chart.
export function maturityBands({el,fmt,card,canvas,plot,series,dates,totals,draw}){
 const heading=el('span','band-label-heading');
 const readout=el('div','band-readout'),dateText=el('time'),term=el('strong'),amount=el('span','band-amount'),share=el('span','band-share');
 const summary=el('div','band-summary');
 summary.append(dateText,term,amount,share);
 summary.id=canvas.id+'-summary';summary.setAttribute('aria-live','polite');summary.setAttribute('aria-atomic','true');
 const clear=el('button','band-clear','取消固定');clear.type='button';
 readout.append(summary,clear);plot.append(heading);
 card.classList.add('maturity-balances');card.id='stock/maturity-balances';card.tabIndex=-1;
 canvas.setAttribute('aria-label','按剩余期限划分的余额。上下方向键选择期限，左右方向键切换月份，退出键取消突出。');
 canvas.setAttribute('aria-describedby',summary.id);
 const buttons=new Map();
 let state=null,focus=null,pinned=false;
 function reset(){focus=null;pinned=false}
 function select(item,lock){
  if(!item||(!lock&&pinned))return;
  const same=focus?.name===item.name&&focus.index===item.index;
  if(lock&&pinned&&same){reset();draw();return}
  if(same&&pinned===lock)return;
  focus=item;pinned=lock;draw();
 }
 clear.onclick=()=>{reset();canvas.focus({preventScroll:true});draw()};
 function leave(){if(!pinned&&focus){reset();draw()}}
 function percent(value,index){
  return Number.isFinite(value)&&totals[index]>0?fmt(100*value/totals[index],2)+'%':'—';
 }
 for(const line of series){
  const b=el('button','band-label'),name=el('span','band-name',line.name),value=el('span','band-end-share');
  b.type='button';b.style.setProperty('--band-color',line.color);b.append(name,value);plot.append(b);
  const labelSelection=()=>state&&{name:line.name,index:focus?.index??state.indices.at(-1)};
  b.onpointerenter=e=>{if(e.pointerType==='mouse')select(labelSelection(),false)};
  b.onpointerleave=leave;b.onfocus=()=>select(labelSelection(),false);b.onblur=leave;
  b.onclick=()=>select(labelSelection(),true);
  buttons.set(line.name,{b,value});
 }
 function hit(e){
  if(!state)return null;
  const {layers,indices,left,right,top,bottom,x,y}=state,rect=canvas.getBoundingClientRect();
  const xx=e.clientX-rect.left,yy=e.clientY-rect.top;
  if(xx<left||xx>right||yy<top||yy>bottom)return null;
  let at=0;
  while(at<indices.length-1&&xx>(x(indices[at])+x(indices[at+1]))/2)at++;
  const i=indices[at];
  if(indices.length===1&&Math.abs(xx-x(i))>15)return {index:i,name:null};
  const layer=layers.find(l=>Number.isFinite(l.values[i])&&yy>=y(l.values[i])&&yy<=y(l.baseline[i]));
  return {index:i,name:layer?.name??null};
 }
 canvas.onpointermove=e=>{
  if(pinned||e.pointerType==='touch')return;
  const item=hit(e);if(item)select(item,false);else leave();
 };
 canvas.onpointerleave=leave;canvas.onblur=leave;
 canvas.onclick=e=>{const item=hit(e);if(item)select(item,true);else if(pinned){reset();draw()}};
 card.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&focus){e.preventDefault();reset();draw()}
 });
 canvas.onkeydown=e=>{
  if(!state||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const {layers,indices}=state;
  const at=layers.findIndex(l=>l.name===focus?.name);
  let month=focus?indices.indexOf(focus.index):indices.length-1,layer=focus?at:0;
  if(e.key==='Home')month=0;
  if(e.key==='End')month=indices.length-1;
  if(e.key==='ArrowLeft')month=Math.max(0,month-1);
  if(e.key==='ArrowRight')month=Math.min(indices.length-1,month+1);
  if(e.key==='ArrowUp')layer=Math.min(layers.length-1,at+1);
  if(e.key==='ArrowDown')layer=at<0?layers.length-1:Math.max(0,at-1);
  focus={name:layers[layer]?.name??null,index:indices[month]};pinned=true;draw();
 };
 function text(node,value){if(node.textContent!==value)node.textContent=value}
 function empty(){
  state=null;reset();readout.hidden=true;heading.hidden=true;
  for(const {b} of buttons.values())b.hidden=true;
 }
 function paint(ctx,layers,indices,x,y,fillLayer){
  const single=indices.length===1,i=indices[0];
  for(const layer of layers){
   const muted=focus?.name&&focus.name!==layer.name;
   ctx.save();ctx.globalAlpha=muted ? 0.24 : 1;ctx.fillStyle=layer.color;
   if(single&&Number.isFinite(layer.values[i]))ctx.fillRect(x(i)-14,y(layer.values[i]),28,y(layer.baseline[i])-y(layer.values[i]));
   else fillLayer(ctx,indices,layer,x,y);
   ctx.restore();
   ctx.beginPath();ctx.lineWidth=1.5;ctx.strokeStyle='#fff';
   if(single&&Number.isFinite(layer.values[i])){
    ctx.moveTo(x(i)-14,y(layer.values[i]));ctx.lineTo(x(i)+14,y(layer.values[i]));
   }else{
    let connected=false;
    for(const idx of indices){
     if(!Number.isFinite(layer.values[idx])){connected=false;continue}
     if(connected)ctx.lineTo(x(idx),y(layer.values[idx]));else ctx.moveTo(x(idx),y(layer.values[idx]));
     connected=true;
    }
   }
   ctx.stroke();
  }
 }
 function annotate(ctx,layers,indices,left,right,top,bottom,x,y){
  state={layers,indices,left,right,top,bottom,x,y};
  const end=indices.at(-1),i=focus?.index??end;
  const current=focus&&layers.find(l=>l.name===focus.name);
  readout.hidden=false;clear.hidden=!pinned;dateText.dateTime=dates[i];
  text(dateText,dates[i].slice(0,7));text(term,current?current.name:layers.length===series.length?'全部期限合计':'所选期限合计');
  const value=current?current.raw[i]:layers.at(-1).values[i];
  text(amount,fmt(value,2)+' 亿美元');
  text(share,(current||layers.length!==series.length)?'占全部期限 '+percent(value,i):'');
  readout.style.setProperty('--band-color',current?.color||'#33534f');
  if(focus){
   ctx.save();ctx.beginPath();ctx.setLineDash([3,4]);ctx.strokeStyle='#28443e';ctx.moveTo(x(i),top);ctx.lineTo(x(i),bottom);ctx.stroke();ctx.setLineDash([]);
   if(current&&Number.isFinite(current.values[i])){
    const mid=y((current.values[i]+current.baseline[i])/2);
    ctx.beginPath();ctx.arc(x(i),mid,4.5,0,Math.PI*2);ctx.fillStyle=current.color;ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke();
   }
   ctx.restore();
  }
  const compact=canvas.clientWidth<520,anchorX=x(end)+(indices.length===1?14:0);
  heading.hidden=false;heading.style.left=(right+14)+'px';
  text(heading,dates[i].slice(0,7)+(compact?'':' · 期限 / 占比'));
  const labels=layers.filter(l=>Number.isFinite(l.values[end])).reverse().map(l=>({l,mid:y((l.values[end]+l.baseline[end])/2)}));
  // Keep the endpoints ordered and give even very small bands a readable label.
  const gap=compact?37:27;
  let last=top-gap/2;
  for(const a of labels){a.pos=Math.max(a.mid,last+gap);last=a.pos}
  last=bottom+gap/2;
  for(let j=labels.length-1;j>=0;j--){labels[j].pos=Math.min(labels[j].pos,last-gap);last=labels[j].pos}
  const shown=new Set(labels.map(a=>a.l.name));
  for(const [name,{b}] of buttons)b.hidden=!shown.has(name);
  for(const {l,mid,pos} of labels){
   const {b,value:labelValue}=buttons.get(l.name);
   b.style.top=pos+'px';b.style.left=(right+13)+'px';
   b.classList.toggle('is-highlighted',focus?.name===l.name);
   b.setAttribute('aria-pressed',String(pinned&&focus?.name===l.name));
   const portion=percent(l.raw[i],i);text(labelValue,portion);
   b.setAttribute('aria-label',dates[i].slice(0,7)+' '+l.name+'，'+fmt(l.raw[i],2)+' 亿美元，占全部期限 '+portion);
   ctx.beginPath();ctx.strokeStyle=l.color;ctx.lineWidth=1.25;
   ctx.moveTo(anchorX,mid);ctx.lineTo(right+3,mid);ctx.lineTo(right+11,pos);ctx.stroke();
  }
 }
 return {empty,paint,annotate,reset,readout};
}
