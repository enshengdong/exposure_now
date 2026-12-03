// Shared catalog, recommendations and helpers for the five demo pages (Demo 1–5).
import IL from './il-county-data.js';
import GEO from './launch-geo-data.js';
import { STATES } from './launch-geo.js';
import NAMES from './geo/county-names.js';
export { IL, GEO };
export const countyName = f => NAMES[f] ? NAMES[f] + ' County' : 'County ' + f;
export const stateName = f => (STATES.find(s => s.fips === f) || { name: 'State ' + f }).name;
const _st = {};
export const loadState = f => _st[f] || (_st[f] = import(new URL('./geo/counties-' + f + '.js', import.meta.url).href).then(m => m.default));
export const placeName = p => p.level === 'state' ? stateName(p.state) : countyName(p.county);

export const PAGES = {
  start: 'Demo%201%20Start.dc.html',
  recommend: 'Demo%202%20Recommend.dc.html',
  fetch: 'Demo%203%20Get%20Data.dc.html',
  profile: 'Demo%204%20Profile.dc.html',
  library: 'Demo%205%20Data%20Library.dc.html'
};
export const STEPS = ['Place & goal', 'Metrics', 'Data', 'Profile'];

export const GOALS = [
  { id: 'resp', name: 'Respiratory risk', read: 'how air quality, smoking and access to care combine into asthma and COPD risk' },
  { id: 'heat', name: 'Heat vulnerability', read: 'who is most at risk during extreme heat, and why' },
  { id: 'lead', name: 'Lead exposure', read: 'where children are most likely to be exposed to lead at home' },
  { id: 'infect', name: 'Respiratory infections', read: 'how fast respiratory viruses are spreading, and who is most exposed' }
];

export const GROUPS = [
  { id: 'phys', name: 'Physical environment' },
  { id: 'built', name: 'Built environment & housing' },
  { id: 'demo', name: 'Demographics' },
  { id: 'ses', name: 'Socioeconomic' },
  { id: 'health', name: 'Health outcomes' },
  { id: 'inf', name: 'Infection signals' }
];

// key: field in il-county-data.js (null = connector not built in this mockup, so "Will fetch").
// levels: native = published at that level · agg = summarised from finer data · null = not available.
const S = {
  air: 'Open-Meteo (CAMS model)', aqs: 'EPA AQS monitors', hms: 'NOAA Hazard Mapping System', hht: 'CDC Heat & Health Tracker',
  nlcd: 'NLCD Tree Canopy (USFS)', acs: 'Census ACS 5-year', svi: 'CDC/ATSDR SVI 2022 (ACS)', epa: 'EPA DWINSA',
  places: 'CDC PLACES', lead: 'CDC / IDPH lead surveillance', nwss: 'CDC NWSS wastewater'
};
const M = (id, name, group, unit, key, src, freq, conf, state, county, dp) => ({ id, name, group, unit, key, src, srcLabel: S[src], freq, conf, levels: { state, county }, dp: dp ?? 1 });
export const CATALOG = [
  M('pm25', 'PM2.5 (modeled, current hour)', 'phys', 'µg/m³', 'pm25', 'air', 'Hourly', 'Estimated', 'agg', 'native'),
  M('o3', 'Ozone (modeled, current hour)', 'phys', 'µg/m³', 'o3', 'air', 'Hourly', 'Estimated', 'agg', 'native', 0),
  M('no2', 'NO₂ (modeled, current hour)', 'phys', 'µg/m³', 'no2', 'air', 'Hourly', 'Estimated', 'agg', 'native'),
  M('pm25aqs', 'PM2.5 annual mean (monitors)', 'phys', 'µg/m³', null, 'aqs', 'Yearly', 'Measured', 'native', 'native'),
  M('smoke', 'Wildfire smoke days', 'phys', 'days', null, 'hms', 'Daily', 'Estimated', 'agg', 'agg', 0),
  M('feels', 'Feels-like temperature (now)', 'phys', '°F', 'feels', 'air', 'Hourly', 'Estimated', 'agg', 'native', 0),
  M('heatdays', 'Extreme heat days', 'phys', 'days', null, 'hht', 'Yearly', 'Measured', 'native', 'native', 0),
  M('canopy', 'Tree canopy cover', 'phys', '%', null, 'nlcd', 'Every few years', 'Measured', 'agg', 'agg'),
  M('pre1980', 'Homes built before 1980', 'built', '%', null, 'acs', 'Yearly', 'Measured', 'native', 'native'),
  M('mobile', 'Mobile homes', 'built', '%', 'mobile', 'svi', 'Every 2 years', 'Measured', 'agg', 'native'),
  M('crowd', 'Crowded housing', 'built', '%', 'crowd', 'svi', 'Every 2 years', 'Measured', 'agg', 'native'),
  M('lsl', 'Lead service lines (estimated)', 'built', 'lines', null, 'epa', 'Every 4 years', 'Estimated', 'native', null, 0),
  M('age65', 'Age 65 and older', 'demo', '%', 'age65', 'svi', 'Every 2 years', 'Measured', 'agg', 'native'),
  M('age17', 'Age 17 and younger', 'demo', '%', 'age17', 'svi', 'Every 2 years', 'Measured', 'agg', 'native'),
  M('limeng', 'Limited English', 'demo', '%', 'limeng', 'svi', 'Every 2 years', 'Measured', 'agg', 'native'),
  M('alone65', 'Adults 65+ living alone', 'demo', '%', null, 'acs', 'Yearly', 'Measured', 'native', 'native'),
  M('svi', 'Social Vulnerability Index', 'ses', 'percentile', 'svi', 'svi', 'Every 2 years', 'Measured', 'agg', 'native', 2),
  M('pov150', 'Below 150% of poverty', 'ses', '%', 'pov150', 'svi', 'Every 2 years', 'Measured', 'agg', 'native'),
  M('noveh', 'Households with no vehicle', 'ses', '%', 'noveh', 'svi', 'Every 2 years', 'Measured', 'agg', 'native'),
  M('uninsured', 'Adults 18–64 without insurance', 'ses', '%', 'uninsured', 'places', 'Yearly', 'Estimated', 'agg', 'native'),
  M('asthma', 'Adult asthma', 'health', '%', 'asthma', 'places', 'Yearly', 'Estimated', 'agg', 'native'),
  M('copd', 'Adult COPD', 'health', '%', 'copd', 'places', 'Yearly', 'Estimated', 'agg', 'native'),
  M('smoking', 'Adult smoking', 'health', '%', 'smoking', 'places', 'Yearly', 'Estimated', 'agg', 'native'),
  M('bll', 'Children with elevated blood lead', 'health', '%', null, 'lead', 'Yearly', 'Measured', 'native', 'native'),
  M('hred', 'Heat-related ER visits', 'health', 'per 100k', null, 'hht', 'Weekly', 'Measured', 'native', null, 0),
  M('ww_covid', 'COVID-19 in wastewater', 'inf', '× 6-mo avg', 'ww_covid', 'nwss', '1–2× weekly', 'Measured', 'agg', 'native', 2),
  M('ww_flu', 'Influenza A in wastewater', 'inf', '× 6-mo avg', 'ww_flu', 'nwss', '1–2× weekly', 'Measured', 'agg', 'native', 2),
  M('ww_rsv', 'RSV in wastewater', 'inf', '× 6-mo avg', 'ww_rsv', 'nwss', '1–2× weekly', 'Measured', 'agg', 'native', 2)
];
// Local-detail metrics that exist only below county level (Cook County deep dive, from cook-data-snapshot.js).
export const FINE = [
  { id: 'popdens', name: 'Population density', group: 'built', unit: '/km²', dp: 0, srcLabel: '2020 Census (TIGERweb)', conf: 'Measured', levels: { tract: 'native', bg: 'native' } },
  { id: 'oldbldg', name: 'Buildings built before 1978', group: 'built', unit: '%', dp: 0, srcLabel: 'City of Chicago building footprints', conf: 'Measured', levels: { bg: 'native' } },
  { id: 'yearbuilt', name: 'Year built', group: 'built', unit: '', dp: 0, srcLabel: 'City of Chicago building footprints', conf: 'Measured', levels: { community: 'native' } }
];
export const METRIC = Object.fromEntries(CATALOG.concat(FINE).map(m => [m.id, m]));

// Health-based color bands where an official scale exists; everything else is colored by quintiles.
// Ozone and NO₂ bands are EPA AQI ppb breakpoints converted to µg/m³ (×1.96 and ×1.88), so they are approximate.
const AQI = ['Good', 'Moderate', 'Unhealthy for sensitive groups', 'Unhealthy', 'Very unhealthy'];
export const CLS = {
  pm25: { breaks: [9.1, 35.5, 55.5, 125.5], labels: AQI, basis: 'EPA AQI breakpoints for PM2.5 (2024)' },
  pm25aqs: { breaks: [9.1, 35.5, 55.5, 125.5], labels: AQI, basis: 'EPA AQI breakpoints for PM2.5 (2024)' },
  o3: { breaks: [108, 139, 169, 208], labels: AQI, basis: 'EPA AQI 8-hour ozone bands, converted from ppb (approx.)' },
  no2: { breaks: [100, 190, 679, 1222], labels: AQI, basis: 'EPA AQI 1-hour NO₂ bands, converted from ppb (approx.)' },
  feels: { breaks: [80, 90, 103, 125], labels: ['Below caution', 'Caution', 'Extreme caution', 'Danger', 'Extreme danger'], basis: 'NWS heat index categories' }
};
// What period each value describes, so "now" readings are never read as annual figures.
const TF_SRC = { air: 'Current hour', aqs: 'Annual mean', hms: 'Daily, smoke season', hht: 'Summer season', nlcd: 'Every few years', acs: '5-year survey', svi: '5-year survey, 2018–22', epa: 'Survey estimate', places: 'Annual model estimate', lead: 'Annual', nwss: 'Last 28 days vs 6-month mean' };
const TF_FINE = { popdens: '2020 Census', oldbldg: 'Building records', yearbuilt: 'Building records' };
export const timeframe = id => TF_FINE[id] || TF_SRC[(METRIC[id] || {}).src] || '';
export const SRC_HOST = { air: 'air-quality-api.open-meteo.com', aqs: 'aqs.epa.gov', hms: 'ospo.noaa.gov', hht: 'ephtracking.cdc.gov', nlcd: 'mrlc.gov', acs: 'api.census.gov', svi: 'onemap.cdc.gov', epa: 'epa.gov', places: 'data.cdc.gov', lead: 'dph.illinois.gov', nwss: 'data.cdc.gov' };
export const SRC_KEY = { air: 'air', svi: 'svi', places: 'places', nwss: 'ww' };
export const inStore = m => !!m.key;

// What the AI drafts for each goal: catalog ids, a one-line reason, and whether it is pre-selected.
const R = (id, why, pick = true) => ({ id, why, pick });
export const RECS = {
  resp: [
    R('pm25', 'Fine particles reach deep into the lungs and drive asthma and COPD flare-ups.'),
    R('o3', 'Ozone irritates airways, most on warm afternoons.'),
    R('no2', 'Tracks traffic pollution, linked to new childhood asthma.'),
    R('pm25aqs', 'Monitor-measured annual mean, to check the modeled values.'),
    R('smoke', 'Smoke episodes cause short PM2.5 spikes. Worth adding for summer and fall.', false),
    R('asthma', 'The outcome itself: adult asthma prevalence.'),
    R('copd', 'The second core respiratory outcome.'),
    R('smoking', 'The largest non-environmental COPD risk. Needed to read air effects fairly.'),
    R('age65', 'Older adults are more sensitive to air pollution.'),
    R('pov150', 'Lower income limits access to care and to cleaner housing.'),
    R('uninsured', 'No insurance delays treatment of flare-ups.'),
    R('ww_flu', 'Flu activity raises respiratory hospital visits.'),
    R('ww_rsv', 'RSV hits young children and older adults hardest.'),
    R('ww_covid', 'Add it if COVID-19 is part of the assessment.', false)
  ],
  heat: [
    R('feels', 'What the heat feels like, combining temperature and humidity.'),
    R('heatdays', 'Counts the days that cause heat illness, not just today’s reading.'),
    R('canopy', 'Shade lowers street temperature. Low canopy marks heat islands.'),
    R('age65', 'Older adults face the highest risk of heat illness.'),
    R('alone65', 'Living alone was the strongest risk factor in Chicago’s 1995 heat wave.'),
    R('pov150', 'Lower income limits air-conditioning use.'),
    R('noveh', 'No car makes cooling centers harder to reach.'),
    R('mobile', 'Mobile homes heat up fast and cool down slowly.'),
    R('copd', 'Chronic lung disease worsens in extreme heat.'),
    R('hred', 'Shows when heat is already sending people to the ER.'),
    R('limeng', 'Helps target heat warnings in other languages.', false)
  ],
  lead: [
    R('pre1980', 'Homes built before 1978 may contain lead paint. 1980 is the closest ACS cut-off.'),
    R('age17', 'Children absorb lead more readily than adults.'),
    R('bll', 'The direct outcome: the share of tested children with elevated blood lead.'),
    R('lsl', 'Lead pipes are a second route of exposure, through drinking water.'),
    R('pov150', 'Lower-income families more often rent older, poorly maintained homes.'),
    R('crowd', 'Crowded, older housing raises exposure to paint dust.'),
    R('svi', 'Overall vulnerability, to prioritize outreach.', false)
  ],
  infect: [
    R('ww_covid', 'Shows community spread days before clinic cases rise.'),
    R('ww_flu', 'An early signal of flu season.'),
    R('ww_rsv', 'An early signal for RSV, which hits infants and older adults.'),
    R('age65', 'Older adults face the most severe outcomes.'),
    R('crowd', 'Crowded homes speed up household spread.'),
    R('uninsured', 'Uninsured adults test and get treated later.'),
    R('svi', 'Overall vulnerability, for targeting resources.'),
    R('noveh', 'No car limits access to testing and vaccination sites.', false)
  ]
};

// Light/dark choice for the data pages, kept per viewer and carried in links.
let _theme = null;
export function getTheme() {
  if (_theme) return _theme;
  try { const q = new URLSearchParams(location.search).get('theme'); if (q === 'dark' || q === 'light') return q; } catch (e) {}
  try { const t = localStorage.getItem('exposure-now-theme'); if (t === 'dark' || t === 'light') return t; } catch (e) {}
  return 'light';
}
export function setTheme(t) { _theme = t; try { localStorage.setItem('exposure-now-theme', t); } catch (e) {} }

export function params() {
  let s; try { s = new URLSearchParams(location.search); } catch (e) { s = new URLSearchParams(''); }
  const p = { level: s.get('level') || 'county', state: s.get('state') || '17', county: s.get('county') || '17031', goal: s.get('goal') || 'resp', m: s.get('m') || '' };
  if (!GOALS.some(g => g.id === p.goal)) p.goal = 'resp';
  if (p.level === 'state') p.county = '';
  return p;
}
export function picked(p) {
  const ids = p.m ? p.m.split(',').filter(id => METRIC[id]) : RECS[p.goal].filter(r => r.pick).map(r => r.id);
  return ids;
}
export function href(page, p, extra) {
  const q = new URLSearchParams({ level: p.level, state: p.state, county: p.county || '', goal: p.goal, ...(extra || {}) });
  if (p.m && !(extra && 'm' in extra)) q.set('m', p.m);
  q.set('theme', getTheme());
  return PAGES[page] + '?' + q.toString();
}

export const val = (id, fips) => { const m = METRIC[id], c = IL.counties[fips]; return m && m.key && c && c[m.key] != null ? c[m.key] : null; };
export const fmt = (id, v) => { if (v == null) return '—'; const m = METRIC[id]; const n = v.toFixed(m.dp); return m.unit === '%' ? n + '%' : m.unit === 'percentile' || !m.unit ? n : n + ' ' + m.unit; };
export function stats(id) {
  const vs = Object.keys(IL.counties).map(f => val(id, f)).filter(v => v != null).sort((a, b) => a - b);
  if (!vs.length) return null;
  const q = t => vs[Math.min(vs.length - 1, Math.floor(t * vs.length))];
  return { n: vs.length, min: vs[0], max: vs[vs.length - 1], median: q(0.5), breaks: [q(0.2), q(0.4), q(0.6), q(0.8)] };
}
export function rank(id, fips) {
  const v = val(id, fips); if (v == null) return null;
  const vs = Object.keys(IL.counties).map(f => val(id, f)).filter(x => x != null);
  return { pos: vs.filter(x => x > v).length + 1, of: vs.length };
}
export const RAMP = ['#cfe3cf', '#f3e3a3', '#f1b85f', '#e0783a', '#a53d2b'];
export const band = (v, st) => v == null || !st ? -1 : st.breaks.filter(b => v >= b).length;
export const takenLabel = () => new Date(IL.takenAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
