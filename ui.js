import {maturityBands} from './maturity-bands.js';
export const colors=['#087e71','#c08026','#435f86','#a24a51','#8773a8','#357c99','#727838','#bd704f','#52605f','#907154'];
export function el(tag,cls='',text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node}
export function stack(...nodes){const s=el('div','stack');s.append(...nodes.filter(Boolean));return s}
export function section(title,subtitle,...nodes){const s=el('section','section'),h=el('div','section-head');h.append(el('h2','',title));if(subtitle)h.append(el('p','sub',subtitle));s.append(h,...nodes.filter(Boolean));return s}
export function source(label,url){const a=el('a','source-link',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a}
export function fmt(n,digits=2){return n==null||n===''||!Number.isFinite(Number(n))?'—':Number(n).toLocaleString('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:digits})}
export const note=t=>el('p','note',t);
export function kpis(items){const group=el('div','kpis');for(const {label,value,unit,detail} of items){const card=el('div','kpi'),line=el('div','kpi-line');line.append(el('strong','kpi-value',value??'—'),el('span','kpi-unit',unit));card.append(el('div','kpi-label',label),line,el('div','kpi-detail',detail));group.append(card)}return group}
function btn(label,fn,cls=''){const b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b}
function csv(title,records){const escape=v=>{let s=String(v??'');if(/^[=+@\t\r]/.test(s)&&!Number.isFinite(Number(s)))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};const data='\uFEFF'+records.map(r=>r.map(escape).join(',')).join('\r\n'),url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'})),a=el('a');a.href=url;a.download=title.replace(/[\\/:*?"<>|]/g,'-')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)}
export function table({title,subtitle,columns,rows,pageSize=12}){const card=el('article','card table-card');card.append(el('h3','',title));if(subtitle)card.append(el('p','sub',subtitle));const controls=el('div','table-controls'),search=el('input');search.type='search';search.placeholder='搜索表中记录';search.setAttribute('aria-label','搜索'+title);const find=()=>search.value.trim().toLowerCase();let filtered=rows,page=0;
controls.append(search,btn('导出 CSV',()=>csv(title,[columns,...filtered]),'link-btn'));
const scroll=el('div','scroll'),t=el('table'),head=el('thead'),hr=el('tr'),body=el('tbody');
const sample=rows.slice(0,64);
const numeric=columns.map((name,j)=>{
 const values=sample.map(row=>row[j]).filter(v=>v!=null&&v!==''&&v!=='—');
 return values.length>0&&!/CUSIP|代码/.test(name)&&values.every(v=>/^[+−-]?[\d,]+(?:\.\d+)?(?:\s*(?:%|倍|bp|亿美元|基点|只|年))?$/.test(String(v)));
});
for(const [j,c] of columns.entries()){const th=el('th',numeric[j]?'numeric':'',c);th.scope='col';hr.append(th)}
t.setAttribute('aria-label',title);head.append(hr);t.append(head,body);scroll.append(t);
const pager=el('div','pager'),info=el('span','meta'),tools=el('div','tools'),back=btn('上一页',()=>{page--;paint()}),next=btn('下一页',()=>{page++;paint()});
tools.append(back,next);pager.append(info,tools);
function paint(){
 const n=filtered.length;page=Math.max(0,Math.min(page,Math.ceil(n/pageSize)-1));body.replaceChildren();
 for(const r of filtered.slice(page*pageSize,(page+1)*pageSize)){
  const tr=el('tr');
  for(const [j,v] of r.entries()){
   const str=v==null?'—':String(v);
   tr.append(el('td',numeric[j]?'numeric':str.length>21?'long':'',str));
  }
  body.append(tr);
 }
 info.textContent=n===0?'没有匹配的记录':n<=pageSize?'共 '+n+' 条':'第 '+(page*pageSize+1)+'–'+Math.min(n,(page+1)*pageSize)+' 条，共 '+n.toLocaleString('zh-CN')+' 条';
 tools.hidden=n<=pageSize;back.disabled=page===0;next.disabled=(page+1)*pageSize>=n;
}
search.oninput=()=>{const q=find();filtered=q?rows.filter(r=>r.some(v=>String(v??'').toLowerCase().includes(q))):rows;page=0;paint()};card.append(controls,scroll,pager);paint();return card}
const day=86400000;
function iso(s){return s?.length===7?s+'-01':s}
function nice(n){const pow=10**Math.floor(Math.log10(n||1)),x=n/pow;return (x<=1?1:x<=2?2:x<=2.5?2.5:x<=5?5:10)*pow}
let chartId=0;
// Keep reported amounts separate from their cumulative plot positions.
function visibleLayers(series,enabled,stacked,count){
 let baseline=stacked?Array(count).fill(0):null;
 const layers=[];
 series.forEach((line,j)=>{
  if(!enabled[j])return;
  const values=baseline?baseline.map((base,i)=>
   Number.isFinite(base)&&Number.isFinite(line.values[i])?base+line.values[i]:null
  ):line.values;
  layers.push({name:line.name,color:line.color||colors[j%colors.length],raw:line.values,values,baseline});
  if(stacked)baseline=values;
 });
 return layers;
}
function fillLayer(ctx,indices,layer,x,y){
 // Draw each uninterrupted run independently so a missing balance leaves a gap.
 let at=0;
 while(at<indices.length){
  const start=at;
  ctx.beginPath();
  while(at<indices.length&&Number.isFinite(layer.values[indices[at]])){
   const i=indices[at];
   if(at===start)ctx.moveTo(x(i),y(layer.values[i]));else ctx.lineTo(x(i),y(layer.values[i]));
   at++;
  }
  if(at>start){
   for(let j=at-1;j>=start;j--){const i=indices[j];ctx.lineTo(x(i),y(layer.baseline[i]))}
   ctx.closePath();ctx.fill();
  }
  at++;
 }
}
function paintLines(ctx,layers,indices,x,y,lineWidth){
 for(const layer of layers){
  if(layer.baseline){
   ctx.save();ctx.globalAlpha=.22;ctx.fillStyle=layer.color;
   fillLayer(ctx,indices,layer,x,y);ctx.restore();
  }
 }
 for(const layer of layers){
  ctx.beginPath();ctx.lineWidth=lineWidth;ctx.strokeStyle=layer.color;
  let connected=false;
  for(const i of indices){
   const v=layer.values[i];
   if(!Number.isFinite(v)){connected=false;continue}
   if(connected)ctx.lineTo(x(i),y(v));else ctx.moveTo(x(i),y(v));connected=true;
  }
  ctx.stroke();
  if(indices.length===1&&Number.isFinite(layer.values[indices[0]])){
   const i=indices[0];ctx.fillStyle=layer.color;ctx.beginPath();ctx.arc(x(i),y(layer.values[i]),3,0,2*Math.PI);ctx.fill();
  }
 }
}
function timeNavigator({title,dates,times,stacked,plotId,change}){
 const days=[...new Set(dates)];
 const stamps=days.map(d=>Date.parse(d+'T00:00:00Z'));
 const last=days.length-1;
 if(last<1)return null;
 const min=stamps[0],span=stamps[last]-min;
 const clamp=(n,low,high)=>Math.max(low,Math.min(high,n));
 function nearest(stamp){
  let low=0,high=last;
  while(low<high){const mid=Math.floor((low+high)/2);if(stamps[mid]<stamp)low=mid+1;else high=mid}
  return low&&stamp-stamps[low-1]<=stamps[low]-stamp?low-1:low;
 }
 const node=el('div','timeline');
 node.setAttribute('role','group');node.setAttribute('aria-label',title+'的时间区间');
 const track=el('div','timeline-track'),preview=el('canvas','timeline-preview');
 preview.setAttribute('aria-hidden','true');
 const makeSlider=(className,label)=>{
  const s=el('div',className);
  s.tabIndex=0;s.setAttribute('role','slider');s.setAttribute('aria-label',title+' · '+label);
  s.setAttribute('aria-controls',plotId);s.setAttribute('aria-orientation','horizontal');
  return s;
 };
 const left=makeSlider('timeline-handle','起始日期'),right=makeSlider('timeline-handle','结束日期');
 left.dataset.edge='start';right.dataset.edge='end';
 const window=makeSlider('timeline-window','平移所选区间');
 track.append(preview,left,window,right);
 const labels=el('div','timeline-labels');
 labels.append(el('span','',days[0]),el('span','timeline-help','拖动两端缩放，拖动中间平移'),el('span','',days[last]));
 node.append(track,labels);
 let drag=null,startIdx=0,endIdx=last,fromTime=min,toTime=stamps[last];
 const value=(slider,lo,hi,index,text)=>{
  slider.setAttribute('aria-valuemin',lo);slider.setAttribute('aria-valuemax',hi);
  slider.setAttribute('aria-valuenow',index);slider.setAttribute('aria-valuetext',text);
 };
 function update(start,end){
  fromTime=Date.parse(start+'T00:00:00Z');toTime=Date.parse(end+'T00:00:00Z');
  startIdx=nearest(fromTime);endIdx=nearest(toTime);
  track.style.setProperty('--start',100*(fromTime-min)/span+'%');
  track.style.setProperty('--end',100*(toTime-min)/span+'%');
  value(left,0,endIdx,startIdx,start);value(right,startIdx,last,endIdx,end);
  value(window,0,last-(endIdx-startIdx),startIdx,start+' 至 '+end);
 }
 function position(event){
  const rect=track.getBoundingClientRect();
  return min+(event.clientX-rect.left)*span/Math.max(1,rect.width);
 }
 function move(event){
  if(!drag||drag.id!==event.pointerId)return;
  const delta=position(event)-drag.anchor;
  if(drag.part===window){
   const width=drag.end-drag.start;
   const a=clamp(nearest(drag.base+delta),0,last-width);
   change(days[a],days[a+width]);
  }else if(drag.part===left){
   const a=clamp(nearest(drag.base+delta),0,drag.end);
   change(days[a],days[drag.end]);
  }else{
   const b=clamp(nearest(drag.base+delta),drag.start,last);
   change(days[drag.start],days[b]);
  }
 }
 track.onpointerdown=event=>{
  if(event.button!==0||drag)return;
  const stamp=position(event);
  let part=event.target.closest('[role="slider"]');
  if(!part)part=stamp<=fromTime?left:right;
  part.focus({preventScroll:true});
  const base=part===right?toTime:fromTime;
  drag={part,id:event.pointerId,anchor:stamp,base,start:startIdx,end:endIdx};
  // A click in either outside margin moves its nearest endpoint to that date.
  if(!event.target.closest('[role="slider"]')){drag.base=stamp;move(event)}
  track.setPointerCapture(event.pointerId);track.classList.add('is-dragging');
 };
 track.onpointermove=move;
 function finish(event){
  if(!drag||event.pointerId!==drag.id)return;
  drag=null;track.classList.remove('is-dragging');
  if(track.hasPointerCapture(event.pointerId))track.releasePointerCapture(event.pointerId);
 }
 track.onpointerup=event=>{if(drag&&event.pointerId===drag.id&&position(event)!==drag.anchor)move(event);finish(event)};
 track.onpointercancel=finish;track.onlostpointercapture=finish;
 for(const s of [left,window,right]){
  s.onkeydown=event=>{
   const steps={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageUp:Math.max(1,Math.round(last/10)),PageDown:-Math.max(1,Math.round(last/10))};
   if(!Object.hasOwn(steps,event.key)&&event.key!=='Home'&&event.key!=='End')return;
   event.preventDefault();
   const lo=s===right?startIdx:0,hi=s===left?endIdx:s===window?last-(endIdx-startIdx):last;
   const current=s===right?endIdx:startIdx;
   const dest=event.key==='Home'?lo:event.key==='End'?hi:clamp(current+steps[event.key],lo,hi);
   if(s===left)change(days[dest],days[endIdx]);
   else if(s===right)change(days[startIdx],days[dest]);
   else change(days[dest],days[dest+endIdx-startIdx]);
  };
 }
 const allIndices=times.map((_,i)=>i);
 function draw(layers){
  const width=Math.round(preview.clientWidth),height=preview.clientHeight;if(!width||!height)return;
  const dpr=Math.min(globalThis.devicePixelRatio||1,2);
  preview.width=Math.round(width*dpr);preview.height=Math.round(height*dpr);
  const ctx=preview.getContext('2d');ctx.scale(dpr,dpr);
  let lo=Infinity,hi=-Infinity;
  for(const layer of layers)for(const v of layer.values)if(Number.isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}
  if(!Number.isFinite(lo))return;
  if(stacked)lo=0;
  const x=i=>width*(times[i]-min)/span;
  const y=v=>hi===lo?height/2:height-3-(v-lo)*(height-6)/(hi-lo);
  paintLines(ctx,layers,allIndices,x,y,1);
 }
 return {node,update,draw};
}
export function chart({title,subtitle='',unit='',dates=[],series=[],height=272,periods=true,initial='全部',digits=2,onRangeChange,showLegend=true,stacked=false,maturityTotals}){
 const card=el('article','card chart-card'),heading=el('div','chart-head'),label=el('div');label.append(el('h3','',title));if(subtitle)label.append(el('p','sub',subtitle));heading.append(label);card.append(heading);
 const times=dates.map(d=>Date.parse(iso(d)+'T00:00:00Z')),validDates=times.filter(Number.isFinite);if(!validDates.length){card.append(note('此时间段暂无观测。'));return card}
 const legend=el('div','legend'),controls=el('div','tools'),toolbar=el('div','chart-toolbar');if(showLegend)toolbar.append(legend);toolbar.append(controls);card.append(toolbar);
 const plot=el('div','plot'),canvas=el('canvas'),tip=el('div','tip');tip.hidden=true;canvas.tabIndex=0;canvas.setAttribute('role','img');canvas.setAttribute('aria-label',title+'。方向键逐期查看，CSV 可下载图中数据。');canvas.style.height=height+'px';plot.append(canvas,tip);
 const foot=el('div','chart-foot'),rangeText=el('span','meta'),form=el('div','range-form');form.hidden=true;const ds=dates.map(iso),from=el('input'),to=el('input');for(const input of [from,to]){input.type='date';input.min=ds[0];input.max=ds.at(-1)}from.setAttribute('aria-label',title+'起始日期');to.setAttribute('aria-label',title+'结束日期');from.value=ds[0];to.value=ds.at(-1);form.append('起',from,'止',to);
 canvas.id='series-plot-'+(++chartId);
 const bands=maturityTotals?maturityBands({el,fmt,card,canvas,plot,series,dates:ds,totals:maturityTotals,draw}):null;
 const enabled=series.map(()=>true),keys=new Map();let indices=[],picked=-1,coords=null,chosen='全部',mouseY=40,range=null;
 let layers=visibleLayers(series,enabled,stacked,dates.length);
 const totalLabel=()=>layers.length===series.length?'合计':'所选期限合计';
 const navigator=timeNavigator({title,dates:ds,times,stacked,plotId:canvas.id,change:(start,end)=>apply(start,end,'自选')});
 const updatePressed=()=>keys.forEach((v,k)=>v.setAttribute('aria-pressed',String(chosen===k)));
 function apply(start,end,name,notify=true){
  if(typeof start!=='string'||typeof end!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||start>end)return;
  const bound=d=>d<ds[0]?ds[0]:d>ds.at(-1)?ds.at(-1):d;
  start=bound(start);end=bound(end);
  const changed=!range||range.start!==start||range.end!==end;
  from.value=start;to.value=end;to.setCustomValidity('');chosen=name;updatePressed();
  if(!changed)return;
  range={start,end};indices=[];for(let i=0;i<ds.length;i++)if(ds[i]>=start&&ds[i]<=end)indices.push(i);
  picked=-1;tip.hidden=true;bands?.reset();
  rangeText.textContent=indices.length?ds[indices[0]]+' 至 '+ds[indices.at(-1)]+' · '+indices.length.toLocaleString('zh-CN')+' 期':'所选区间暂无观测';
  navigator?.update(start,end);draw();if(notify)onRangeChange?.({...range});
 }
 card.getDateRange=()=>range&&{...range};card.setDateRange=r=>{if(r)apply(r.start,r.end,'自选',false)};
 function preset(k,notify=true){if(k==='自选'){form.hidden=!form.hidden;if(!form.hidden)from.focus();return}form.hidden=true;let start=ds[0];if(k!=='全部'){const d=new Date(times.at(-1));d.setUTCFullYear(d.getUTCFullYear()-({'近1年':1,'近3年':3,'近5年':5}[k]||1));start=d.toISOString().slice(0,10)}apply(start,ds.at(-1),k,notify)}
 function custom(){if(!from.value||!to.value)return;to.setCustomValidity(from.value>to.value?'结束日期早于起始日期':'');if(!from.reportValidity()||!to.reportValidity())return;apply(from.value,to.value,'自选')}
 from.onchange=custom;to.onchange=custom;
 if(showLegend)for(const [i,s] of series.entries()){const b=btn(s.name,()=>{enabled[i]=!enabled[i];b.setAttribute('aria-pressed',String(enabled[i]));layers=visibleLayers(series,enabled,stacked,dates.length);bands?.reset();draw();navigator?.draw(layers)});const sw=el('span','swatch');sw.style.background=s.color||colors[i%colors.length];b.prepend(sw);b.setAttribute('aria-pressed','true');legend.append(b)}
 if(periods!==false){for(const k of ['近1年','近3年','近5年','全部','自选']){if(k.startsWith('近')&&times.at(-1)-times[0]<({'近1年':350,'近3年':1050,'近5年':1750}[k])*day)continue;const b=btn(k,()=>preset(k));keys.set(k,b);controls.append(b)}}
 function exportValues(){
  const columns=stacked?layers.map(layer=>({name:layer.name,values:layer.raw})):series;
  if(stacked&&layers.length)columns.push({name:totalLabel(),values:layers.at(-1).values});
  csv(title,[['日期',...columns.map(c=>c.name+(unit?'（'+unit+'）':''))],
   ...indices.map(i=>[ds[i],...columns.map(c=>c.values[i])])]);
 }
 const exp=btn('导出图表数据',exportValues,'link-btn');foot.append(rangeText,exp);card.append(form,plot);if(bands)card.append(bands.readout);if(navigator)card.append(navigator.node);card.append(foot);
 function draw(){const w=canvas.clientWidth,h=height;if(w<30)return;const dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);ctx.font='12px "Segoe UI","Microsoft YaHei",sans-serif';ctx.textBaseline='middle';const left=w<440?52:61,right=w-(bands?(w<520?72:155):18),top=29,bottom=h-29;let lo=Infinity,hi=-Infinity;for(const layer of layers)for(const i of indices){const v=layer.values[i];if(Number.isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}}if(!Number.isFinite(lo)){ctx.fillStyle='#526665';ctx.fillText('暂无可显示的数据',left,h/2);coords=null;tip.hidden=true;bands?.empty();return}if(stacked)lo=0;if(hi===lo){const pad=Math.abs(lo)*.04||.1;if(!stacked)lo-=pad;hi+=pad}const step=nice((hi-lo)/(bands?7:4)),y0=Math.floor(lo/step)*step,y1=Math.ceil(hi/step)*step;const first=times[indices[0]],last=times[indices.at(-1)],x=i=>last===first?(left+right)/2:left+(times[i]-first)/(last-first)*(right-left),y=v=>bottom-(v-y0)/(y1-y0)*(bottom-top);coords={left,right,x};ctx.fillStyle='#536a68';ctx.fillText(unit,4,10);
 for(let n=0;n<=Math.round((y1-y0)/step);n++){const val=y0+n*step,yy=y(val);ctx.beginPath();ctx.strokeStyle=Math.abs(val)<step/1e6?'#9cafa9':'#dfe7e3';ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.textAlign='right';ctx.fillStyle='#607571';ctx.fillText(Number(val.toFixed(6)).toLocaleString('zh-CN',{maximumFractionDigits:4}),left-6,yy)}ctx.textAlign='center';
 const tickN=Math.min(indices.length,w<450?3:6);for(let j=0;j<tickN;j++){const i=indices[Math.round((indices.length-1)*j/Math.max(1,tickN-1))];ctx.textAlign=j===0?'left':j===tickN-1?'right':'center';const dateLabel=last-first>7*365*day?ds[i].slice(0,4):last-first>130*day?ds[i].slice(0,7):ds[i].slice(5);ctx.fillText(dateLabel,x(i),h-11)}
 ctx.save();ctx.beginPath();ctx.rect(left-2,top-2,right-left+4,bottom-top+4);ctx.clip();
 if(bands){
  bands.paint(ctx,layers,indices,x,y,fillLayer);ctx.restore();
  bands.annotate(ctx,layers,indices,left,right,top,bottom,x,y);return;
 }
 paintLines(ctx,layers,indices,x,y,2.15);
 if(picked>=0){const i=indices[picked],xx=x(i);ctx.beginPath();ctx.setLineDash([3,3]);ctx.strokeStyle='#6b827a';ctx.moveTo(xx,top);ctx.lineTo(xx,bottom);ctx.stroke();ctx.setLineDash([]);const lines=[ds[i]];
 const display=value=>fmt(value,digits)+(unit?' '+unit:'');
 if(stacked)lines.push(totalLabel()+'   '+display(layers.at(-1)?.values[i]));
 for(const layer of layers){
  lines.push(layer.name+'   '+display(layer.raw[i]));
  if(Number.isFinite(layer.values[i])){
   ctx.fillStyle=layer.color;ctx.beginPath();ctx.arc(xx,y(layer.values[i]),3,0,Math.PI*2);ctx.fill();
  }
 }
 tip.textContent=lines.join('\n');tip.hidden=false;tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,xx+12))+'px';tip.style.top=Math.max(0,Math.min(mouseY,h-tip.offsetHeight))+'px'}ctx.restore()}
 if(!bands){
 canvas.onpointermove=e=>{if(!coords)return;const rect=canvas.getBoundingClientRect(),xx=e.clientX-rect.left;mouseY=e.clientY-rect.top+10;let lo=0,hi=indices.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(coords.x(indices[mid])<xx)lo=mid+1;else hi=mid}picked=lo>0&&Math.abs(coords.x(indices[lo-1])-xx)<Math.abs(coords.x(indices[lo])-xx)?lo-1:lo;draw()};
 const clear=()=>{picked=-1;tip.hidden=true;draw()};canvas.onpointerleave=clear;canvas.onblur=clear;canvas.onkeydown=e=>{if(e.key==='Escape'){clear();return}if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)||!indices.length)return;e.preventDefault();picked=e.key==='Home'?0:e.key==='End'?indices.length-1:Math.max(0,Math.min(indices.length-1,picked+(e.key==='ArrowLeft'?-1:1)));draw()};
 }
 preset(initial,false);const resize=new ResizeObserver(()=>{draw();navigator?.draw(layers)});resize.observe(canvas);card.disposeChart=()=>resize.disconnect();return card
}
