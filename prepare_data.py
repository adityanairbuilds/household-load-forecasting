"""Download the UCI data and turn minute readings into daily kWh using SQLite."""
import argparse
import csv
import sqlite3
import urllib.request
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
URL = ('https://archive.ics.uci.edu/static/public/235/'
       'individual+household+electric+power+consumption.zip')


def prepare(archive):
    data_dir = ROOT / 'data'
    data_dir.mkdir(exist_ok=True)
    database = data_dir / 'readings.sqlite'
    with sqlite3.connect(database) as db, ZipFile(archive) as zipped:
        db.execute('DROP TABLE IF EXISTS readings')
        db.execute('CREATE TABLE readings (day TEXT NOT NULL, minute TEXT NOT NULL, kw REAL, PRIMARY KEY(day, minute))')
        filename = next(name for name in zipped.namelist() if name.endswith('.txt'))
        import io
        with zipped.open(filename) as source:
            reader = csv.DictReader(io.TextIOWrapper(source), delimiter=';')
            rows = []
            for row in reader:
                day, month, year = row['Date'].split('/')
                date = f'{year}-{int(month):02d}-{int(day):02d}'
                value = row['Global_active_power'].strip()
                power = None if value in ('?', '') else float(value)
                rows.append((date, row['Time'], power))
                if len(rows) == 10000:
                    db.executemany('INSERT INTO readings VALUES (?, ?, ?)', rows)
                    rows.clear()
            db.executemany('INSERT INTO readings VALUES (?, ?, ?)', rows)
        query = (ROOT / 'daily.sql').read_text()
        result = db.execute(query)
        with (data_dir / 'daily.csv').open('w', newline='') as f:
            writer = csv.writer(f)
            writer.writerow([c[0] for c in result.description])
            writer.writerows(result)
    print('Wrote data/daily.csv. Raw readings are kept locally in data/readings.sqlite.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--archive', type=Path, default=ROOT / 'data' / 'household.zip')
    args = parser.parse_args()
    if not args.archive.exists():
        args.archive.parent.mkdir(parents=True, exist_ok=True)
        print('Downloading the UCI dataset (about 20 MB)...')
        urllib.request.urlretrieve(URL, args.archive)
    prepare(args.archive)
