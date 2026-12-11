// Süre grafiği (SVG).

function chartSVG(series, opts){
  const W = 640, H = 290, R = 14, T = 14, B = 38;
  const all = series.flatMap(s => s.pts);
  if(!all.length) return '';
  const lg = !!opts.log;
  const xs = all.map(p => p.n), ys = all.flatMap(p => [(p.best ?? p.t) * 1000, (p.maximum ?? p.t) * 1000]);
  const xmin = Math.min(...xs), xmax = Math.max(...xs);
  const ymax = Math.max(...ys) * 1.05, ymin = Math.max(Math.min(...ys), 1e-3);
  // Left margin grows with the longest y label so values such as "140.39 ms" are not clipped.
  const yLabels = lg ? [ymin, ymax] : [0, ymax / 4, ymax / 2, ymax * 3 / 4, ymax];
  const L = Math.max(54, 12 + 6.4 * Math.max(...yLabels.map(v => fmtT(v / 1000).length)));
  const lx = v => Math.log10(v);
  const fx = n => L + (lg ? (lx(n) - lx(xmin)) / ((lx(xmax) - lx(xmin)) || 1) : (n - xmin) / ((xmax - xmin) || 1)) * (W - L - R);
  const fy = v => T + (1 - (lg ? (lx(Math.max(v, ymin)) - lx(ymin)) / ((lx(ymax) - lx(ymin)) || 1) : v / ymax)) * (H - T - B);
  let g = '';
  const yt = [];
  if(lg){ for(let e = Math.ceil(lx(ymin)); e <= Math.floor(lx(ymax)); e++) yt.push(Math.pow(10, e)); if(!yt.length) yt.push(ymin, ymax); }
  else for(let i = 0; i <= 4; i++) yt.push(ymax * i / 4);
  yt.forEach(v => {
    const y = fy(v);
    g += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '"/>';
    g += '<text x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + fmtT(v / 1000) + '</text>';
  });
  [...new Set(xs)].forEach(n => {
    const x = fx(n);
    g += '<text x="' + x + '" y="' + (H - 20) + '" text-anchor="middle">' + fmtN(n) + '</text>';
  });
  g += '<text x="' + ((L + W - R) / 2) + '" y="' + (H - 4) + '" text-anchor="middle">girdi boyutu (n)</text>';
  series.forEach((s, si) => {
    if(!s.pts.length) return;
    const d = s.pts.map((p, i) => (i ? 'L' : 'M') + fx(p.n).toFixed(1) + ' ' + fy(p.t * 1000).toFixed(1)).join(' ');
    g += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" pathLength="1"' +
         (opts.animate ? ' class="draw" style="stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset 1.3s ease ' + (si * 0.25) + 's"' : '') + '/>';
    s.pts.forEach(p => {
      const x = fx(p.n), lo = fy((p.best ?? p.t) * 1000), hi = fy((p.maximum ?? p.t) * 1000);
      g += '<path d="M' + (x-4) + ' ' + lo + 'h8M' + x + ' ' + lo + 'V' + hi + 'M' + (x-4) + ' ' + hi + 'h8" stroke="' + s.color + '" opacity=".45" fill="none"/>';
      g += '<circle cx="' + fx(p.n).toFixed(1) + '" cy="' + fy(p.t * 1000).toFixed(1) + '" r="3.5" fill="' + s.color + '"><title>' + s.name + ' · n=' + fmtN(p.n) + ' · ' + fmtT(p.t) + '</title></circle>';
    });
    if(s.over){
      const p = s.pts[s.pts.length - 1];
      g += '<text x="' + (fx(p.n) - 4) + '" y="' + (fy(p.t * 1000) - 8) + '" text-anchor="end" style="fill:' + s.color + '">süre sınırı aşıldı</text>';
    }
  });
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Süre grafiği">' + g + '</svg>';
}
