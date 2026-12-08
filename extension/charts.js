// Draws ChatGPT's bar, line, area and pie charts as SVG. A PDF has no hover,
// so values are printed on the chart (or in a table when there are too many).
(() => {
  // Fixed order of a colour-blind-checked palette; never cycled past eight.
  const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
  const NS = 'http://www.w3.org/2000/svg';
  const WIDTH = 640;
  const HEIGHT = 260;
  const PAD = { left: 52, right: 16, top: 22, bottom: 28 };

  function svg(tag, attrs = {}, text) {
    const el = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function html(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  const format = (value, series) =>
    `${series?.valuePrefix || ''}${typeof value === 'number' ? value.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : value ?? ''}${series?.valueSuffix || ''}`;

  function niceStep(span) {
    const raw = span / 4 || 1;
    const power = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw);
  }

  function legend(entries) {
    const box = html('div', 'chart-legend');
    for (const { color, label } of entries) {
      const item = html('span');
      const swatch = html('i');
      swatch.style.background = color;
      item.append(swatch, label);
      box.append(item);
    }
    return box;
  }

  function table(head, rows) {
    const el = html('table');
    const tr = html('tr');
    head.forEach((cell) => tr.append(html('th', '', cell)));
    el.append(tr);
    for (const row of rows) {
      const line = html('tr');
      row.forEach((cell) => line.append(html('td', '', String(cell))));
      el.append(line);
    }
    return el;
  }

  function axes(root, data, xKey, series, type) {
    const values = data.flatMap((d) => series.map((s) => Number(d[s.dataKey]))).filter(Number.isFinite);
    const low = Math.min(0, ...values);
    const step = niceStep(Math.max(0, ...values) - low);
    const bottom = Math.floor(low / step) * step;
    const top = Math.ceil(Math.max(0, ...values) / step) * step || step;
    const plotWidth = WIDTH - PAD.left - PAD.right;
    const y = (v) => PAD.top + (HEIGHT - PAD.top - PAD.bottom) * (1 - (v - bottom) / (top - bottom));
    const band = plotWidth / data.length;
    const x = (n) => PAD.left + band * (n + 0.5);

    for (let v = bottom; v <= top + step / 2; v += step) {
      root.append(svg('line', { x1: PAD.left, x2: WIDTH - PAD.right, y1: y(v), y2: y(v), stroke: v === 0 ? '#c2c2c2' : '#e7e7e7' }));
      root.append(svg('text', { x: PAD.left - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' }, format(Number(v.toFixed(6)), series[0])));
    }
    const every = Math.ceil(data.length / 12);
    data.forEach((d, n) => {
      if (n % every === 0) root.append(svg('text', { x: x(n), y: HEIGHT - 8, 'text-anchor': 'middle', class: 'tick' }, String(d[xKey] ?? '')));
    });

    const labelled = data.length * series.length <= 16;
    series.forEach((s, k) => {
      const color = COLORS[k % COLORS.length];
      const label = (px, py, value) => {
        if (labelled) root.append(svg('text', { x: px, y: py - 7, 'text-anchor': 'middle', class: 'value' }, format(value, s)));
      };
      if (type === 'bar') {
        const width = Math.min(34, (band * 0.7) / series.length);
        data.forEach((d, n) => {
          const value = Number(d[s.dataKey]);
          if (!Number.isFinite(value)) return;
          const left = x(n) - (width * series.length) / 2 + width * k + 1;
          const from = y(Math.max(0, value));
          const height = Math.max(1, Math.abs(y(value) - y(0)));
          const w = width - 2;
          const r = Math.min(4, height, w / 2);
          const path = value >= 0
            ? `M${left},${from + height}V${from + r}q0,-${r} ${r},-${r}h${w - 2 * r}q${r},0 ${r},${r}V${from + height}Z`
            : `M${left},${from}h${w}v${height}h-${w}Z`;
          root.append(svg('path', { d: path, fill: color }));
          label(left + w / 2, from, value);
        });
      } else {
        const points = data
          .map((d, n) => ({ x: x(n), y: y(Number(d[s.dataKey])), value: Number(d[s.dataKey]) }))
          .filter((p) => Number.isFinite(p.value));
        if (!points.length) return;
        const line = points.map((p) => `${p.x},${p.y}`).join(' ');
        if (type === 'area') {
          root.append(svg('polygon', { points: `${points[0].x},${y(0)} ${line} ${points.at(-1).x},${y(0)}`, fill: color, opacity: 0.12 }));
        }
        if (type !== 'scatter') root.append(svg('polyline', { points: line, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
        for (const p of points) {
          root.append(svg('circle', { cx: p.x, cy: p.y, r: 4, fill: color, stroke: '#fff', 'stroke-width': 2 }));
          label(p.x, p.y - 2, p.value);
        }
      }
    });
    return labelled;
  }

  function pie(data, nameKey, valueKey, series, donut) {
    const total = data.reduce((sum, d) => sum + (Number(d[valueKey]) || 0), 0) || 1;
    const root = svg('svg', { viewBox: '0 0 220 220', class: 'chart-pie' });
    let angle = -Math.PI / 2;
    const entries = [];
    data.forEach((d, n) => {
      const value = Number(d[valueKey]) || 0;
      const sweep = (value / total) * Math.PI * 2;
      const color = n < COLORS.length ? COLORS[n] : '#9c9c9c';
      const point = (a, r) => `${110 + r * Math.cos(a)},${110 + r * Math.sin(a)}`;
      if (sweep >= Math.PI * 2 - 1e-6) root.append(svg('circle', { cx: 110, cy: 110, r: 105, fill: color }));
      else if (sweep > 0) {
        const large = sweep > Math.PI ? 1 : 0;
        root.append(svg('path', {
          d: `M110,110L${point(angle, 105)}A105,105 0 ${large} 1 ${point(angle + sweep, 105)}Z`,
          fill: color, stroke: '#fff', 'stroke-width': 2,
        }));
      }
      angle += sweep;
      entries.push({ color, label: `${d[nameKey]}: ${format(value, series[0])} (${((value / total) * 100).toFixed(1)}%)` });
    });
    if (donut) root.append(svg('circle', { cx: 110, cy: 110, r: 55, fill: '#fff' }));
    const wrap = html('div', 'chart-pie-wrap');
    wrap.append(root, legend(entries));
    return wrap;
  }

  window.renderChart = (spec) => {
    const figure = html('figure', 'chart');
    if (!spec || !Array.isArray(spec.data) || !spec.data.length) {
      figure.append(html('p', 'file', '[A chart here could not be exported]'));
      return figure;
    }
    const { data, meta = {} } = spec;
    const type = String(spec.chartType || 'bar').toLowerCase();
    const keys = Object.keys(data[0]);
    const xKey = spec.xKey || spec.nameKey || keys[0];
    const series = (spec.series?.length ? spec.series : keys.filter((k) => k !== xKey).map((k) => ({ dataKey: k, label: k }))).slice(0, 8);
    if (meta.title) figure.append(html('div', 'chart-title', meta.title));
    if (meta.description) figure.append(html('div', 'chart-note', meta.description));

    const asTable = () => table([xKey, ...series.map((s) => s.label || s.dataKey)], data.map((d) => [d[xKey], ...series.map((s) => format(d[s.dataKey], s))]));

    if (/pie|donut|doughnut/.test(type)) {
      figure.append(pie(data, spec.nameKey || xKey, spec.valueKey || series[0].dataKey, series, type !== 'pie'));
    } else if (/^(bar|line|area|scatter)/.test(type)) {
      const root = svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'chart-plot' });
      const labelled = axes(root, data, xKey, series, type.match(/^[a-z]+/)[0]);
      figure.append(root);
      if (series.length > 1) figure.append(legend(series.map((s, k) => ({ color: COLORS[k], label: s.label || s.dataKey }))));
      if (!labelled) figure.append(asTable());
    } else {
      figure.append(asTable()); // unknown chart type: the numbers are never lost
    }
    return figure;
  };
})();
