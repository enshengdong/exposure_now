// Real public data loader + level-aware scoring for the Cook County exposure mockup.
export const COUNTIES = ['031','043','089','097','111','197'];
export const TRACT_BBOX = [-87.74, 41.80, -87.60, 41.89];   // West & Southwest Side tracts
export const BG_BBOX = [-87.685, 41.845, -87.640, 41.866];  // Pilsen block groups
export const COMM_BBOX = [-87.664, 41.8545, -87.6575, 41.8585];
export const LEVELS = ['county', 'tract', 'bg', 'community'];
export const LEVEL_NAME = { county: 'County', tract: 'Census tract', bg: 'Block group', community: 'Community' };
const CACHE = 'ehrp-cook-v3';
const TW = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb';
const SVI = 'https://onemap.cdc.gov/OneMapServices/rest/services/SVI/CDC_ATSDR_Social_Vulnerability_Index_2022_USA/FeatureServer';
const NWSS = { covid: 'j9g8-acpt', flu: 'ymmh-divb', rsv: '45cq-cw4i', mpox: 'xpxn-rzgz' };
const SVIF = { svi: 'RPL_THEMES', pov150: 'EP_POV150', age65: 'EP_AGE65', limeng: 'EP_LIMENG', noveh: 'EP_NOVEH' };

const j = (u) => fetch(u).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
const q = (o) => Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
const iso = (d) => d.toISOString().slice(0, 10);
const round = (c) => Array.isArray(c[0]) ? c.map(round) : [+c[0].toFixed(5), +c[1].toFixed(5)];
const env = (b) => ({ geometry: b.join(','), geometryType: 'esriGeometryEnvelope', inSR: 4326, spatialRel: 'esriSpatialRelIntersects', outSR: 4326, f: 'geojson' });

export async function loadData(onStatus) {
  // Bundled snapshot first (no network); live sources only if the snapshot is missing.
  try { const s = (await import(new URL('./cook-data-snapshot.js', import.meta.url).href)).default; if (s && s.counties && s.status) { onStatus && onStatus(s.status); return s; } } catch (e) {}
  try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c && Date.now() - c.t < 6 * 3600e3) { onStatus && onStatus(c.d.status); return c.d; } } catch (e) {}
  const status = {}; const set = (k, v) => { status[k] = v; onStatus && onStatus({ ...status }); };
  const d = { status };
  const run = async (k, label, fn) => { set(k, { label, state: 'loading' }); try { const note = await fn(); set(k, { label, state: 'ok', note }); } catch (e) { set(k, { label, state: 'error', note: String(e.message || e) }); } };
  const fipsIn = COUNTIES.map(c => `'17${c}'`).join(',');
  await run('geo', 'Census TIGERweb 2020 counties, tracts, block groups', async () => {
    const [cty, tr, bg] = await Promise.all([
      j(`${TW}/State_County/MapServer/1/query?` + q({ where: `STATE='17' AND COUNTY IN (${COUNTIES.map(c => `'${c}'`).join(',')})`, outFields: 'NAME,GEOID,CENTLAT,CENTLON', outSR: 4326, f: 'geojson', maxAllowableOffset: 0.004 })),
      j(`${TW}/Tracts_Blocks/MapServer/10/query?` + q({ ...env(TRACT_BBOX), outFields: 'GEOID,POP100,HU100,AREALAND,CENTLAT,CENTLON', maxAllowableOffset: 0.0001, geometryPrecision: 5 })),
      j(`${TW}/Tracts_Blocks/MapServer/11/query?` + q({ ...env(BG_BBOX), outFields: 'GEOID,BLKGRP,POP100,HU100,AREALAND,CENTLAT,CENTLON', geometryPrecision: 5 }))]);
    d.counties = cty.features.map(f => ({ id: f.properties.GEOID, name: f.properties.NAME, lat: +f.properties.CENTLAT, lon: +f.properties.CENTLON, geom: f.geometry }));
    const mk = (f) => ({ id: f.properties.GEOID, pop: f.properties.POP100, hu: f.properties.HU100, area: f.properties.AREALAND, lat: +f.properties.CENTLAT, lon: +f.properties.CENTLON, geom: { type: f.geometry.type, coordinates: round(f.geometry.coordinates) } });
    d.tracts = tr.features.map(mk);
    d.bgs = bg.features.map(f => ({ ...mk(f), grp: f.properties.BLKGRP, tract: f.properties.GEOID.slice(0, 11) }));
    return `${d.counties.length} counties · ${d.tracts.length} tracts · ${d.bgs.length} block groups`;
  });
  const tracts = (d.tracts || []).map(t => t.id);
  const trIn = tracts.map(t => `'${t}'`).join(',');
  await Promise.all([
    run('bldg', 'City of Chicago building footprints', async () => {
      const r = await j('https://data.cityofchicago.org/resource/syp8-uezg.json?' + q({ $where: `within_box(the_geom,${COMM_BBOX[3]},${COMM_BBOX[0]},${COMM_BBOX[1]},${COMM_BBOX[2]})`, $limit: 3000, $select: 'bldg_id,f_add1,pre_dir1,st_name1,st_type1,no_stories,year_built,no_of_unit,the_geom' }));
      d.buildings = r.filter(b => b.the_geom).map(b => ({ id: b.bldg_id, addr: [b.f_add1, b.pre_dir1, b.st_name1, b.st_type1].filter(Boolean).join(' '), stories: +b.no_stories || null, year: (+b.year_built > 1700 ? +b.year_built : null), units: +b.no_of_unit || null, geom: { type: b.the_geom.type, coordinates: round(b.the_geom.coordinates) } }));
      d.pre78 = {};
      await Promise.all((d.bgs || []).map(async bg => {
        const wkt = 'MULTIPOLYGON(' + rings(bg.geom).map(p => '(' + p.map(r => '(' + r.map(c => c[0] + ' ' + c[1]).join(',') + ')').join(',') + ')').join(',') + ')';
        const x = await j('https://data.cityofchicago.org/resource/syp8-uezg.json?' + q({ $select: "count(*) as n, sum(case(year_built<'1978' AND year_built>'1700',1,true,0)) as old, sum(case(year_built>'1700',1,true,0)) as known", $where: `within_polygon(the_geom,'${wkt}')` }));
        d.pre78[bg.id] = { n: +x[0].n, old: +x[0].old, known: +x[0].known };
      }));
      return `${d.buildings.length} footprints · ${Object.keys(d.pre78).length} block-group summaries`;
    }),
    run('air', 'Open-Meteo air quality (CAMS model) + weather', async () => {
      const pts = [...(d.counties || []).map(c => ({ id: c.id, lat: c.lat, lon: c.lon }))];
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) pts.push({ id: 'g' + a + b, lat: TRACT_BBOX[1] + (a + .5) * (TRACT_BBOX[3] - TRACT_BBOX[1]) / 3, lon: TRACT_BBOX[0] + (b + .5) * (TRACT_BBOX[2] - TRACT_BBOX[0]) / 3 });
      const lat = pts.map(p => p.lat.toFixed(3)).join(','), lon = pts.map(p => p.lon.toFixed(3)).join(',');
      const [a, w] = await Promise.all([
        j(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=pm2_5,ozone,nitrogen_dioxide&timezone=America%2FChicago`),
        j(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature&temperature_unit=fahrenheit&timezone=America%2FChicago`)]);
      const A = Array.isArray(a) ? a : [a], W = Array.isArray(w) ? w : [w];
      d.air = pts.map((p, i) => ({ id: p.id, lat: p.lat, lon: p.lon, pm25: A[i].current.pm2_5, o3: A[i].current.ozone, no2: A[i].current.nitrogen_dioxide, temp: W[i].current.temperature_2m, feels: W[i].current.apparent_temperature }));
      d.airTime = A[0].current.time; return 'current hour ' + (A[0].current.time || '').replace('T', ' ');
    }),
    run('ww', 'CDC NWSS wastewater (COVID-19, flu A, RSV, mpox)', async () => {
      const now = new Date(), r28 = iso(new Date(now - 28 * 864e5)), r180 = iso(new Date(now - 180 * 864e5));
      d.ww = {}; let last = '';
      await Promise.all(Object.entries(NWSS).map(async ([k, id]) => {
        const base = `https://data.cdc.gov/resource/${id}.json?`;
        const w = (from, extra) => `state_territory='il' AND sample_collect_date>'${from}'` + (extra || '');
        const [rec, bas, det, mx] = await Promise.all([
          j(base + q({ $select: 'county_fips,avg(pcr_target_avg_conc_lin) as c,count(*) as n', $where: w(r28), $group: 'county_fips', $limit: 500 })),
          j(base + q({ $select: 'county_fips,avg(pcr_target_avg_conc_lin) as c', $where: w(r180), $group: 'county_fips', $limit: 500 })),
          j(base + q({ $select: 'county_fips,count(*) as n', $where: w(r28, " AND pcr_target_detect='yes'"), $group: 'county_fips', $limit: 500 })),
          j(base + q({ $select: 'max(sample_collect_date) as m', $where: `state_territory='il'` }))]);
        const agg = {}; const add = (rows, f) => rows.forEach(r => String(r.county_fips || '').split(',').map(s => s.trim()).forEach(fp => { agg[fp] = agg[fp] || {}; f(agg[fp], r); }));
        add(rec, (a, r) => { a.c = +r.c; a.n = (a.n || 0) + +r.n; }); add(bas, (a, r) => { a.b = +r.c; }); add(det, (a, r) => { a.det = (a.det || 0) + +r.n; });
        d.ww[k] = agg; if (mx[0] && mx[0].m > last) last = mx[0].m;
      }));
      d.wwLast = last.slice(0, 10); return 'samples through ' + d.wwLast;
    }),
    run('places', 'CDC PLACES 2023 adult asthma + COPD', async () => {
      const [c, t] = await Promise.all([
        j('https://data.cdc.gov/resource/swc5-untb.json?' + q({ $where: `measureid in('CASTHMA','COPD') AND datavaluetypeid='CrdPrv' AND locationid in(${fipsIn})`, $select: 'locationid,measureid,data_value' })),
        tracts.length ? j('https://data.cdc.gov/resource/cwsq-ngmh.json?' + q({ $where: `measureid in('CASTHMA','COPD') AND locationname in(${trIn})`, $select: 'locationname,measureid,data_value', $limit: 2000 })) : []]);
      d.places = { asthma: {}, copd: {} }; const k = (m) => m === 'CASTHMA' ? 'asthma' : 'copd';
      c.forEach(r => d.places[k(r.measureid)][r.locationid] = +r.data_value); t.forEach(r => d.places[k(r.measureid)][r.locationname] = +r.data_value);
      return `${c.length / 2} counties · ${t.length / 2} tracts`;
    }),
    run('svi', 'CDC/ATSDR Social Vulnerability Index 2022', async () => {
      const f = Object.values(SVIF).join(',');
      d.svi = {}; const notes = [];
      const cty = j(`${SVI}/1/query?` + q({ where: `STCNTY IN (${fipsIn})`, outFields: 'STCNTY,' + f, returnGeometry: false, f: 'json' }))
        .then(c => { c.features.forEach(x => d.svi[x.attributes.STCNTY] = x.attributes); notes.push(c.features.length + ' counties'); }).catch(e => notes.push('counties failed ' + e.message));
      const chunks = []; for (let i = 0; i < tracts.length; i += 40) chunks.push(tracts.slice(i, i + 40));
      let nt = 0;
      const tr = Promise.all(chunks.map(ch => j(`${SVI}/2/query?` + q({ where: `FIPS IN (${ch.map(t => `'${t}'`).join(',')})`, outFields: 'FIPS,' + f, returnGeometry: false, f: 'json' }))
        .then(t => { (t.features || []).forEach(x => { d.svi[x.attributes.FIPS] = x.attributes; nt++; }); }).catch(() => {})));
      await Promise.all([cty, tr]); notes.push(nt + ' tracts');
      if (!Object.keys(d.svi).length) throw new Error('no SVI records returned');
      return notes.join(' · ');
    })
  ]);
  if (d.buildings && d.bgs) for (const b of d.buildings) { const c = centroid(b.geom); b.c = c; const g = d.bgs.find(k => inGeom(c, k.geom)); b.bg = g ? g.id : null; }
  if (d.counties && d.tracts && Object.values(status).every(v => v.state === 'ok')) { try { localStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), d })); } catch (e) {} }
  return d;
}

export function rings(g) { return g.type === 'Polygon' ? [g.coordinates] : g.coordinates; }
export function centroid(g) { const r = rings(g)[0][0]; let x = 0, y = 0; r.forEach(p => { x += p[0]; y += p[1]; }); return [x / r.length, y / r.length]; }
function inRing(p, r) { let ins = false; for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const [xi, yi] = r[i], [xk, yk] = r[k]; if ((yi > p[1]) !== (yk > p[1]) && p[0] < (xk - xi) * (p[1] - yi) / (yk - yi) + xi) ins = !ins; } return ins; }
export function inGeom(p, g) { return rings(g).some(poly => inRing(p, poly[0])); }

const ROADS = [[[-87.74, 41.8526], [-87.60, 41.8526]], [[-87.74, 41.8579], [-87.60, 41.8579]], [[-87.6664, 41.80], [-87.6664, 41.89]], [[-87.6466, 41.80], [-87.6466, 41.89]], [[-87.6760, 41.80], [-87.6760, 41.89]], [[-87.7240, 41.80], [-87.7240, 41.89]], [[-87.6700, 41.8490], [-87.6560, 41.8625]], [[-87.74, 41.8250], [-87.645, 41.8455]], [[-87.6300, 41.80], [-87.6300, 41.89]]];
function roadDist(p) { let m = 1e9; const X = 82960, Y = 111320; for (const [a, b] of ROADS) { const ax = a[0] * X, ay = a[1] * Y, bx = b[0] * X, by = b[1] * Y, px = p[0] * X, py = p[1] * Y; const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))); m = Math.min(m, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay))); } return m; }
const cl = (v) => Math.max(0, Math.min(100, v));

export const LAYERS = [
  { id: 'air', label: 'Air pollution', kids: [{ id: 'pm25', label: 'PM2.5' }, { id: 'o3', label: 'Ozone' }, { id: 'no2', label: 'NO₂ / traffic' }] },
  { id: 'ww', label: 'Wastewater', kids: [{ id: 'covid', label: 'COVID-19' }, { id: 'flu', label: 'Influenza A' }, { id: 'rsv', label: 'RSV' }, { id: 'mpox', label: 'Mpox' }] },
  { id: 'heat', label: 'Heat', kids: [{ id: 'feels', label: 'Feels-like temp' }, { id: 'canopy', label: 'Tree canopy' }] },
  { id: 'noise', label: 'Noise', kids: [] },
  { id: 'health', label: 'Health', kids: [{ id: 'asthma', label: 'Adult asthma' }, { id: 'copd', label: 'Adult COPD' }] },
  { id: 'social', label: 'Social vulnerability', kids: [{ id: 'svi', label: 'SVI overall' }, { id: 'pov150', label: 'Below 150% poverty' }, { id: 'age65', label: 'Age 65+' }, { id: 'limeng', label: 'Limited English' }, { id: 'noveh', label: 'No vehicle' }] },
  { id: 'housing', label: 'Housing', kids: [{ id: 'popdens', label: 'Population density' }, { id: 'oldbldg', label: 'Pre-1978 buildings' }] }];
export const COMPOSITE_CATS = ['air', 'ww', 'heat', 'health', 'social', 'housing'];

// n native · i inherited from nearest coarser native level · x hidden (privacy) · - not available at this level
export const AV = {
  pm25: 'nnni', o3: 'nnni', no2: 'nnni', covid: 'nii-', flu: 'nii-', rsv: 'nii-', mpox: 'nii-',
  feels: 'nnni', canopy: '----', noise: '----', asthma: 'nnix', copd: 'nnix',
  svi: 'nnii', pov150: 'nnii', age65: 'nnii', limeng: 'nnii', noveh: 'nnii', popdens: '-nn-', oldbldg: '--nn' };
export const WHY = {
  covid: 'Wastewater covers whole sewersheds, so it is not tied to a building', flu: 'Wastewater covers whole sewersheds', rsv: 'Wastewater covers whole sewersheds', mpox: 'Wastewater covers whole sewersheds',
  canopy: 'No public canopy feed connected yet', noise: 'No public noise sensors here; Chicago 311 only logs aircraft noise',
  asthma: 'Health estimates are never attached to individual homes', copd: 'Health estimates are never attached to individual homes',
  popdens: 'Shown at tract and block-group scale', oldbldg: 'Computed from building records within the Pilsen view' };
export const av = (k, level) => (AV[k] || '----')[LEVELS.indexOf(level)];

function nearestAir(d, p) { let best = null, bd = 1e9; for (const a of d.air || []) { const dd = (a.lat - p[1]) ** 2 + (a.lon - p[0]) ** 2; if (dd < bd) { bd = dd; best = a; } } return best; }

// ctx: {cty, tract, bg, pt, bldg, feat}
function native(d, L, k, ctx) {
  const pt = L === 'county' ? ctx.ctyPt : L === 'tract' ? ctx.trPt : L === 'bg' ? ctx.bgPt : ctx.pt;
  if (['pm25', 'o3', 'no2', 'feels'].includes(k)) {
    const a = pt && nearestAir(d, pt); if (!a) return null;
    const rd = L === 'county' ? null : roadDist(pt);
    const adj = (w, len) => rd == null ? 1 : 1 + w * Math.exp(-rd / len);
    if (k === 'pm25') { const v = a.pm25 * adj(.25, 150); return { v: v.toFixed(1) + ' µg/m³', s: v / 30 * 100, conf: 'Estimated', note: rd == null ? 'CAMS model grid' : 'CAMS model + road-proximity adjustment' }; }
    if (k === 'o3') return { v: Math.round(a.o3) + ' µg/m³', s: a.o3 / 180 * 100, conf: 'Estimated', note: 'CAMS model grid' };
    if (k === 'no2') { const v = a.no2 * adj(.6, 120); return { v: v.toFixed(1) + ' µg/m³', s: v / 50 * 100, conf: 'Estimated', note: rd == null ? 'CAMS model grid' : 'CAMS model + road-proximity adjustment' }; }
    return { v: Math.round(a.feels) + '°F', s: (a.feels - 60) * 2.5, conf: 'Estimated', note: `Air temp ${Math.round(a.temp)}°F · Open-Meteo` };
  }
  if (NWSS[k]) { const w = ((d.ww || {})[k] || {})[ctx.cty]; if (!w || !w.n) return { v: null, s: null, conf: 'Insufficient data', note: 'No samples in last 28 days' };
    const rate = Math.round(100 * (w.det || 0) / w.n); const s = k === 'mpox' ? rate : (w.b ? 50 * w.c / w.b : null);
    return { v: k === 'mpox' ? rate + '% detected' : (w.b ? (w.c / w.b).toFixed(1) + '× 6-mo avg' : '—'), s, conf: 'Measured', note: `${w.n} samples, last 28 days` }; }
  if (k === 'asthma' || k === 'copd') { const id = L === 'county' ? ctx.cty : ctx.tract; const v = ((d.places || {})[k] || {})[id]; if (v == null) return null;
    return { v: v + '%', s: k === 'asthma' ? (v - 7) / 5 * 100 : (v - 4) / 6 * 100, conf: 'Estimated', note: 'CDC PLACES 2023 model estimate' }; }
  if (SVIF[k]) { const id = L === 'county' ? ctx.cty : ctx.tract; const r = (d.svi || {})[id]; const v = r && r[SVIF[k]]; if (v == null || v < 0) return null;
    if (k === 'svi') return { v: v.toFixed(2), s: v * 100, conf: 'Measured', note: 'Percentile vs all US ' + (L === 'county' ? 'counties' : 'tracts') };
    const scale = { pov150: 50, age65: 30, limeng: 20, noveh: 40 }[k]; return { v: v.toFixed(1) + '%', s: v / scale * 100, conf: 'Measured', note: 'ACS 2018–22 via CDC SVI' }; }
  if (k === 'popdens') { const f = ctx.feat; if (!f || !f.area) return null; const v = f.pop / (f.area / 1e6); return { v: Math.round(v).toLocaleString() + ' /km²', s: v / 20000 * 100, conf: 'Measured', note: '2020 Census' }; }
  if (k === 'oldbldg') {
    if (L === 'bg') { const x = (d.pre78 || {})[ctx.bg]; if (!x || !x.known) return null; const p = 100 * x.old / x.known; return { v: Math.round(p) + '% of ' + x.known, s: p, conf: 'Measured', note: 'Share of buildings built before 1978 (lead-paint era)' }; }
    const y = ctx.bldg && ctx.bldg.year; if (!y) return { v: null, s: null, conf: 'Insufficient data', note: 'Year built not recorded' };
    return { v: 'Built ' + y, s: y < 1950 ? 90 : y < 1978 ? 70 : 15, conf: 'Measured', note: y < 1978 ? 'Built before 1978 — lead paint possible' : 'Built after lead-paint ban' };
  }
  return null;
}

export function context(d, level, f) {
  const ctx = { feat: f };
  if (level === 'county') { ctx.cty = f.id; ctx.ctyPt = [f.lon, f.lat]; }
  if (level === 'tract') { ctx.tract = f.id; ctx.cty = f.id.slice(0, 5); ctx.trPt = [f.lon, f.lat]; }
  if (level === 'bg') { ctx.bg = f.id; ctx.tract = f.tract; ctx.cty = f.id.slice(0, 5); ctx.bgPt = [f.lon, f.lat]; }
  if (level === 'community') { ctx.bldg = f; ctx.bg = f.bg; ctx.tract = f.bg && f.bg.slice(0, 11); ctx.cty = '17031'; ctx.pt = f.c; const g = (d.bgs || []).find(b => b.id === f.bg); if (g) ctx.bgPt = [g.lon, g.lat]; }
  const t = ctx.tract && (d.tracts || []).find(x => x.id === ctx.tract); if (t) ctx.trPt = ctx.trPt || [t.lon, t.lat];
  const c = (d.counties || []).find(x => x.id === ctx.cty); if (c) ctx.ctyPt = ctx.ctyPt || [c.lon, c.lat];
  return ctx;
}

export function score(d, level, f) {
  const ctx = context(d, level, f), li = LEVELS.indexOf(level), V = {};
  for (const k of Object.keys(AV)) {
    const a = av(k, level);
    if (a === '-' || a === 'x') { V[k] = { v: null, s: null, conf: a === 'x' ? 'Hidden' : 'Not at this level', note: WHY[k] || 'Not available at this level', avail: a }; continue; }
    let src = level, r;
    if (a === 'n') r = native(d, level, k, { ...ctx, feat: f });
    else { for (let i = li - 1; i >= 0; i--) if (av(k, LEVELS[i]) === 'n') { src = LEVELS[i]; break; }
      const pf = src === 'bg' ? (d.bgs || []).find(b => b.id === ctx.bg) : src === 'tract' ? (d.tracts || []).find(b => b.id === ctx.tract) : null;
      r = native(d, src, k, { ...ctx, feat: pf }); if (r) r = { ...r, conf: r.conf === 'Insufficient data' ? r.conf : 'Estimated', note: 'Inherited from ' + LEVEL_NAME[src].toLowerCase() + ' · ' + r.note }; }
    V[k] = r ? { ...r, s: r.s == null ? null : Math.round(cl(r.s)), avail: a, from: a === 'i' ? LEVEL_NAME[src] : null } : { v: null, s: null, conf: 'Insufficient data', note: 'No data returned', avail: a };
  }
  const cat = {}; for (const L of LAYERS) { const ks = L.kids.length ? L.kids.map(k => k.id) : [L.id]; const ss = ks.map(k => V[k].s).filter(s => s != null); cat[L.id] = ss.length ? Math.round(ss.reduce((x, y) => x + y, 0) / ss.length) : null; }
  const cs = COMPOSITE_CATS.map(k => cat[k]).filter(s => s != null);
  return { vals: V, cat, composite: cs.length ? Math.round(cs.reduce((x, y) => x + y, 0) / cs.length) : null };
}

export const CASES = [
  { id: 'lv', title: 'Little Village smokestack demolition', date: 'Apr 11, 2020', lat: 41.8295, lon: -87.7230, layer: 'pm25', text: 'A developer imploded the former Crawford coal plant smokestack. A dust plume settled over nearby homes during the COVID-19 stay-at-home period; the City fined the developer and later tightened demolition-notice rules.', lesson: 'Short PM spikes need nearby low-cost sensors — regional models miss them.' },
  { id: 'se', title: 'Southeast Side scrap-metal permit fight', date: '2020 – 2022', lat: 41.6830, lon: -87.5480, layer: 'no2', text: 'A metal shredder planned to move from Lincoln Park to the Southeast Side. Residents held a hunger strike and filed a federal civil-rights complaint; in 2022 the City health department denied the operating permit after a health impact assessment.', lesson: 'Cumulative burden (air + vulnerability) shaped the permit decision.' },
  { id: 'hw', title: '1995 Chicago heat wave', date: 'July 12 – 16, 1995', lat: 41.8800, lon: -87.6300, layer: 'feels', text: 'Several days of extreme heat and humidity caused roughly 700 excess deaths in Chicago, concentrated among older, isolated residents in low-income neighborhoods.', lesson: 'Heat risk = temperature × social vulnerability; see Age 65+ and SVI at tract level.' },
  { id: 'ww', title: 'Wastewater as an early warning', date: '2020 – today', lat: 41.8170, lon: -87.7700, layer: 'covid', text: 'Illinois and Chicago labs test sewage from treatment plants and upstream sewers for COVID-19, flu, RSV and mpox. Rising levels can show spread days before clinic cases climb.', lesson: 'Measured at sewershed scale — shown at county level, inherited below, never on buildings.' },
  { id: 'pi', title: 'Pilsen industrial corridor', date: '2002 – 2014', lat: 41.8540, lon: -87.6590, layer: 'pm25', text: 'Residents campaigned for a decade against the Fisk coal plant (closed 2012) and pushed for lead monitoring near a local brass smelter, which later faced federal lead enforcement.', lesson: 'Community-led monitoring turned concerns into enforceable data.' }];
