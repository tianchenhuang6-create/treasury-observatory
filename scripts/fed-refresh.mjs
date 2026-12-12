// H.4.1, tables 1 and 5. All inputs are Wednesday *levels* in USD millions.
// WRESBAL / WTREGEN / WCURCIR are weekly averages and must not be mixed in.
import {readFile, mkdir, rename, writeFile, rm} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

// FRED's graph download accepts a maximum of twelve IDs per request.
const assets = {
  total:'WALCL', treasuries:'TREAST', mbs:'WSHOMCB', agency:'FEDDT',
  bills:'WSHOBL', loans:'WLCFLL', securities:'WSHOSHO',
  nominal:'WSHONBNL', tipsPrincipal:'WSHONBIIL', inflationCompensation:'WSHOICL'
};
const liabilities = {
  reserves:'WRBWFRBL', tga:'WDTGAL', rrp:'WLRRAL', currency:'WLFN',
  rrpForeign:'WLRRAFOIAL', rrpOther:'WLRRAOL'
};
const csvUrl = series => 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + Object.values(series).join(',');
const sources = {
  h41:'https://www.federalreserve.gov/releases/h41/current/',
  assets:csvUrl(assets), liabilities:csvUrl(liabilities)
};
const start = '2002-12-18', week = 7 * 86400000;
function check(condition, reason) {
  if (!condition) throw Error('H.4.1: ' + reason);
}

function parse(csv, series) {
  const [heading, ...lines] = csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  check(heading === ['observation_date', ...Object.values(series)].join(','), 'unexpected FRED columns');
  const entries = new Map(), keys = Object.keys(series);
  let previous;
  for (const line of lines) {
    const [date, ...fields] = line.split(',');
    if (date < start) continue;
    const day = new Date(date+'T00:00:00Z');
    check(day.getUTCDay() === 3 && day.toISOString().slice(0,10) === date && day <= new Date(),
      'invalid observation date '+date);
    check(previous ? day - previous === week : date === start, 'gap or duplicate week at '+date);
    check(fields.length === keys.length && fields.every(v=>/^\d+$/.test(v) && Number.isSafeInteger(+v)),
      'missing or invalid observation on '+date);
    entries.set(date, Object.fromEntries(keys.map((k,i)=>[k,+fields[i]])));
    previous = day;
  }
  check(entries.size >= 1200, 'truncated weekly history');
  return entries;
}

export function buildFed(assetCsv, liabilityCsv, previous) {
  const a = parse(assetCsv,assets), b = parse(liabilityCsv,liabilities);
  check(a.size === b.size, 'assets and liabilities updated on different weeks');
  const checks = {maxTreasuryDiffM:0, maxSecuritiesDiffM:0, maxRrpDiffM:0};
  const rows = [];
  for (const [date, asset] of a) {
    const {nominal,tipsPrincipal,inflationCompensation,...published} = asset;
    const {total,treasuries,bills,agency,mbs,securities} = asset;
    const liability = b.get(date), {rrp,rrpForeign,rrpOther} = liability;
    // Source figures are independently rounded to whole millions. Keep the
    // published total and calculate the non-bill residual to preserve additivity.
    const notesBonds = treasuries - bills;
    const t = Math.abs(notesBonds - nominal - tipsPrincipal - inflationCompensation);
    const s = Math.abs(securities - treasuries - mbs - agency);
    const r = Math.abs(rrp - rrpForeign - rrpOther);
    check(total > securities && notesBonds > 0 && t <= 2 && s <= 1 && r <= 1,
      'reconciliation failed on '+date);
    checks.maxTreasuryDiffM = Math.max(checks.maxTreasuryDiffM,t);
    checks.maxSecuritiesDiffM = Math.max(checks.maxSecuritiesDiffM,s);
    checks.maxRrpDiffM = Math.max(checks.maxRrpDiffM,r);
    const row = {date};
    for (const [k,v] of Object.entries({...published,notesBonds,...liability})) row[k] = v / 100;
    rows.push(row);
  }
  const latest = rows.at(-1).date;
  check(!previous?.latest || latest >= previous.latest, 'source regressed to '+latest);
  return {schemaVersion:1, first:start, latest, checkedAt:new Date().toISOString(),
    unit:'亿美元', frequency:'每周三时点', rows, checks, sources, series:{...assets,...liabilities}};
}

async function download(url) {
  const response = await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(30000)});
  check(response.ok,'FRED HTTP '+response.status);
  return response.text();
}

export async function refreshFed(output = fileURLToPath(new URL('../data/fed.json',import.meta.url))) {
  let previous;
  try { previous = JSON.parse(await readFile(output,'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  let fed;
  for(let attempt=1; attempt<=3; attempt++){
    try {
      const [a,b]=await Promise.all([download(sources.assets),download(sources.liabilities)]);
      fed=buildFed(a,b,previous);
      break;
    } catch(e) {
      if (attempt===3) throw e;
      await delay(1500*attempt);
    }
  }
  await mkdir(dirname(output),{recursive:true});
  const temp=output+'.'+randomUUID()+'.tmp';
  try {
    await writeFile(temp,JSON.stringify(fed));
    await rename(temp,output);
  } finally { await rm(temp,{force:true}); }
  return fed;
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const fed = await refreshFed(process.argv[2]);
  console.log('H.4.1',JSON.stringify({first:fed.first,weeks:fed.rows.length,latest:fed.rows.at(-1),checks:fed.checks}));
}
