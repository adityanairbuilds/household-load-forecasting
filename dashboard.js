// The R script exports the CSV tables. No network requests are needed.
function readCsv(text) {
  const [header, ...lines] = text.trim().split('\n');
  const names = header.split(',');
  return lines.map(line => Object.fromEntries(line.split(',').map((value, i) =>
    [names[i], value !== '' && Number.isFinite(Number(value)) ? Number(value) : value])));
}

const predictions = readCsv(forecastData.predictions);
const metrics = readCsv(forecastData.metrics);
const run = readCsv(forecastData.metadata)[0];
const model = document.getElementById('model');
const period = document.getElementById('period');
const fmt = n => n.toFixed(2);
const pct = n => `${(100 * n).toFixed(1)}%`;
const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
const day = date => Date.parse(date + 'T00:00:00Z') / 86400000;
const best = metrics.reduce((a, b) => a.mae < b.mae ? a : b);
model.value = best.model;
document.getElementById('dates').textContent = `${run.test_start} to ${run.test_end}`;
document.getElementById('method').textContent = `Training: ${run.train_n} days · Calibration: ${run.cal_n} days · Test: ${run.test_n} days. ${run.complete_days} of ${run.calendar_days} calendar days had complete readings.`;
document.getElementById('shock-note').textContent = `Unusual days have an absolute change from the prior day above ${fmt(run.shock_cutoff)} kWh (90th percentile of training changes).`;

function svgEl(name, attrs, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
  if (text !== undefined) el.textContent = text;
  return el;
}
function chart(rows) {
  const svg = document.getElementById('chart');
  svg.replaceChildren();
  const width = Math.max(300, Math.min(900, svg.clientWidth || 900));
  const height = width < 480 ? 265 : 320;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const left = width < 480 ? 38 : 54, right = width-16, top = 20, bottom = height-45;
  const start = day(rows[0].date), end = day(rows.at(-1).date);
  const ceiling = Math.max(...rows.flatMap(r => [r.actual, r.upper]));
  const ymax = Math.ceil(ceiling / 10) * 10;
  const x = r => left + (day(r.date) - start) / Math.max(1, end-start) * (right-left);
  const y = val => bottom - val/ymax * (bottom-top);
  for (let i=0; i<=5; i++) {
    const v = i*ymax/5;
    svg.append(svgEl('line',{x1:left,x2:right,y1:y(v),y2:y(v),stroke:'#e1e6e3'}));
    svg.append(svgEl('text',{x:left-9,y:y(v)+4,'text-anchor':'end','font-size':11,fill:'#657275'},String(Math.round(v))));
  }
  svg.append(svgEl('text',{x:8,y:12,'font-size':11,fill:'#657275'},'kWh'));
  // Start a new segment whenever a day was excluded from the test set.
  let segments = [[]];
  rows.forEach((r,i) => {
    if (i && day(r.date)-day(rows[i-1].date)>1) segments.push([]);
    segments.at(-1).push(r);
  });
  for (const segment of segments) {
    const points = (key, input) => input.map(r=>`${x(r)},${y(r[key])}`).join(' ');
    svg.append(svgEl('polygon',{points:points('upper',segment)+' '+points('lower',[...segment].reverse()),fill:'#b6d9df','fill-opacity':.56}));
    for (const [key,color,dash] of [['actual','#29363b',''],['predicted','#216b79','4 3']]) {
      if (segment.length === 1) svg.append(svgEl('circle',{cx:x(segment[0]),cy:y(segment[0][key]),r:2.5,fill:color}));
      else svg.append(svgEl('polyline',{points:points(key,segment),fill:'none',stroke:color,'stroke-width':1.8,'stroke-dasharray':dash,'stroke-linejoin':'round'}));
    }
  }
  const tickCount = width < 480 ? 3 : 5;
  for (let i=0; i<=tickCount; i++) {
    const d = start + (end-start)*i/tickCount;
    const label = new Date(d*86400000).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
    svg.append(svgEl('text',{x:left+(right-left)*i/tickCount,y:height-21,'text-anchor':i===0?'start':i===tickCount?'end':'middle','font-size':11,fill:'#657275'},label));
  }
}
function update() {
  let rows = predictions.filter(r => r.model === model.value);
  if (period.value !== 'all') {
    const date = day(rows.at(-1).date)-Number(period.value)+1;
    rows = rows.filter(r=>day(r.date)>=date);
  }
  const stats = [['Mean absolute error',`${fmt(mean(rows.map(r=>r.abs_error)))} kWh`],['Interval coverage',pct(mean(rows.map(r=>r.covered)))],['Evaluated days',rows.length]];
  document.getElementById('stats').innerHTML = stats.map(([label,value])=>`<div class="stat"><span>${label}</span><strong>${value}</strong></div>`).join('');
  chart(rows);
}
const comparison = document.getElementById('comparison');
comparison.innerHTML = metrics.map(m=>`<tr><td>${m.name}</td><td class="${m.model===best.model?'best':''}">${fmt(m.mae)}</td><td>${fmt(m.rmse)}</td><td>${pct(m.coverage)}</td><td>${fmt(m.interval_width)}</td></tr>`).join('');
const maxError = Math.max(...metrics.flatMap(m=>[m.normal_mae,m.unusual_mae]));
const bar = (n, cls='')=>`<div class="bar ${cls}"><i style="width:${100*n/maxError}%"></i><span>${fmt(n)} kWh</span></div>`;
document.getElementById('failure').innerHTML = `<div class="failure-row bar-head"><span></span><span>Normal (${metrics[0].normal_n} days)</span><span>Unusual (${metrics[0].unusual_n} days)</span></div>` + metrics.map(m=>`<div class="failure-row"><span>${m.name}</span>${bar(m.normal_mae)}${bar(m.unusual_mae,'unusual')}</div>`).join('');
const dayTypes = readCsv(forecastData.day_types);
const maxDayError = Math.max(...dayTypes.map(d => d.mae));
function dayBar(d, cls) {
  return `<div><div class="bar ${cls}"><i style="width:${100*d.mae/maxDayError}%"></i><span>${fmt(d.mae)} kWh</span></div><span class="sub-metric">${pct(d.coverage)} covered</span></div>`;
}
const weekdayCount = dayTypes.find(d => d.day_type === 'Weekday').days;
const weekendCount = dayTypes.find(d => d.day_type === 'Weekend').days;
document.getElementById('day-type').innerHTML = `<div class="failure-row bar-head"><span></span><span>Weekdays (${weekdayCount})</span><span>Weekends (${weekendCount})</span></div>` + metrics.map(m => {
  const values = dayTypes.filter(d => d.model === m.model);
  return `<div class="failure-row"><span>${m.name}</span>${dayBar(values[0], '')}${dayBar(values[1], 'unusual')}</div>`;
}).join('');
model.addEventListener('change',update);
period.addEventListener('change',update);
window.addEventListener('resize',update);
update();
