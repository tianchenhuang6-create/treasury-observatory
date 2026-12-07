"""Refresh the tracker's 10-year ACM and TIPS data. Python 3.9+, no packages."""
import argparse
import calendar
import csv
import datetime as dt
import io
import json
import math
import os
import shutil
import subprocess
import tempfile
import urllib.request
from bisect import bisect_right
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from acm_biff import read_daily


ACM = "https://www.newyorkfed.org/medialibrary/media/research/data_indicators/ACMTermPremium.xls"
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10,DFII10,T10YIE&cosd=2020-12-31"
ROOT = Path(__file__).resolve().parents[1]
FIELDS = ("fit", "rn", "tp", "nominal", "real", "inflation")


def download(url, path):
    request = urllib.request.Request(url, headers={"User-Agent": "USTreasuryTracker/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            path.write_bytes(response.read())
    except OSError:
        # Some installations use Node's configured trust store and network route.
        if not shutil.which("node"):
            raise
        script = """const fs=require('node:fs/promises');
          (async()=>{const r=await fetch(process.argv[1],{signal:AbortSignal.timeout(180000)});
          if(!r.ok)throw new Error('HTTP '+r.status);
          await fs.writeFile(process.argv[2],Buffer.from(await r.arrayBuffer()));})()
          .catch(e=>{console.error(e.message);process.exitCode=1;});"""
        subprocess.run(["node", "-e", script, url, str(path)], check=True, timeout=190)


def shift_months(date, months):
    year, month0 = divmod(date.year * 12 + date.month - 1 + months, 12)
    month = month0 + 1
    return dt.date(year, month, min(date.day, calendar.monthrange(year, month)[1]))


def parse_fred(content):
    rows = {}
    for raw in csv.DictReader(io.StringIO(content.decode("utf-8-sig"))):
        date = dt.date.fromisoformat(raw["observation_date"]).isoformat()
        if date in rows:
            raise ValueError("Duplicate FRED date " + date)
        values = [float(raw[k]) if raw[k] not in ("", ".") else None
                  for k in ("DGS10", "DFII10", "T10YIE")]
        if not all(v is None or math.isfinite(v) for v in values):
            raise ValueError("Invalid FRED observation on " + date)
        rows[date] = values
    return rows


def difference(start, end):
    return {k:round((end[k] - start[k]) * 100, 8) for k in FIELDS}


def calculate(acm, fred, as_of):
    good_dates = sorted(d for d in acm.keys() & fred.keys()
                        if "2020-12-31" <= d <= as_of and None not in fred[d][:2])
    rows = []
    for day in good_dates:
        fit, rn, tp = acm[day]
        nominal, real, bei = fred[day]
        rows.append(dict(date=day, fit=fit, rn=rn, tp=tp, nominal=nominal, real=real,
                         inflation=round(nominal-real, 8), bei=bei))
    if len(rows) < 1250:
        raise ValueError("Too few common daily observations")
    err_model = max(abs(r["fit"] - r["rn"] - r["tp"])*100 for r in rows)
    err_market = max(abs(r["inflation"] - r["bei"])*100 for r in rows if r["bei"] is not None)
    if err_model > 0.0001 or err_market > 0.011:
        raise ValueError(f"ACM/TIPS reconciliation failed ({err_model}, {err_market} bp)")

    last = rows[-1]
    end = dt.date.fromisoformat(last["date"])
    targets = [
        ("5y", "近五年", shift_months(end, -60)), ("from2021", "2021年末以来", dt.date(2021, 12, 31)),
        ("1y", "近一年", shift_months(end, -12)), ("ytd", "年初至今", dt.date(end.year-1,12,31)),
        ("3m", "近三个月", shift_months(end, -3)), ("1m", "近一个月", shift_months(end, -1)),
    ]
    windows = []
    for ident, label, target in targets:
        index = bisect_right(good_dates, target.isoformat()) - 1
        if index < 0 or (target - dt.date.fromisoformat(good_dates[index])).days > 10:
            raise ValueError("Missing window baseline " + str(target))
        start = rows[index]
        windows.append(dict(id=ident, name=label, start=start["date"], target=target.isoformat(),
                            end=last["date"], count=len(rows)-index, **difference(start, last)))

    latest_by_source = {"acm":max(d for d in acm if d <= as_of)}
    for i, key in enumerate(("nominal", "real", "bei")):
        latest_by_source[key] = max(d for d in fred if d <= as_of and fred[d][i] is not None)
    return dict(schemaVersion=1, retrievedAt=dt.datetime.now(dt.timezone.utc).isoformat(),
                latest=last["date"], sourceLatest=latest_by_source, rows=rows, windows=windows,
                checks={"modelMaxErrorBp": err_model, "breakevenMaxErrorBp": err_market},
                sources={"acm":ACM, "fred":FRED+"&coed="+as_of})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    parser.add_argument("--as-of", default=today.isoformat(), type=dt.date.fromisoformat)
    parser.add_argument("--out-dir", type=Path, default=ROOT/"dist"/"data")
    parser.add_argument("--acm-file", type=Path, help="Use a previously downloaded official workbook")
    parser.add_argument("--fred-file", type=Path, help="Use a previously downloaded FRED CSV")
    args = parser.parse_args()
    as_of = args.as_of.isoformat()
    with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(max_workers=2) as pool:
        acm_file = args.acm_file or Path(tmp)/"daily.xls"
        fred_file = args.fred_file or Path(tmp)/"daily.csv"
        jobs = []
        if not args.acm_file:
            jobs.append(pool.submit(download, ACM, acm_file))
        if not args.fred_file:
            jobs.append(pool.submit(download, FRED+"&coed="+as_of, fred_file))
        for job in jobs:
            job.result()
        snapshot = calculate(read_daily(acm_file.read_bytes()), parse_fred(fred_file.read_bytes()), as_of)

    args.out_dir.mkdir(parents=True, exist_ok=True)
    output = args.out_dir/"acm.json"
    if output.exists():
        prior = json.loads(output.read_text("utf-8"))
        if snapshot["latest"] < prior["latest"]:
            raise ValueError("Source common date regressed, retaining previous snapshot")
    payload = json.dumps(snapshot, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    with tempfile.NamedTemporaryFile(mode="w",encoding="utf-8",delete=False, dir=args.out_dir) as tmp:
        tmp.write(payload)
        tmp_path = Path(tmp.name)
    try:
        os.replace(tmp_path, output)
    finally:
        tmp_path.unlink(missing_ok=True)
    print(json.dumps(dict(latest=snapshot["latest"], sourceLatest=snapshot["sourceLatest"],
                          rows=len(snapshot["rows"]), checks=snapshot["checks"])))


if __name__ == "__main__":
    main()
