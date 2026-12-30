import csv
import math
import sqlite3
import statistics
import unittest
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read_csv(path):
    with (ROOT / path).open(newline='') as f:
        return list(csv.DictReader(f))


class ForecastTests(unittest.TestCase):
    def check_metrics(self, metric, errors, covered, widths):
        expected = {
            'mae': statistics.mean(errors),
            'rmse': math.sqrt(statistics.mean(e * e for e in errors)),
            'coverage': statistics.mean(covered),
            'interval_width': statistics.mean(widths),
        }
        for key, value in expected.items():
            self.assertAlmostEqual(float(metric[key]), value, places=6)

    def test_sql_counts_and_units(self):
        with sqlite3.connect(':memory:') as db:
            db.execute('CREATE TABLE readings (day TEXT, minute TEXT, kw REAL)')
            rows = [('2024-01-01', str(i), 1.0) for i in range(1440)]
            rows += [('2024-01-02', str(i), 2.0) for i in range(1439)]
            rows += [('2024-01-02', '1439', None)]
            db.executemany('INSERT INTO readings VALUES (?, ?, ?)', rows)
            output = db.execute((ROOT / 'daily.sql').read_text()).fetchall()
        self.assertEqual(output[0], ('2024-01-01', 24.0, 1440, 1440, 1))
        self.assertEqual(output[1][2:], (1439, 1440, 0))

    def test_predictions_match_real_data_and_metrics(self):
        observations = {date.fromisoformat(r['date']): float(r['observed_kwh'])
                        for r in read_csv('data/daily.csv') if r['complete'] == '1'}
        predictions = read_csv('results/predictions.csv')
        meta = read_csv('results/run.csv')[0]
        all_dates = []
        for metric in read_csv('results/metrics.csv'):
            rows = [r for r in predictions if r['model'] == metric['model']]
            dates = [date.fromisoformat(r['date']) for r in rows]
            self.assertEqual(len(rows), int(meta['test_n']))
            self.assertEqual(dates, sorted(set(dates)))
            self.assertGreater(min(dates), date.fromisoformat(meta['cal_end']))
            all_dates.append(dates)
            errors, covered, widths, normal, unusual = [], [], [], [], []
            for d, row in zip(dates, rows):
                actual, pred, low, high = (float(row[key]) for key in ('actual', 'predicted', 'lower', 'upper'))
                self.assertAlmostEqual(actual, observations[d], places=5)
                self.assertIn(d-timedelta(days=1), observations)
                self.assertIn(d-timedelta(days=7), observations)
                self.assertLessEqual(0, low)
                self.assertLessEqual(low, pred)
                self.assertLessEqual(pred, high)
                if metric['model'] == 'baseline':
                    self.assertAlmostEqual(pred, observations[d-timedelta(days=1)], places=5)
                err = abs(actual-pred)
                errors.append(err)
                covered.append(low<=actual<=high)
                widths.append(high-low)
                self.assertAlmostEqual(err, float(row['abs_error']), places=6)
                self.assertEqual(int(row['covered']), int(covered[-1]))
                shock = abs(actual - observations[d-timedelta(days=1)]) > float(meta['shock_cutoff'])
                self.assertEqual(shock, bool(int(row['unusual'])))
                (unusual if shock else normal).append(err)
            self.check_metrics(metric, errors, covered, widths)
            self.assertAlmostEqual(float(metric['normal_mae']), statistics.mean(normal), places=6)
            self.assertAlmostEqual(float(metric['unusual_mae']), statistics.mean(unusual), places=6)
        self.assertTrue(all(d == all_dates[0] for d in all_dates))

    def test_day_type_metrics(self):
        predictions = read_csv('results/predictions.csv')
        metrics = read_csv('results/day_type_metrics.csv')
        self.assertEqual(len(metrics), 6)
        for row in predictions:
            expected = 'Weekend' if date.fromisoformat(row['date']).weekday() >= 5 else 'Weekday'
            self.assertEqual(row['day_type'], expected)
        for metric in metrics:
            rows = [r for r in predictions if r['model'] == metric['model']
                    and r['day_type'] == metric['day_type']]
            self.assertEqual(len(rows), int(metric['days']))
            errors = [abs(float(r['actual']) - float(r['predicted'])) for r in rows]
            covered = [float(r['lower']) <= float(r['actual']) <= float(r['upper']) for r in rows]
            widths = [float(r['upper']) - float(r['lower']) for r in rows]
            self.check_metrics(metric, errors, covered, widths)



if __name__ == '__main__':
    unittest.main()
