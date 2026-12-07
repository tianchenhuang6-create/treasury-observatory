// Source and reconciliation tables are constructed on first opening.
export function disclosure(ui,label,build){
 const details=ui.el('details','archive topic-disclosure');
 details.append(ui.el('summary','',label));
 details.addEventListener('toggle',()=>{
  if(details.open&&details.children.length===1)details.append(build());
 });
 return details;
}

export function chartPair(ui,...charts){
 const row=ui.el('div','topic-pair');
 row.append(...charts);
 return row;
}
