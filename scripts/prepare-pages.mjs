import {createHash} from 'node:crypto';
import {copyFile, mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

// Only public assets and the active data release go into the Pages artifact.
const [source, destination] = process.argv.slice(2).map(arg => path.resolve(arg));
if (!source || !destination || source === destination) throw Error('Usage: node scripts/prepare-pages.mjs <site-root> <empty-output>');
await mkdir(destination, {recursive:true});
if ((await readdir(destination)).length) throw Error('Output directory must be empty');
const entries = await readdir(source, {withFileTypes:true});
const assets = entries.filter(e => e.isFile() && (/\.(?:css|js|svg|html)$/.test(e.name) || e.name === '.nojekyll'));
if (!assets.some(e => e.name === 'index.html') || !assets.some(e => e.name === 'app.js')) throw Error('Missing site entry point');
const data = path.join(source, 'data');
const json = async filename => JSON.parse(await readFile(path.join(data, filename), 'utf8'));
const datasets = ['core.json','acm.json','tic.json','fed.json'];
const [core, acm, tic, fed] = await Promise.all(datasets.map(json));
if (!core.stock?.length || !acm.rows?.length || !tic.countries?.length) throw Error('Incomplete dashboard snapshot');
if (!fed.rows?.length || fed.latest !== fed.rows.at(-1).date || !Number.isFinite(Date.parse(fed.checkedAt))) throw Error('Incomplete H.4.1 release');
for (const [i,row] of fed.rows.entries()) {
  if (new Date(row.date).getUTCDay()!==3 || (i && row.date<=fed.rows[i-1].date)
    || !['total','treasuries','mbs','reserves','tga','rrp','currency'].every(key=>Number.isFinite(row[key]) && row[key]>=0)
    || row.treasuries+row.mbs>row.total || row.reserves>row.total)
    throw Error('Invalid H.4.1 Wednesday: '+row.date);
}
if (!/^core-stock-[a-f0-9]{16}\.json$/.test(core.stockFile)) throw Error('Invalid stock filename');
const stock = await readFile(path.join(data, core.stockFile));
const hash = createHash('sha256').update(stock).digest('hex').slice(0, 16);
const rows = JSON.parse(stock);
if (core.stockFile !== 'core-stock-' + hash + '.json' || !rows.length) throw Error('Stock detail does not match the summary snapshot');
const {countMatrix} = await import(pathToFileURL(path.join(source, 'stock-counts.js')));
core.stockCountMatrix = countMatrix(core, rows);
const outData = path.join(destination, 'data');
await mkdir(outData);
for (const {name} of assets) {
  if (name !== 'index.html') await copyFile(path.join(source, name), path.join(destination, name));
}
for (const name of [...datasets,core.stockFile]) await copyFile(path.join(data,name),path.join(outData,name));

// Give slow or intermittent connections a single, consistent page response.
// Keep the ordinary files available for older browsers and manual refresh.
const readAsset = name => readFile(path.join(source, name), 'utf8');
const dataURL = (mime, text) => 'data:' + mime + ';base64,' + Buffer.from(text).toString('base64');
const imports = {};
let html = await readAsset('index.html');
for (const {name} of assets) {
  if (name.endsWith('.css')) {
    const css = await readAsset(name);
    html = html.replace('<link rel="stylesheet" href="./' + name + '">', () => '<style>' + css + '</style>');
  }
  if (name.endsWith('.js')) {
    // A data URL has no directory for relative imports. Give local modules
    // stable names for both the static imports and the on-demand views.
    const code = (await readAsset(name)).replace(
      /(\bfrom\s*|\bimport\s*\(\s*)(['"])\.\/([a-z0-9.-]+\.js)\2/gi,
      '$1$2treasury/$3$2'
    );
    imports['treasury/' + name] = dataURL('text/javascript', code);
  }
}
html = html.replace('./mark.svg', dataURL('image/svg+xml', await readAsset('mark.svg')));
const snapshot = JSON.stringify({core, acm, tic, fed}).replaceAll('<', '\\u003c');
const startup = [
  '<script type="application/json" id="treasury-snapshot">' + snapshot + '</script>',
  '<script type="importmap">' + JSON.stringify({imports}) + '</script>',
  '<script type="module">',
  'const entry = HTMLScriptElement.supports?.("importmap") ? "treasury/app.js" : "./app.js";',
  'import(entry).catch(() => {',
  '  const main = document.getElementById("main");',
  '  const retry = document.createElement("button");',
  '  retry.textContent = "重新加载";',
  '  retry.onclick = () => location.reload();',
  '  main.replaceChildren("看板加载失败，请使用新版浏览器打开。 ", retry);',
  '});',
  '</script>'
].join('\n');
const entryTag = '<script type="module" src="./app.js"></script>';
if (!html.includes(entryTag)) throw Error('Missing application script');
html = html.replace(entryTag, () => startup);
await writeFile(path.join(destination, 'index.html'), html);
console.log('Packaged', assets.length, 'site assets and five verified data files');
console.log('Debt', core.debt.date, '| Stock', core.stock.at(-1).date, '| ACM', acm.latest, '| TIC', tic.latest, '| H.4.1',fed.latest);
