import {createHash} from 'node:crypto';
import {copyFile, mkdir, readFile, readdir} from 'node:fs/promises';
import path from 'node:path';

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
const [core, acm, tic] = await Promise.all(['core.json', 'acm.json', 'tic.json'].map(json));
if (!core.stock?.length || !acm.rows?.length || !tic.countries?.length) throw Error('Incomplete dashboard snapshot');
if (!/^core-stock-[a-f0-9]{16}\.json$/.test(core.stockFile)) throw Error('Invalid stock filename');
const stock = await readFile(path.join(data, core.stockFile));
const hash = createHash('sha256').update(stock).digest('hex').slice(0, 16);
if (core.stockFile !== 'core-stock-' + hash + '.json' || !JSON.parse(stock).length) throw Error('Stock detail does not match the summary snapshot');
const outData = path.join(destination, 'data');
await mkdir(outData);
for (const {name} of assets) await copyFile(path.join(source, name), path.join(destination, name));
for (const name of ['core.json','acm.json','tic.json',core.stockFile]) await copyFile(path.join(data,name),path.join(outData,name));
console.log('Packaged', assets.length, 'site assets and four verified data files');
console.log('Debt', core.debt.date, '| Stock', core.stock.at(-1).date, '| ACM', acm.latest, '| TIC', tic.latest);
