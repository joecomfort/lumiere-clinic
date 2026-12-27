// Shared by the booking page, the visit page and the Clinic Manager.
const LIVE_URL = 'https://script.google.com/macros/s/AKfycbxz_dMakqEKBsshQ5yWHH2dekyCzv9NmgSaHPj2m917C7WFOwpIQ1jbNU8Vf3R5A8Nx/exec'; // The web app address from Apps Script. It ends in /exec
const API_URL = location.hostname === 'localhost' ? '/api' : LIVE_URL;
const $ = id => document.getElementById(id);
const naira = n => (n < 0 ? '-' : '') + '₦' + Math.abs(Math.round(Number(n || 0))).toLocaleString('en-NG');
const el = (tag, props = {}, ...kids) => {
  const { attrs, ...rest } = props, e = Object.assign(document.createElement(tag), rest);
  for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
  e.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== '' && k !== false));
  return e;
};
const p = (textContent, className = '') => el('p', { textContent, className });
const h = (tag, textContent) => el(tag, { textContent, tabIndex: -1 });
const button = (textContent, onclick, className = 'main') => el('button', { type: 'button', textContent, onclick, className });
const link = (textContent, href, className = 'main') => el('a', { textContent, href, className, ...(/^https:/.test(href) ? { target: '_blank', rel: 'noopener' } : {}) });
const tell = (kind, title, text) => el('div', { className: 'tell ' + kind }, title && el('strong', { textContent: title }), text);
const field = (label, input, hint) => el('label', {}, label, hint && el('span', { className: 'small', textContent: hint }), Object.assign(input, { className: 'field' }));
const tick = (text, checked = false, extra = {}) => { const box = el('input', { type: 'checkbox', checked, ...extra }); return { box, row: el('label', { className: 'tick' }, box, el('span', { textContent: text })) }; };
const sum = (...rows) => el('dl', { className: 'sum' }, rows.filter(Boolean).map(([k, v, c]) => el('div', { className: c || '' }, el('dt', { textContent: k }), el('dd', { textContent: v }))));
const choose = (options, value) => { const s = el('select'); s.append(...options.map(o => Array.isArray(o) ? new Option(o[1], o[0]) : new Option(o, o))); if (value !== undefined) s.value = value; return s; };
const sayDay = (day, o) => new Date(day * 864e5).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const longDay = day => sayDay(day, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = day => sayDay(day, { weekday: 'short', day: 'numeric', month: 'short' });
const sayTime = m => (Math.floor(m / 60) % 12 || 12) + ':' + String(m % 60).padStart(2, '0') + (m < 720 ? ' AM' : ' PM');
const isoDay = day => new Date(day * 864e5).toISOString().slice(0, 10);
const dayFrom = iso => iso ? Date.parse(iso) / 864e5 : NaN;
const clock = ms => sayTime(Math.floor(ms / 60000 + 60) % 1440);
const today = () => Math.floor((Date.now() + 3600000) / 864e5); // Lagos is always one hour ahead of GMT
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const wa = (number, text) => 'https://wa.me/' + number + (text ? '?text=' + encodeURIComponent(text) : '');
let noteTimer;
function note(text) { clearTimeout(noteTimer); $('note').textContent = text; $('note').hidden = false; noteTimer = setTimeout(() => { $('note').hidden = true; }, 6000); }

async function ask(action, args, pin) {
  let res;
  try {
    res = await fetch(API_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, args, ...(pin ? { pin } : {}) }) });
    res = await res.json();
  } catch (e) { throw Object.assign(new Error('No answer. Check your network and try again.'), { lost: true }); }
  if (!res.ok) throw Object.assign(new Error(res.error), { refresh: res.refresh });
  return res.result;
}
/** Runs a job from a button: shows that it is working, stops double taps, and shows any error beside it. */
async function working(btn, error, words, job) {
  const old = btn.textContent;
  error.textContent = ''; btn.disabled = true; btn.textContent = words;
  try { return await job(); } catch (e) { error.textContent = e.message; error.scrollIntoView({ block: 'nearest' }); if (e.refresh) return e; } finally { btn.disabled = false; btn.textContent = old; }
}
const errorLine = () => el('p', { className: 'err', attrs: { role: 'alert' } });
/** Makes a picture small enough to send on a weak network. Returns base64 JPEG. */
async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch (e) { throw new Error('That file is not a picture. Send a screenshot or photo.'); }
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)), c = el('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .75).split(',')[1];
}
const lamps = (done, all, mini) => el('ul', { className: 'lamps' + (mini ? ' mini' : ''), attrs: { role: 'img', 'aria-label': done + ' of ' + all + ' sessions done' } }, Array.from({ length: Math.min(all, 30) }, (_, i) => el('li', { className: i < done ? 'on' : '' })));

/** Day and time picker. data is {days, staff}. Calls onpick({day, minute, staff}) or onpick(null). */
function timePicker(data, onpick) {
  const box = el('div'), who = choose([['', 'Anyone'], ...data.staff.map(s => [s.id, s.name + ', ' + s.role])]), rest = el('div');
  let day = null, minute = null;
  const free = t => !who.value || t[1].includes(who.value);
  const draw = () => {
    const days = data.days.map(d => [d[0], d[1].filter(free)]).filter(d => d[1].length);
    if (!days.length) { rest.replaceChildren(tell('warn', 'No free times', 'Try "Anyone", or message us.')); return onpick(null); }
    if (!days.some(d => d[0] === day)) { day = days[0][0]; minute = null; }
    const all = data.days.flatMap(d => d[1].map(t => t[0])), open = Math.min(...all), close = Math.max(...all) + 30, times = days.find(d => d[0] === day)[1];
    if (!times.some(t => t[0] === minute)) minute = null;
    const strip = el('div', { className: 'days', attrs: { role: 'group', 'aria-label': 'Day' } }, days.map(d => { const on = new Set(d[1].map(t => t[0]));
      return el('button', { type: 'button', className: 'day', onclick: () => { day = d[0]; minute = null; const x = strip.scrollLeft; draw(); rest.querySelector('.days').scrollLeft = x; rest.querySelector('.day[aria-pressed=true]').focus({ preventScroll: true }); }, attrs: { 'aria-pressed': d[0] === day, 'aria-label': longDay(d[0]) + ', ' + plural(d[1].length, 'free time') } },
        el('span', { textContent: sayDay(d[0], { weekday: 'short' }) }), el('b', { textContent: sayDay(d[0], { day: 'numeric' }) }), el('span', { textContent: sayDay(d[0], { month: 'short' }) }), el('i', {}, Array.from({ length: (close - open) / 30 }, (_, i) => el('u', { className: on.has(open + i * 30) ? 'on' : '' })))); }));
    const part = (name, from, to) => { const list = times.filter(t => t[0] >= from && t[0] < to); return list.length ? [p(name, 'part'), el('div', { className: 'times' }, list.map(t => el('button', { type: 'button', className: 'time', textContent: sayTime(t[0]), onclick: () => { minute = t[0]; rest.querySelectorAll('.time').forEach(b => b.setAttribute('aria-pressed', b.textContent === sayTime(minute))); onpick({ day, minute, staff: who.value }); }, attrs: { 'aria-pressed': t[0] === minute } })))] : []; };
    rest.replaceChildren(strip, h('h3', longDay(day)), ...part('Morning', 0, 720), ...part('Afternoon', 720, 1020), ...part('Evening', 1020, 1440));
    onpick(minute === null ? null : { day, minute, staff: who.value });
  };
  who.onchange = draw;
  if (data.staff.length > 1) box.append(field('With', who));
  box.append(rest); draw();
  return box;
}
const bankBox = (bank, amount) => bank ? el('div', {}, sum(['Bank', bank.bank], ['Account number', bank.number], ['Account name', bank.name], ['Amount', naira(amount), 'all']), button('Copy account number', async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText(bank.number); b.textContent = 'Copied'; } catch (x) { b.textContent = bank.number; } }, 'other')) : tell('warn', 'Message us for the bank details', 'They are not on this page yet.');
