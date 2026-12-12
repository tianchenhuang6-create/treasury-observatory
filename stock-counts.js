const limitsInYears = [1, 3, 5, 7, 10, 20];
const rowsBySnapshot = new WeakMap();

export function loadStockRows(snapshot) {
  let pending = rowsBySnapshot.get(snapshot);
  if (!pending) {
    pending = fetch(new URL('data/' + snapshot.stockFile, document.baseURI))
      .then(response => {
        if (!response.ok) throw new Error('逐券数据读取失败');
        return response.json();
      })
      .catch(error => { rowsBySnapshot.delete(snapshot); throw error; });
    rowsBySnapshot.set(snapshot, pending);
  }
  return pending;
}

// Use the same inclusive calendar-anniversary endpoints as the monthly statement.
function cutoffs(monthEnd) {
  const [year, month, day] = monthEnd.split('-').map(Number);
  return limitsInYears.map(years => {
    const last = new Date(Date.UTC(year + years, month, 0)).getUTCDate();
    return new Date(Date.UTC(year + years, month - 1, Math.min(day, last))).toISOString().slice(0, 10);
  });
}

export function countMatrix(data, details) {
  const products = new Map(data.productNames.map((name, i) => [name, i]));
  const months = new Map(data.stock.map(row => [row.date, {
    bounds: cutoffs(row.date), counts: data.productNames.map(() => Array(row.counts.length).fill(0))
  }]));
  for (const [date,, product,, maturity] of details) {
    const month = months.get(date);
    const index = products.get(product);
    if (!month || index === undefined || !maturity || maturity <= date) throw new Error('逐券口径不匹配');
    const bucket = month.bounds.findIndex(end => maturity <= end);
    month.counts[index][bucket < 0 ? month.bounds.length : bucket]++;
  }
  return data.stock.map(row => {
    const matrix = months.get(row.date).counts;
    if (matrix.some((m, t) => m.reduce((a,b) => a+b, 0) !== row.productCounts[t])
        || row.counts.some((n, b) => matrix.reduce((a, m) => a + m[b], 0) !== n))
      throw new Error('逐券数据与月末汇总不一致');
    return matrix;
  });
}

export function stockCounts(ui, data, buckets) {
  const {el} = ui;
  const card = el('section', 'card stock-counts');
  card.append(el('h3','','各剩余期限的存量券数'), el('p','sub','每只 CUSIP 每月计为一只。选择券种后，可同时查看多个剩余期限。'));
  const controls = el('div','count-controls');
  const productLabel = el('label','count-product','券种');
  const product = el('select');
  for (const name of ['全部券种', ...data.productNames]) {
    const option = el('option','',name.replace(/^([A-Z][A-Za-z]*)/, '$1 · '));
    option.value = name;
    product.append(option);
  }
  product.value = data.productNames.find(n => n.startsWith('Notes')) || data.productNames[0];
  productLabel.append(product);
  const terms = el('div','count-terms'), termLabel = el('span','','剩余期限');
  terms.setAttribute('role','group');terms.setAttribute('aria-label','选择图中显示的剩余期限');
  terms.append(termLabel);
  controls.append(productLabel,terms);
  const body = el('div','count-plot');
  card.append(controls,body);

  const chosen = new Set(), buttons = new Map();
  for (const [i,name] of ['各期限合计',...buckets].entries()) {
    const key = i-1, button = el('button','',name);
    button.type = 'button';
    button.onclick = () => {
      if (key < 0) chosen.clear();
      else if (chosen.has(key)) chosen.delete(key);
      else chosen.add(key);
      render();
    };
    terms.append(button); buttons.set(key,button);
  }
  let matrix = data.stockCountMatrix, dateRange, requestId = 0;
  async function render() {
    const version = ++requestId;
    for (const [key,b] of buttons) b.setAttribute('aria-pressed', String(key < 0 ? chosen.size === 0 : chosen.has(key)));
    body.querySelector('.chart-card')?.disposeChart?.();
    const keys = chosen.size ? [...chosen].sort((a,b) => a-b) : [-1];
    const name = product.value, productId = data.productNames.indexOf(name);
    if (productId >= 0 && chosen.size && !matrix) {
      body.replaceChildren(el('p','meta','正在读取按券种和期限分组的月末券数…'));
      try {
        const rows = await loadStockRows(data);
        if (requestId !== version || !card.isConnected) return;
        matrix = countMatrix(data,rows);
      } catch {
        rowsBySnapshot.delete(data);
        if (requestId === version && card.isConnected) {
          const retry = el('button','','重新读取逐券数据');retry.type='button';retry.onclick=render;
          body.replaceChildren(el('p','note','逐券明细暂时无法核对，请重试。'),retry);
        }
        return;
      }
    }
    const series = keys.map(b => ({
      name: name+' · '+(b<0?'各期限合计':buckets[b]), color: b<0 ? '#087e71' : ui.colors[b % ui.colors.length],
      values: data.stock.map((r,i) => b<0 ? (productId<0 ? r.count : r.productCounts[productId])
        : (productId<0 ? r.counts[b] : matrix[i][productId][b]))
    }));
    const chart = ui.chart({title:name+' · 存量券数',unit:'只',digits:0,dates:data.stock.map(r=>r.date),series,
      onRangeChange:r=>{dateRange=r}});
    if (dateRange) chart.setDateRange(dateRange);
    body.replaceChildren(chart);
  }
  product.onchange = render;
  render();
  return card;
}

