// Shared geography + morph engine for the launch pages.
export const LEVELS = [
  { k: 'state', name: 'State', desc: 'Statewide overview' },
  { k: 'county', name: 'County', desc: 'Countywide conditions' },
  { k: 'tract', name: 'Census tract', desc: 'About 4,000 residents each' },
  { k: 'bg', name: 'Block group', desc: 'About 1,500 residents each' },
  { k: 'community', name: 'Community', desc: 'Neighborhood case areas' }];
export const DEMO = { state: '17', county: '17031', level: 'bg' };
export const STATES = 'AL01Alabama|AK02Alaska|AZ04Arizona|AR05Arkansas|CA06California|CO08Colorado|CT09Connecticut|DE10Delaware|DC11District of Columbia|FL12Florida|GA13Georgia|HI15Hawaii|ID16Idaho|IL17Illinois|IN18Indiana|IA19Iowa|KS20Kansas|KY21Kentucky|LA22Louisiana|ME23Maine|MD24Maryland|MA25Massachusetts|MI26Michigan|MN27Minnesota|MS28Mississippi|MO29Missouri|MT30Montana|NE31Nebraska|NV32Nevada|NH33New Hampshire|NJ34New Jersey|NM35New Mexico|NY36New York|NC37North Carolina|ND38North Dakota|OH39Ohio|OK40Oklahoma|OR41Oregon|PA42Pennsylvania|RI44Rhode Island|SC45South Carolina|SD46South Dakota|TN47Tennessee|TX48Texas|UT49Utah|VT50Vermont|VA51Virginia|WA53Washington|WV54West Virginia|WI55Wisconsin|WY56Wyoming'
  .split('|').map(s => ({ abbr: s.slice(0, 2), fips: s.slice(2, 4), name: s.slice(4) }));

const TW = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer';
const KEY = 'ehrp-launch-geo-v2', TTL = 6 * 3600e3;
async function q(layer, p) {
  const r = await fetch(`${TW}/${layer}/query?` + new URLSearchParams({ outSR: 4326, f: 'geojson', ...p }));
  if (!r.ok) throw new Error('TIGERweb ' + r.status);
  const j = await r.json(); if (!j.features) throw new Error('TIGERweb returned no features'); return j.features;
}
export async function loadGeo() {
  // Bundled Census boundaries first (no network); live TIGERweb only if the bundle is missing.
  try { const b = (await import(new URL('./launch-geo-data.js', import.meta.url).href)).default; if (b && b.states && b.il && b.counties) return b; } catch (e) {}
  try { const c = JSON.parse(localStorage.getItem(KEY)); if (c && Date.now() - c.t < TTL) return c.d; } catch (e) {}
  const [st, il, co] = await Promise.all([
    q(0, { where: '1=1', outFields: 'STATE,CENTLAT,CENTLON', maxAllowableOffset: 0.03, geometryPrecision: 3 }),
    q(0, { where: "STATE='17'", outFields: 'STATE', maxAllowableOffset: 0.002, geometryPrecision: 4 }),
    q(1, { where: "STATE='17'", outFields: 'GEOID,BASENAME,NAME,CENTLAT,CENTLON', maxAllowableOffset: 0.002, geometryPrecision: 4 })]);
  const ak = st.find(f => f.properties.STATE === '02');
  if (ak) { const fix = c => typeof c[0] === 'number' ? (c[0] > 0 ? [c[0] - 360, c[1]] : c) : c.map(fix); ak.geometry.coordinates = fix(ak.geometry.coordinates); }
  const d = {
    states: Object.fromEntries(st.map(f => [f.properties.STATE, { geom: f.geometry, lat: +f.properties.CENTLAT, lon: +f.properties.CENTLON }])),
    il: il[0].geometry,
    counties: co.map(f => ({ fips: f.properties.GEOID, name: f.properties.BASENAME || String(f.properties.NAME).replace(/ County$/, ''), geom: f.geometry, lat: +f.properties.CENTLAT, lon: +f.properties.CENTLON }))
      .sort((a, b) => a.name.localeCompare(b.name))
  };
  try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), d })); } catch (e) {}
  return d;
}

export const rings = g => !g ? [] : g.type === 'Polygon' ? g.coordinates : g.coordinates.flat();
export function fitFrame(geoms, box, lat0) {
  const k = Math.cos(lat0 * Math.PI / 180); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const g of geoms) for (const r of rings(g)) for (const p of r) { const x = p[0] * k; if (x < x0) x0 = x; if (x > x1) x1 = x; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  return { k, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, s: Math.min(box.w / (x1 - x0), box.h / (y1 - y0)), sx: box.x + box.w / 2, sy: box.y + box.h / 2 };
}
const P = (f, p) => [f.sx + (p[0] * f.k - f.cx) * f.s, f.sy - (p[1] - f.cy) * f.s];
const ptsD = pts => 'M' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L') + 'Z';
export function pathD(f, geoms) { let o = ''; for (const g of geoms) for (const r of rings(g)) o += ptsD(r.map(p => P(f, p))); return o; }

const area = pts => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q2 = pts[(i + 1) % pts.length]; a += p[0] * q2[1] - q2[0] * p[1]; } return a / 2; };
function resample(pts, N) {
  if (area(pts) < 0) pts = pts.slice().reverse();
  const cum = [0]; for (let i = 1; i <= pts.length; i++) { const a = pts[i - 1], b = pts[i % pts.length]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const L = cum[cum.length - 1], out = []; let j = 0;
  for (let i = 0; i < N; i++) { const t = i * L / N; while (cum[j + 1] < t) j++; const a = pts[j], b = pts[(j + 1) % pts.length], u = (t - cum[j]) / ((cum[j + 1] - cum[j]) || 1); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
  return out;
}
function shapePts(f, g, N) { let best = null, ba = -1; for (const r of rings(g)) { const pts = r.map(p => P(f, p)), a = Math.abs(area(pts)); if (a > ba) { ba = a; best = pts; } } return resample(best, N); }
function align(from, to) {
  const N = to.length; let bo = 0, bd = Infinity;
  for (let o = 0; o < N; o += 2) { let d = 0; for (let i = 0; i < N; i += 4) { const a = from[i], b = to[(i + o) % N]; d += (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2; } if (d < bd) { bd = d; bo = o; } }
  return to.map((_, i) => to[(i + bo) % N]);
}
const circle = (cx, cy, r, N) => Array.from({ length: N }, (_, i) => { const a = i / N * 2 * Math.PI; return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; });
const lerpF = (a, b, e) => ({ k: a.k + (b.k - a.k) * e, cx: a.cx + (b.cx - a.cx) * e, cy: a.cy + (b.cy - a.cy) * e, s: a.s * (b.s / a.s) ** e, sx: a.sx + (b.sx - a.sx) * e, sy: a.sy + (b.sy - a.sy) * e });

function graticule(f, W, H) {
  const lon = X => (f.cx + (X - f.sx) / f.s) / f.k, lat = Y => f.cy - (Y - f.sy) / f.s;
  const span = (lat(0) - lat(H)) / 7, step = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10].find(s => s >= span) || 10;
  const dp = step < 0.1 ? 2 : step < 1 ? (step === 0.25 ? 2 : 1) : 0; let d = '', lab = '';
  for (let a = Math.ceil(lon(0) / step) * step; a <= lon(W); a += step) { const X = f.sx + (a * f.k - f.cx) * f.s; d += `M${X.toFixed(1)},0V${H}`; lab += `<text x="${(X + 4).toFixed(1)}" y="${H - 14}">${Math.abs(a).toFixed(dp)}°${a < 0 ? 'W' : 'E'}</text>`; }
  for (let b = Math.ceil(lat(H) / step) * step; b <= lat(0); b += step) { const Y = f.sy - (b - f.cy) * f.s; d += `M0,${Y.toFixed(1)}H${W}`; lab += `<text x="14" y="${(Y - 4).toFixed(1)}">${Math.abs(b).toFixed(dp)}°${b < 0 ? 'S' : 'N'}</text>`; }
  return { d, lab };
}

export class Morpher {
  constructor(els, W, H, N = 240) { this.els = els; this.W = W; this.H = H; this.N = N; this.pts = null; this.f = null; this.raf = 0; }
  grat(f) { const { grat, lab } = this.els, g = graticule(f, this.W, this.H); if (grat.current) grat.current.setAttribute('d', g.d); if (lab.current) lab.current.innerHTML = g.lab; }
  go({ frame, geom, ctx = [], labels = '', dur = 750 }) {
    const shape = this.els.shape.current; if (!shape) return;
    const to = shapePts(frame, geom, this.N), full = pathD(frame, [geom]);
    const from = this.pts || circle(frame.sx, frame.sy, 3, this.N), f0 = this.f || frame, toA = align(from, to);
    cancelAnimationFrame(this.raf);
    (this.els.ctx || []).forEach(r => r.current && (r.current.style.opacity = 0));
    const nm = this.els.names && this.els.names.current; if (nm) nm.style.opacity = 0;
    const t0 = performance.now(), ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    const step = now => {
      const t = Math.min(1, (now - t0) / Math.max(1, dur)), e = ease(t);
      this.pts = from.map((p, i) => [p[0] + (toA[i][0] - p[0]) * e, p[1] + (toA[i][1] - p[1]) * e]);
      this.f = lerpF(f0, frame, e); this.grat(this.f);
      if (t < 1) { shape.setAttribute('d', ptsD(this.pts)); this.raf = requestAnimationFrame(step); }
      else { shape.setAttribute('d', full); (this.els.ctx || []).forEach((r, i) => { if (r.current) { r.current.setAttribute('d', ctx[i] || ''); r.current.style.opacity = 1; } }); if (nm) { nm.innerHTML = labels; nm.style.opacity = 1; } }
    };
    this.raf = requestAnimationFrame(step);
  }
  stop() { cancelAnimationFrame(this.raf); }
}

export function labelsSvg(f, items, W, H, m = 40, xMin = 0) {
  let o = ''; for (const it of items) { const [x, y] = P(f, [it.lon, it.lat]); if (x < Math.max(m, xMin) || x > W - m || y < m || y > H - m) continue; o += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle">${it.t}</text>`; } return o;
}
export const LOWER48 = f => !['02', '15', '72'].includes(f) && STATES.some(s => s.fips === f);
const CK = 'ehrp-launch-choice';
export const loadChoice = () => { try { return JSON.parse(localStorage.getItem(CK)); } catch (e) { return null; } };
export const saveChoice = c => { try { localStorage.setItem(CK, JSON.stringify({ ...c, t: Date.now() })); } catch (e) {} };
export const enterHref = c => `Exposure%20Map%20Cook%20County.dc.html?state=${c.state}&county=${c.county || ''}&level=${c.level}`;
export const fmtLL = (lat, lon) => `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`;
export const fmtDate = t => t ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Oct 21, 2026';
