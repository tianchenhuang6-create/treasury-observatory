// Keep the comparison when navigating between the overview and TIC pages in this tab.
const comparisonState = { keys: null, range: null, period: null };

const countryColors = new Map([
  ['Japan', '#2f75b5'], ['United Kingdom', '#d17a25'], ['China, Mainland', '#56834f'],
  ['Belgium', '#825a9b'], ['Cayman Islands', '#157f87'], ['Canada', '#b84b5d'],
  ['Luxembourg', '#9c673e'], ['Ireland', '#7c882f'], ['France', '#a34e8d'], ['Taiwan', '#536878']
]);

function colorFor(group) {
  if (countryColors.has(group.key)) return countryColors.get(group.key);
  // The official numeric place code is stable when the rank or selection changes.
  const hue = (Number(group.code) * 137.508) % 360;
  return `hsl(${hue.toFixed(2)} 58% 38%)`;
}

function isIndividualPlace(group) {
  return /^[1-6]\d{4}$/.test(group.code)
    && !/^(?:Total\b|All\b|Other\b|Memo\b|Of Which\b|Grand Total\b)/i.test(group.key);
}

function amount(group, month) {
  const value = group?.series[month]?.[0];
  return Number.isFinite(value) ? value : null;
}

function makeButton(ui, text, cls, action) {
  const button = ui.el('button', cls, text);
  button.type = 'button';
  button.addEventListener('click', action);
  return button;
}

export function holdingsComparison(ui, data, { growth = false } = {}) {
  const { latest, overview } = data;
  const dates = overview.dates;
  const months = dates.map(date => date.slice(0, 7));
  const total = data.groups.find(group => group.key === 'Grand Total');
  const countries = data.groups.filter(isIndividualPlace).sort((a, b) => {
    const difference = (amount(b, latest) ?? -1) - (amount(a, latest) ?? -1);
    return difference || a.name.localeCompare(b.name, 'zh-CN');
  });
  const eligible = new Set(countries.filter(g => months.some(m => amount(g, m) !== null)).map(g => g.key));
  const leaders = overview.top10.map(row => row.key).filter(key => eligible.has(key));
  const selected = new Set((comparisonState.keys ?? leaders).filter(key => eligible.has(key)));
  if (comparisonState.period !== latest) {
    comparisonState.range = null;
    comparisonState.period = latest;
  }

  const region = ui.el('section', 'holdings-comparison');
  region.setAttribute('aria-label', '分国家和地区比较持仓');
  const controls = ui.el('div', 'holdings-controls');
  const controlTop = ui.el('div', 'holdings-control-top');
  const heading = ui.el('div', 'holdings-heading');
  heading.append(ui.el('h3', '', '分国家和地区比较'), ui.el('p', 'sub', '默认按 '+latest+' 月末余额选取前十持有地。'));
  const actions = ui.el('div', 'holdings-actions');
  const toggle = makeButton(ui, '选择国家或地区', 'holdings-picker-toggle', () => setPicker(picker.hidden));
  const reset = makeButton(ui, '恢复前十', '', () => {
    selected.clear();
    leaders.forEach(key => selected.add(key));
    comparisonState.keys = null;
    update();
  });
  const clear = makeButton(ui, '清空选择', '', () => {
    selected.clear();
    comparisonState.keys = [];
    update();
  });
  actions.append(toggle, reset, clear);
  controlTop.append(heading, actions);

  const picker = ui.el('div', 'holdings-picker');
  const pickerId = 'holdings-filter-'+(++holdingsComparison.instanceCount);
  picker.id = pickerId;
  picker.hidden = true;
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', pickerId);
  const search = ui.el('input', 'holdings-search');
  search.type = 'search';
  search.placeholder = '搜索国家或地区';
  search.setAttribute('aria-label', '搜索国家或地区');
  const count = ui.el('span', 'holdings-count');
  count.setAttribute('aria-live', 'polite');
  const searchBar = ui.el('div', 'holdings-searchbar');
  searchBar.append(search, count);
  const options = ui.el('div', 'holdings-options');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-label', '国家和地区');
  const noMatch = ui.el('p', 'holdings-no-match', '没有匹配的国家或地区。');
  noMatch.hidden = true;
  picker.append(searchBar, options, noMatch);
  const checkboxes = new Map();
  for (const group of countries) {
    const label = ui.el('label', 'holdings-option');
    const box = ui.el('input');
    box.type = 'checkbox';
    box.value = group.key;
    box.setAttribute('aria-label', group.name);
    box.disabled = !eligible.has(group.key);
    box.addEventListener('change', () => {
      if (box.checked) selected.add(group.key);
      else selected.delete(group.key);
      comparisonState.keys = [...selected];
      update();
    });
    label.title = group.key;
    label.append(box, ui.el('span', '', group.name));
    if (box.disabled) label.append(ui.el('small', '', '期内未公布'));
    options.append(label);
    checkboxes.set(group.key, {box, label});
  }
  function filterOptions() {
    const query = search.value.trim().toLocaleLowerCase();
    let visible = 0;
    for (const group of countries) {
      const match = [group.name, group.key, group.code].some(text => text.toLowerCase().includes(query));
      checkboxes.get(group.key).label.hidden = !match;
      if (match) visible++;
    }
    noMatch.hidden = visible > 0;
    count.textContent = query ? '匹配 '+visible+' 项' : '可选 '+eligible.size+' 个持有地';
  }
  function setPicker(open) {
    picker.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) search.focus();
    else toggle.focus();
  }
  search.addEventListener('input', filterOptions);
  picker.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); setPicker(false); }
  });
  const selectedRow = ui.el('div', 'holdings-selected-row');
  const selectedText = ui.el('span', 'holdings-selected-count');
  selectedText.setAttribute('aria-live', 'polite');
  const chips = ui.el('div', 'holdings-chips');
  selectedRow.append(selectedText, chips);
  controls.append(controlTop, picker, selectedRow);
  const plots = ui.el('div', 'two holdings-plots');
  const empty = ui.el('p', 'note holdings-empty', '请选择至少一个国家或地区，以查看持仓金额和占比。');
  const extra = ui.el('details', 'archive holdings-growth');
  extra.append(ui.el('summary', '', '查看较期初变化率'));
  const extraBody = ui.el('div');
  extra.append(extraBody);
  const cards = new Set();
  function removeCharts(container) {
    for (const card of container.children) { card.disposeChart?.(); cards.delete(card); }
    container.replaceChildren();
  }
  function addChart(container, title, subtitle, metric) {
    const chosen = countries.filter(g => selected.has(g.key));
    const rows = chosen.map(group => {
      const base = amount(group, months[0]);
      return {
        name: group.name, color: colorFor(group), values: months.map(month => {
          const balance = amount(group, month);
          if (balance === null) return null;
          if (metric === 'amount') return balance;
          if (metric === 'growth') return base > 0 ? (balance-base)/base*100 : null;
          const denominator = amount(total, month);
          return denominator > 0 ? balance/denominator*100 : null;
        })
      };
    });
    let card;
    const changed = range => {
      if (!card) return;
      comparisonState.range = range;
      for (const other of cards) if (other !== card) other.setDateRange(range);
    };
    card = ui.chart({
      title, subtitle, dates, series: rows, height: 290,
      unit: metric === 'amount' ? '亿美元' : '%', digits: metric === 'share' ? 3 : 2,
      showLegend: false, onRangeChange: changed
    });
    cards.add(card);
    container.append(card);
    if (comparisonState.range) card.setDateRange(comparisonState.range);
  }
  function renderGrowth() {
    removeCharts(extraBody);
    if (growth && extra.open && selected.size) {
      addChart(extraBody, '持仓金额较期初变化率', '以 '+months[0]+' 月末持仓为基数，期初数据缺失或为零时留空。', 'growth');
    }
  }
  extra.addEventListener('toggle', renderGrowth);
  function update() {
    const chosen = countries.filter(g => selected.has(g.key));
    const focusedChip = document.activeElement?.closest('.holdings-chip');
    const oldIndex = [...chips.children].indexOf(focusedChip);
    for (const [key, {box}] of checkboxes) box.checked = selected.has(key);
    chips.replaceChildren();
    selectedText.textContent = '已选 '+chosen.length+' 个';
    for (const group of chosen) {
      const chip = makeButton(ui, '', 'holdings-chip', () => {
        selected.delete(group.key); comparisonState.keys = [...selected]; update();
      });
      chip.setAttribute('aria-label', '移除'+group.name);
      chip.title = '移除'+group.name;
      const swatch = ui.el('span', 'holdings-swatch');
      swatch.style.backgroundColor = colorFor(group);
      const icon = ui.el('span', 'holdings-remove', '×');
      icon.setAttribute('aria-hidden', 'true');
      chip.append(swatch, ui.el('span', '', group.name), icon);
      chips.append(chip);
    }
    if (oldIndex >= 0) (chips.children[Math.min(oldIndex, chips.children.length-1)] || toggle).focus();
    clear.disabled = !selected.size;
    empty.hidden = !!selected.size;
    extra.hidden = !selected.size;
    removeCharts(plots);
    if (selected.size) {
      addChart(plots, '美债持仓金额', 'TIC 月末余额，金额单位为亿美元。', 'amount');
      addChart(plots, '占外国持仓比例', '各持有地月末余额 ÷ 当月外国持有美债总额。', 'share');
    }
    renderGrowth();
  }
  region.append(controls, plots, empty);
  if (growth) region.append(extra);
  filterOptions();
  update();
  return region;
}
holdingsComparison.instanceCount = 0;
