window.App = function (root, N, C) {
  'use strict';
  const VER = 24; // זהה למספר ב־version.txt
  const MIN = 60000, HR = 3600000, MAXOPEN = 16 * HR, SV = { '.sv': 'timestamp' };
  const DAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'], MON = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const ABS = { vacation: 'חופש', sick: 'מחלה' }, DEF = { morning: '08:40', evening: '17:00', days: [0, 1, 2, 3, 4], deduct: true, needLoc: false, showHrs: false, asgDay: true }, CUT = +new Date('2026-12-30T00:00'), FAR = 4102444800000;
  const now = () => Date.now(), p2 = n => String(n).padStart(2, '0');
  const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }, ym = t => ymd(t).slice(0, 7);
  const hm = t => { const d = new Date(t); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
  const hms = t => hm(t) + ':' + p2(new Date(t).getSeconds());
  const durS = ms => { const x = Math.max(0, Math.floor(ms / 1000)); return Math.floor(x / 3600) + ':' + p2(Math.floor(x / 60) % 60) + ':' + p2(x % 60); };
  const dur = ms => { const m = Math.max(0, Math.round(ms / MIN)); return Math.floor(m / 60) + ':' + p2(m % 60); };
  const dayName = s => DAYS[new Date(s + 'T12:00').getDay()], dm = s => s.slice(8) + '.' + s.slice(5, 7), mName = m => MON[+m.slice(5) - 1] + ' ' + m.slice(0, 4);
  const addM = (m, n) => { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 + n, 1); return ym(+d); };
  const at = (d, t) => +new Date(d + 'T' + t);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const store = { get: (k, d) => { try { const v = N.get(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set: (k, v) => N.set(k, v == null ? '' : JSON.stringify(v)) };
  const E = c => new Error(c), url = String(C.databaseURL || '').trim().replace(/\/+$/, ''), key = String(C.apiKey || '').trim();
  const uidKey = () => now().toString(36) + rnd(5).toLowerCase();
  function rnd(n) { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', b = new Uint32Array(n); crypto.getRandomValues(b); return [...b].map(x => a[x % a.length]).join(''); }

  // ---------- תקשורת ----------
  let seq = 0; const wait = {};
  const http = (m, u, b) => new Promise(r => { const id = ++seq; wait[id] = r; N.http(id, m, u, b === undefined ? '' : JSON.stringify(b)); });
  function cb(id, s, t) { const r = wait[id]; delete wait[id]; let b = null; try { b = JSON.parse(t); } catch (e) { } if (r) r({ s, b }); }
  const auth = (op, b) => http('POST', `https://identitytoolkit.googleapis.com/v1/accounts:${op}?key=${key}`, b);
  // סיסמת עובד: מספר טלפון, או כל צירוף של אותיות וספרות שהמנהל קבע. קודים ישנים הם בני 12 תווים
  const norm = v => { let s = String(v).trim(); if (/^[\d\s()+.-]+$/.test(s)) { s = s.replace(/\D/g, ''); return s.length >= 11 && s.startsWith('972') ? '0' + s.slice(3).replace(/^0/, '') : s; } return s.toUpperCase().replace(/[^A-Z0-9א-ת]/g, ''); };
  const hex = c => 'h' + [...c].map(x => x.charCodeAt(0).toString(16)).join(''); // כתובת כניסה חייבת להיות באנגלית
  const short = c => 'k' + [...c].map(x => { const n = x.charCodeAt(0); return (n > 1000 ? n - 1488 + 100 : n).toString(36).padStart(2, '0'); }).join(''); // קוד ארוך בעברית: עד 64 תווים בכתובת
  const cred = (c, old) => ({ email: (old ? c.slice(0, 6) : /[א-ת]/.test(c) ? (hex(c).length < 60 ? hex(c) : short(c)) : 'w' + c).toLowerCase() + '@clock.example.com', password: c, returnSecureToken: true });
  async function signIn(c) { let r = /^[A-Z0-9]{12}$/.test(c) ? await auth('signInWithPassword', cred(c, true)) : { s: 400 }; if (r.s && r.s !== 200) r = await auth('signInWithPassword', cred(c)); return r; }
  let ses = store.get('ses', null), tok = null, exp = 0, tp = null;
  function setSes(b) { ses = { uid: b.localId, rt: b.refreshToken, role: null }; tok = b.idToken; exp = now() + (b.expiresIn - 300) * 1000; }
  function token(force) {
    if (!force && tok && now() < exp) return Promise.resolve(tok);
    return tp || (tp = (async () => {
      const r = await http('POST', 'https://securetoken.googleapis.com/v1/token?key=' + key, { grant_type: 'refresh_token', refresh_token: ses.rt });
      if (r.s === 200) { tok = r.b.id_token; exp = now() + (r.b.expires_in - 300) * 1000; ses.rt = r.b.refresh_token; store.set('ses', ses); return tok; }
      const m = r.b && r.b.error && r.b.error.message || '';
      throw E(/TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH/.test(m) ? 'gone' : r.s ? 'srv' : 'net');
    })().finally(() => { tp = null; }));
  }
  async function db(m, p, b, q) {
    for (let i = 0; ; i++) {
      const t = await token(i > 0), r = await http(m, `${url}/${p}.json?auth=${t}${q || ''}`, b);
      if (r.s === 200) return r.b;
      if (r.s === 401 && !i) continue;
      throw E(r.s === 401 || r.s === 403 ? 'denied' : r.s ? 'srv' : 'net');
    }
  }
  const MSG = { net: 'אין חיבור לאינטרנט. נסו שוב.', srv: 'השרת לא הגיב כראוי. נסו שוב.', denied: 'אין הרשאה לפעולה הזו.', gone: 'הכניסה פגה. צריך להתחבר מחדש.' };

  // ---------- מצב ----------
  function blank() { return { shifts: {}, abs: {}, emps: {}, codes: {}, set: DEF, me: null, tasks: {}, ts: {}, projs: {}, reqs: {}, asg: {}, places: {}, checks: {}, money: {}, roster: {}, sup: {}, trips: {}, inbox: {} }; }
  let D = store.get('cache', null) || blank(); D = Object.assign(blank(), D);
  let out = store.get('out', []), S = { scr: 'load', tab: 'today', month: ym(now()), emp: null, err: '', busy: false, dlg: null, online: true };
  const save = () => store.set('cache', D), cfg = () => Object.assign({}, DEF, D.set || {}, (D.set || {}).v ? {} : { morning: DEF.morning, evening: DEF.evening }, { // שעות שנשמרו לפני גרסה 8 מוחלפות ב־8:40 וב־17:00
    days: Object.values((D.set || {}).days || DEF.days) });
  const shiftsOf = (u, m) => Object.entries((D.shifts[m] || {})[u] || {}).map(([id, s]) => ({ id, m, u, ...s })).sort((a, b) => a.in - b.in);
  const absOf = (u, m) => Object.entries((D.abs[m] || {})[u] || {}).map(([d, a]) => ({ d, m, u, ...a })).sort((a, b) => a.d < b.d ? -1 : 1);
  const isOpen = s => !s.out && now() - s.in < MAXOPEN;
  const brk = s => (s.brkMs || 0) + (s.brkStart ? now() - s.brkStart : 0);
  const net = s => s.out ? s.out - s.in - (cfg().deduct ? s.brkMs || 0 : 0) : isOpen(s) ? now() - s.in - (cfg().deduct ? brk(s) : 0) : 0;
  const late = s => !s.edited && ((s.inSent && s.inSent - s.in > 10 * MIN) || (s.outSent && s.outSent - s.out > 10 * MIN));
  const recent = u => [...shiftsOf(u, addM(ym(now()), -1)), ...shiftsOf(u, ym(now()))];
  const todayMs = u => { const t = ymd(now()), o = openOf(u); return recent(u).filter(s => ymd(s.in) === t || (o && s.id === o.id)).reduce((n, s) => n + net(s), 0); };
  const openOf = u => recent(u).filter(isOpen).pop();
  function sum(u, m) { const L = shiftsOf(u, m), A = absOf(u, m).filter(a => a.status === 'approved');
    return { ms: L.filter(s => s.out).reduce((n, s) => n + net(s), 0), brk: L.reduce((n, s) => n + (s.out ? s.brkMs || 0 : 0), 0), days: new Set(L.map(s => ymd(s.in))).size, vac: A.filter(a => a.type === 'vacation').length, sick: A.filter(a => a.type === 'sick').length, miss: L.filter(s => !s.out && !isOpen(s)).length }; }

  const seeHrs = () => cfg().showHrs || canEdit(); // כשהמנהל פותח הרשאת תיקון, העובד צריך לראות את השעות כדי לתקן
  const canEdit = () => ses && ses.role === 'emp' && D.me && D.me.editUntil > now();
  const forU = (t, u) => t.scope === 'all' || t.scope === u || !!(t.who || {})[u];
  // ---------- פרויקטים ----------
  // אחראי/ת על מקום בתוך פרויקט: כניסה משלו, עם parent שמצביע על הפרויקט. רואה רק את מה ששלח בעצמו
  const subs = (id, all) => Object.entries(D.projs || {}).filter(([, p]) => p.parent === id && (all || p.active)).map(([k, p]) => ({ id: k, ...p })).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const main = id => ((D.projs || {})[id] || {}).parent || id;
  // מוסד נשמר כמו פרויקט עם kind: 'inst'. העובדים שלו רק מדווחים, ואין לו שעות
  const isInst = id => ((D.projs || {})[main(id)] || {}).kind === 'inst';
  const insts = all => projs(all, true);
  const projs = (all, inst) => Object.entries(D.projs || {}).filter(([, p]) => !p.parent && (p.kind === 'inst') === !!inst && (all || p.active)).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const pName = id => { const p = (D.projs || {})[id] || {}; return (p.parent ? pName(p.parent) + ', ' : '') + (p.name || 'ללא פרויקט'); };
  const reqList = p => Object.entries((D.reqs || {})[p] || {}).map(([id, q]) => ({ id, p, ...q })).sort((a, b) => (b.created || 0) - (a.created || 0));
  const inbox = () => Object.keys(D.projs || {}).filter(p => (D.projs[main(p)] || {}).active).flatMap(reqList).filter(q => q.status === 'new').sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || a.created - b.created);
  const asgOf = u => Object.entries((D.asg || {})[u] || {}).map(([k, a]) => ({ k, ...a })).sort((a, b) => a.t - b.t);
  const projAt = (u, t) => { let p = ''; for (const a of asgOf(u)) if (a.t <= t) p = (a.d === 1 || a.d === undefined && t >= CUT) && ymd(a.t) !== ymd(t) ? '' : a.p; return p; }; // d=1: שיבוץ ליום אחד. שיבוץ ישן בלי סימון נגמר ביום המעבר
  const myProj = () => { const m = D.me || {}; return m.proj && (m.projDay ? m.projDay === ymd(now()) : now() < CUT || m.projDay === 0) ? { id: m.proj, name: m.projName || 'הפרויקט שלי' } : null; };
  // מחלק משמרת סגורה בין פרויקטים לפי השיבוץ. ההפסקה מתחלקת באופן יחסי, כך שהסכום תמיד שווה לשעות המשמרת
  function split(s) {
    if (!s.out) return {}; const tot = net(s); if (s.proj) return { [s.proj === '-' ? '' : s.proj]: tot };
    const cut = [s.in, ...asgOf(s.u).map(a => a.t).filter(t => t > s.in && t < s.out), s.out], R = {};
    for (let i = 1; i < cut.length; i++) { const p = projAt(s.u, cut[i - 1]); R[p] = (R[p] || 0) + (cut[i] - cut[i - 1]) / (s.out - s.in) * tot; }
    return R;
  }
  function projHours(m) { const R = {}; for (const u in D.shifts[m] || {}) for (const s of shiftsOf(u, m)) { const q = split(s); for (const p in q) { R[p] = R[p] || {}; R[p][u] = (R[p][u] || 0) + q[p]; } } return R; }
  const add = o => Object.values(o || {}).reduce((a, b) => a + b, 0);
  const allMonths = () => { const c = ym(now()), t = Math.min(now(), ...projs(true).map(p => p.created || now())), R = []; for (let m = ym(t); m <= c; m = addM(m, 1)) R.push(m); return [...new Set([...R, ...Object.keys(D.shifts)])]; };
  const allLoaded = () => allMonths().every(m => D.shifts[m]);
  const loadAll = () => Promise.all(allMonths().filter(m => !D.shifts[m]).map(loadMonth)).then(() => { save(); draw(); }, () => { });
  const taskList = () => Object.entries(D.tasks || {}).map(([id, t]) => ({ id, ...t })).sort((a, b) => (b.created || 0) - (a.created || 0));
  const myTasks = () => taskList().filter(t => forU(t, ses.uid) && !t.off);
  const solo = t => t.scope !== 'all' && t.scope !== 'some'; // משימה אישית של עובד אחד
  // ---------- מטלות בתוך משימה ----------
  // tasks/id/items: {מזהה: {t: טקסט, n: סדר, r: הגיע מהדיווח}}. הסימון משותף לכל מי שבמשימה: checks/id/מזהה: {s: 'v' או 'x', by}
  const itemsOf = t => Object.entries(t.items || {}).map(([k, x]) => ({ k, ...x })).sort((a, b) => a.n - b.n);
  const chk = (t, k) => ((D.checks || {})[t.id] || {})[k] || {};
  const allV = t => itemsOf(t).every(i => chk(t, i.k).s === 'v');
  const cntS = (t, x) => itemsOf(t).filter(i => chk(t, i.k).s === x).length;
  const rp = t => t.reqp || t.proj; // מי שלח את הדיווח שממנו נוצרה המשימה
  const mark = (x, t) => `<span class="sq ${x || ''}" aria-hidden="true">${x === 'v' ? '✓' : x === 'x' ? '✗' : ''}</span><span class="g">${esc(t)}<small>${x === 'v' ? 'נעשה' : x === 'x' ? 'לא נעשה' : 'פתוח'}</small></span>`;
  const checklist = t => { const L = itemsOf(t); if (!L.length) return ''; const nm = u => u === ses.uid ? '' : (t.names || {})[u] || (D.emps[u] || {}).name || (ses.role === 'emp' ? 'המנהל' : '');
    return `<div class="cl">${L.map(i => { const c = chk(t, i.k), b = (x, g, l) => `<button type="button" class="sq ${c.s === x ? x : ''}" aria-pressed="${c.s === x}" aria-label="${l}: ${esc(i.t)}" data-a="chk" data-v="${t.id}|${i.k}|${x}">${g}</button>`;
      return `<div class="it ${c.s || ''}">${b('v', '✓', 'נעשה')}${b('x', '✗', 'לא נעשה')}<span class="g">${esc(i.t)}<small>${c.s === 'v' ? 'נעשה' : c.s === 'x' ? 'לא נעשה' : 'פתוח'}${c.s && nm(c.by) ? ', ' + esc(nm(c.by)) : ''}</small></span></div>`; }).join('')}</div>`; };
  const prog = t => { const n = itemsOf(t).length, x = cntS(t, 'x'); return n ? tag(allV(t) ? 'ok' : '', `${cntS(t, 'v')} מתוך ${n} נעשו`) + (x ? ' ' + tag('bad', x === 1 ? 'אחת לא נעשתה' : x + ' לא נעשו') : '') : ''; };
  // ---------- כסף ----------
  // רק המנהל קורא: money/emp/עובד: עלות לשעה, money/proj/פרויקט: {bill: מחיר לשעה ללקוח, items: {k: in או out, sum, note, d}}
  const rate = u => +((D.money || {}).emp || {})[u] || 0, pm = q => ((D.money || {}).proj || {})[q] || {};
  const nis = n => `<span class="num" dir="ltr">${Math.round(n).toLocaleString('en-US')} ₪</span>`;
  const nis2 = n => `<span class="num" dir="ltr">${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ₪</span>`;
  const mItems = q => Object.entries(pm(q).items || {}).map(([k, x]) => ({ id: k, ...x })).sort((a, b) => a.d < b.d ? 1 : -1);
  function fin(q, m) { // m: חודש אחד, או בלי כדי לחשב מתחילת הרישום
    let h = 0, lab = 0; const miss = new Set();
    for (const x of m ? [m] : allMonths()) for (const [u, ms] of Object.entries((D.shifts[x] ? projHours(x) : {})[q] || {})) { h += ms; lab += ms / HR * rate(u); if (!rate(u)) miss.add(u); }
    const L = mItems(q).filter(i => !m || i.d.slice(0, 7) === m), sm = k => L.filter(i => i.k === k).reduce((n, i) => n + i.sum, 0), hin = h / HR * (+pm(q).bill || 0), inc = hin + sm('in'), out = lab + sm('out');
    return { h, lab, hin, xin: sm('in'), xout: sm('out'), inc, out, net: inc - out, miss: [...miss] };
  }
  const tst = (u, id) => ((D.ts || {})[u] || {})[id] || {};
  const fmtLoc = l => l ? l.lat.toFixed(5) + ',' + l.lng.toFixed(5) : '';
  const mapLink = (l, t) => l ? `<a href="https://www.google.com/maps?q=${l.lat},${l.lng}" target="_blank" rel="noopener">${t}</a>` : '';
  const realGeo = age => new Promise((res, rej) => { if (!navigator.geolocation) return rej(E('geo')); navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }), () => rej(E('geo')), { enableHighAccuracy: true, timeout: 15000, maximumAge: age === 0 ? 0 : 60000 }); });
  async function needLoc() { if (!cfg().needLoc) return null; toast('מאתר מיקום…'); try { return await (window.__geo || realGeo)(); } catch (e) { toast('צריך לאשר גישה למיקום כדי לרשום כניסה או יציאה.'); return false; } }

  // ---------- מיקומים ----------
  // מאגר משותף. מיקום: name, note (איפה זה), lat+lng או addr, projs: {פרויקט: true}, by ו-byName: מי הוסיף
  const places = () => Object.entries(D.places || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'));
  const placeOf = p => p ? places().find(x => (x.projs || {})[p]) : undefined;
  const taskPlace = t => D.places[t.loc] ? { id: t.loc, ...D.places[t.loc] } : placeOf(t.proj) || (D.projs[t.proj] ? placeOf(main(t.proj)) : undefined) || placeOf(t.reqp) || (D.projs[t.reqp] ? placeOf(main(t.reqp)) : undefined);
  const enc = encodeURIComponent, ll = x => x.lat != null ? x.lat + ',' + x.lng : '';
  const waze = x => 'https://waze.com/ul?' + (ll(x) ? 'll=' + enc(ll(x)) + '&navigate=yes' : 'q=' + enc(x.addr) + '&navigate=yes');
  const gmap = x => 'https://www.google.com/maps/search/?api=1&query=' + enc(ll(x) || x.addr);
  const oldApk = !N.web && !N.resolve; // התקנה ישנה פותחת רק את מפות גוגל
  const go = (x, t, c) => `<a class="${c} abtn" href="${esc(oldApk ? gmap(x) : waze(x))}" target="_blank" rel="noopener">${t}</a>`;
  // בלי קישור גוגל, כדי שהנהג יקבל קישור אחד ברור
  const plText = x => `*${x.name}*${x.note ? '\n' + x.note : ''}${x.addr && x.addr !== x.note ? '\n' + x.addr : ''}\nניווט בוויז:\n${waze(x)}`;
  const wa = t => N.wa ? N.wa(t) : N.share(t); // בהתקנה ישנה נפתחת רשימה שבה בוחרים וואטסאפ
  const sendBtns = x => N.wa ? btn('sendpl', 'וואטסאפ', 'sec', x.id) + btn('sharepl', 'שליחה אחרת', 'sec', x.id) : btn('sendpl', 'שליחה', 'sec', x.id);
  const pickedPl = () => { const L = [...root.querySelectorAll('.dlg [name=pl]:checked')].map(i => D.places[i.value]).filter(Boolean), e = root.querySelector('.dlg .err'); if (!L.length && e) e.textContent = 'צריך לסמן לפחות מיקום אחד.'; return L; };
  const mayEdit = x => ses.role === 'mgr' || x.by === ses.uid;
  function geohash(h) { const B = '0123456789bcdefghjkmnpqrstuvwxyz', la = [-90, 90], ln = [-180, 180]; let e = true; for (const c of h.toLowerCase()) { const v = B.indexOf(c); if (v < 0) return null; for (let b = 4; b >= 0; b--) { const R = e ? ln : la, m = (R[0] + R[1]) / 2; R[v >> b & 1 ? 0 : 1] = m; e = !e; } } return [(la[0] + la[1]) / 2, (ln[0] + ln[1]) / 2]; }
  // מוצא קואורדינטות בתוך קישור של וויז, גוגל או וואטסאפ, או במספרים שהודבקו
  function findLL(v) {
    let t = String(v); try { t = decodeURIComponent(t); } catch (e) { } const n = '(-?\\d{1,3}\\.\\d+)', q = '\\s*,[\\s+]*';
    const h = t.match(/waze\.com\/ul\/h([0-9b-hjkmnp-z]{6,12})/i); let m = h ? [0, ...(geohash(h[1]) || [])] : null;
    for (const x of ['!3d' + n + '!4d' + n, '[?&](?:ll|q|query|destination|daddr|to|latlng)=(?:loc:|ll\\.)?' + n + q + n, '/(?:search|place|dir)/' + n + q + n, '@' + n + q + n, '^\\s*\\(?' + n + '\\s*[, ]\\s*' + n + '\\)?\\s*$']) m = m || t.match(new RegExp(x));
    if (!m || m.length < 3) return null; const lat = +(+m[1]).toFixed(6), lng = +(+m[2]).toFixed(6);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  }
  async function readLoc(v) {
    v = v.trim(); const u = (v.match(/https?:\/\/\S+/) || [])[0]; let f = findLL(u || v); if (f) return f; if (!u) return { addr: v };
    if (N.resolve && /^https:\/\/(maps\.app\.goo\.gl|goo\.gl|(www\.|ul\.)?waze\.com|(www\.|maps\.)?google\.(com|co\.il))\//.test(u)) {
      const r = await new Promise(k => { const id = ++seq; wait[id] = k; N.resolve(id, u); }); if (r.b) { f = findLL(r.b); if (f) return f; try { const q = new URL(r.b).searchParams.get('q'); if (q) return { addr: q.slice(0, 150) }; } catch (e) { } }
    }
    return null;
  }

  // ---------- ציוד, צ׳אט והתראות ----------
  // roster/עובד: {n: שם}. המנהל מעדכן, וכולם קוראים, כדי שעובדים יוכלו לכתוב זה לזה
  // supplies/id: {k: buy|store|low|todo, t, by, n, at, to: למי, proj, task, cn: שם לתצוגה, s: v|x, sby, sn, sat}
  // trips/עובד: {k: buy|store, at}: מי בדרך למחסן או לקניות
  // chat/g/id ו-dm/חדר/id: {t, by, n, at}. inbox/עובד/id: {at, by, k: s|t|g|d, ref, title, text}. מה שלא נקרא עדיין; נמחק כשנכנסים למסך שלו
  const KN = { buy: 'לקנות', store: 'מחסן', low: 'חוסר ציוד כללי במחסן', todo: 'לעשות' }, msgs = {};
  const rname = u => u === ses.uid ? 'אני' : (D.roster[u] || {}).n || (D.emps[u] || {}).name || 'עובד', myName = () => (D.roster[ses.uid] || {}).n || (D.me || {}).name || 'אביחי';
  const mates = () => Object.entries(D.roster).filter(([u]) => u !== ses.uid).map(([u, x]) => ({ u, ...x })).sort((a, b) => !!b.m - !!a.m || a.n.localeCompare(b.n, 'he'));
  const room = u => u === 'g' ? 'chat/g' : 'dm/' + [ses.uid, u].sort().join('_');
  const box = f => Object.entries(D.inbox).filter(([, x]) => f(x)), unS = () => box(x => x.k === 's').length, unC = u => box(x => u === undefined ? x.k === 'g' || x.k === 'd' : u === 'g' ? x.k === 'g' : x.k === 'd' && x.by === u).length;
  const trips = k => Object.entries(D.trips).filter(([, x]) => now() - x.at < 8 * HR && (!k || x.k === k)).map(([u, x]) => ({ u, ...x }));
  // מצלצל אצל כל מי שברשימה, חוץ ממי שכתב
  const note = (to, k, title, text) => S.noCh ? {} : Object.fromEntries([...new Set(to)].filter(u => u !== ses.uid && D.roster[u]).map(u => [`inbox/${u}/${uidKey()}`, { at: SV, by: ses.uid, k, title: title.slice(0, 80), text: String(text || '').slice(0, 160) }]));
  const all = () => Object.keys(D.roster);
  const supList = () => Object.entries(D.sup).map(([id, x]) => ({ id, ...x })).filter(x => x.s !== 'v' || now() - x.sat < 24 * HR).sort((a, b) => (a.s === 'v') - (b.s === 'v') || a.at - b.at);
  // f: {to, ctx}. ctx: g כללי, p|פרויקט, t|משימה, או ריק: הכול
  const supFit = (x, f) => (!f.to || x.to === f.to) && (!f.ctx || (f.ctx === 'g' ? !x.task && !x.proj : f.ctx[0] === 't' ? x.task === f.ctx.slice(2) : x.proj === f.ctx.slice(2)));
  const supCtx = c => { if (!c || c === 'g') return {}; const id = c.slice(2); if (c[0] === 'p') return { proj: id, cn: D.projs[id] ? pName(id) : (D.me || {}).projName || 'פרויקט' };
    const t = D.tasks[id]; if (!t) return {}; const x = { task: id, cn: solo(t) ? 'משימה אישית' : t.title }; if (t.proj) x.proj = D.projs[t.proj] ? main(t.proj) : t.proj; return x; };
  const supNew = (k, t, f, quiet) => { const x = { k, t: t.slice(0, 120), by: ses.uid, n: myName(), at: SV, ...supCtx(f.ctx) }; if (f.to) x.to = f.to; const W = trips(k === 'low' ? 'buy' : k).map(q => q.u); // חוסר במחסן מצלצל אצל המנהל ואצל מי שבקניות
    return { [`supplies/${uidKey()}`]: x, ...(quiet ? {} : note(f.to ? [f.to] : k === 'low' ? [...W, ...all().filter(u => D.roster[u].m)] : W.length ? W : all(), 's', `${myName()}: ${k === 'buy' ? 'לקנות' : k === 'store' ? 'להביא מהמחסן' : k === 'low' ? 'חסר במחסן' : 'לעשות'}`, t + (x.cn ? ', ' + x.cn : ''))) }; };
  // בפתיחת משימה: שורה לכל פריט
  const supF = () => S.noCh ? '' : `<fieldset><legend>חומר וציוד (לא חובה)</legend><p class="mut" style="margin:0 0 4px">כל פריט בשורה משלו.</p><label>לקנות<textarea name="sbuy" rows="2" maxlength="1500" style="width:100%;font:inherit"></textarea></label><label>מחסן<textarea name="sstore" rows="2" maxlength="1500" style="width:100%;font:inherit"></textarea></label></fieldset>`;
  const taskExtra = (f, id, t) => { if (S.noCh) return {}; const P = {}, old = D.tasks[id]; D.tasks[id] = t; for (const k of ['buy', 'store']) for (const l of (f['s' + k] ? f['s' + k].value : '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 40)) Object.assign(P, supNew(k, l, { ctx: 't|' + id }, true)); if (old) D.tasks[id] = old; else delete D.tasks[id];
    return { ...P, ...note(t.scope === 'all' ? actives().map(e => e.u) : t.who ? Object.keys(t.who) : [t.scope], 't', 'משימה חדשה: ' + t.title, t.projName || '') }; };
  let ac = null; addEventListener('pointerdown', () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) { } }, true);
  function beep() { try { if (navigator.vibrate) navigator.vibrate([120, 80, 120]); if (!ac) return; for (let i = 0; i < 3; i++) { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .25; o.frequency.value = 1760; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.5, t + .01); g.gain.setValueAtTime(.5, t + .13); g.gain.exponentialRampToValueAtTime(.0001, t + .15); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .16); } } catch (e) { } }
  async function getChat() {
    let no = false; const g = k => db('GET', k).then(v => v || {}, e => { if (e.message !== 'denied') throw e; no = true; return {}; });
    const [a, b, c, d] = await Promise.all([g('roster'), g('supplies'), g('trips'), g('inbox/' + ses.uid)]); S.noCh = no; D.roster = a; D.sup = b; D.trips = c; D.inbox = d; if (no) return;
    const last = store.get('lastN', 0), N0 = Object.values(d).filter(x => x.at > last).sort((x, y) => x.at - y.at); if (N0.length) store.set('lastN', N0[N0.length - 1].at);
    const see = x => (x.k === 'g' || x.k === 'd') && !document.hidden && !S.dlg && S.tab === 'chat' && !S.rl && S.room === (x.k === 'g' ? 'g' : x.by), F = last ? N0.filter(x => !see(x)) : [];
    if (!last) store.set('lastN', N0.length ? N0[N0.length - 1].at : 1);
    if (F.length) { const big = F.length > 3, x = F[F.length - 1];
      const own = N.note && (big ? [{ at: x.at, k: 'all', by: '', title: `יש לך ${F.length} הודעות חדשות`, text: '' }] : F).map(q => N.note(JSON.stringify({ at: q.at, k: q.k, by: q.by, title: q.title, text: q.text || '' }))).every(v => v !== false); if (!own) { beep(); setTimeout(() => toast(big ? `יש לך ${F.length} הודעות חדשות` : F.map(q => q.title + (q.text ? ': ' + q.text : '')).join(' | ')), 50); } }
    if (S.tab === 'chat' && S.room) await getMsgs(S.room); else if (ses.role === 'emp' && S.tab === 'today') await getMsgs('g');
    return !!last && N0.some(x => x.k === 't');
  }
  const getMsgs = u => db('GET', room(u), undefined, '&orderBy=%22%24key%22&limitToLast=100').then(v => { msgs[u] = v || {}; });
  const hid = () => document.hidden && !N.bg; // במחשב ממשיכים לקבל הודעות גם כשהחלון ממוזער
  let pl = null; const pull = () => !ses || !ses.role || ses.role === 'proj' || hid() ? Promise.resolve() : pl || (pl = getChat().then(t => { S.online = true; save(); draw(); if (t) refresh(); }, () => { }).finally(() => { pl = null; }));
  let es = null, esT = ''; async function live() { // חיבור פתוח בזמן שהאפליקציה על המסך
    if (!ses || !ses.role || ses.role === 'proj' || S.noCh || hid() || !window.EventSource) { if (es) es.close(); es = null; return; }
    let t; try { t = await token(); } catch (e) { return; } if (es && es.readyState !== 2 && esT === t) return; if (es) es.close(); esT = t;
    es = new EventSource(`${url}/inbox/${ses.uid}.json?auth=${t}`); let first = true; const f = () => { if (first) { first = false; return; } pull(); }; es.addEventListener('put', f); es.addEventListener('patch', f); for (const k of ['cancel', 'auth_revoked']) es.addEventListener(k, () => { if (es) es.close(); es = null; });
  }
  document.addEventListener('visibilitychange', live);

  // ---------- טעינה ----------
  async function loadMonth(m) {
    const suf = ses.role === 'emp' ? '/' + ses.uid : '';
    const [s, a] = await Promise.all([db('GET', `shifts/${m}${suf}`), db('GET', `absences/${m}${suf}`)]);
    if (ses.role === 'emp' && out.length) return;
    D.shifts[m] = suf ? { [ses.uid]: s || {} } : s || {}; D.abs[m] = suf ? { [ses.uid]: a || {} } : a || {};
  }
  // לעובד אין גישה לרשימת העובדים, ולכן השמות של מי שאיתו נשמרים בתוך המשימה. כאן הם מתעדכנים אחרי כל שינוי
  // off: הפרויקט של המשימה סגור, והיא לא מוצגת לעובדים עד שפותחים אותו
  async function heal() {
    if (S.rules) return; const P = {}, E = actives(), key = o => JSON.stringify(Object.entries(o || {}).sort());
    for (const t of taskList()) {
      if (!String(t.title || '').trim()) { P[`tasks/${t.id}`] = null; continue; } // שארית של משימה שנמחקה
      const names = solo(t) ? null : Object.fromEntries(E.filter(e => forU(t, e.u)).map(e => [e.u, e.name])), off = !!D.projs[t.proj] && !(D.projs[main(t.proj)] || {}).active;
      if (key(names) !== key(t.names)) P[`tasks/${t.id}/names`] = names;
      if (off !== !!t.off) P[`tasks/${t.id}/off`] = off || null;
      const q = t.req && itemsOf(t).length && !S.noPl && (D.reqs[rp(t)] || {})[t.req]; if (q && allV(t) !== !!q.done) P[`requests/${rp(t)}/${t.req}/done`] = allV(t) ? SV : null;
    }
    if (!S.noCh) {
      const R = { [ses.uid]: { n: 'אביחי', m: true }, ...Object.fromEntries(E.map(e => [e.u, { n: e.name }])) }, kr = o => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k].n]));
      if (kr(R) !== kr(D.roster)) { P.roster = R; D.roster = R; }
      for (const [k, x] of Object.entries(D.sup)) if (x.s === 'v' && now() - x.sat > 14 * 24 * HR) P[`supplies/${k}`] = null;
    }
    if (!Object.keys(P).length) return;
    await db('PATCH', '', P);
    for (const k in P) { if (k === 'roster') continue; if (k[0] === 's') { delete D.sup[k.split('/')[1]]; continue; } if (k[0] === 'r') { const [, a, b] = k.split('/'); if (P[k]) D.reqs[a][b].done = now(); else delete D.reqs[a][b].done; continue; } const [, id, f] = k.split('/'); if (!f) delete D.tasks[id]; else if (P[k] === null) delete D.tasks[id][f]; else D.tasks[id][f] = P[k]; }
  }
  // המאגר דורש כלל אחד חדש ב־Firebase. עד שיעודכן, שאר האפליקציה עובדת כרגיל
  const getPlaces = async () => { let no = false; const g = k => db('GET', k).then(v => v || {}, e => { if (e.message !== 'denied') throw e; no = true; return {}; });
    const [a, b, c] = await Promise.all([g('places'), g('checks'), ses.role === 'mgr' ? g('money') : {}]); D.places = a; D.checks = b; D.money = c; S.noPl = no; };
  let rl = null;
  function refresh() { return rl || (rl = doRefresh().finally(() => { rl = null; })); }
  // נתונים שדורשים את הכללים החדשים במאגר. אם עוד לא עודכנו, שאר האפליקציה ממשיכה לעבוד
  const opt = p => db('GET', p).catch(e => { if (e.message !== 'denied') throw e; S.rules = true; return null; });
  async function doRefresh() {
    if (!ses || !ses.role) return;
    try {
      const c = ym(now());
      if (ses.role === 'proj') {
        await flush();
        const [me, rq] = await Promise.all([db('GET', 'projects/' + ses.uid), db('GET', 'requests/' + ses.uid)]);
        if (!me || !me.active) return logout('הגישה לפרויקט נסגרה.');
        D.me = me; if (!out.length) D.reqs = { [ses.uid]: rq || {} }; S.online = true; save(); return draw();
      }
      if (ses.role === 'emp') {
        await flush();
        const [me, st, tk, ts] = await Promise.all([db('GET', 'employees/' + ses.uid), db('GET', 'settings'), opt('tasks'), opt('taskState/' + ses.uid)]);
        if (!me || !me.active) return logout('החשבון הושבת על ידי המנהל.');
        D.me = me; D.set = st || DEF; D.tasks = Object.fromEntries(Object.entries(tk || {}).filter(([, t]) => forU(t, ses.uid))); D.ts = { [ses.uid]: ts || {} }; await getPlaces(); await getChat();
      } else {
        const [em, st, co, tk, ts] = await Promise.all([db('GET', 'employees'), db('GET', 'settings'), db('GET', 'codes'), db('GET', 'tasks'), db('GET', 'taskState')]);
        S.rules = false; const [pj, rq, ag] = await Promise.all([opt('projects'), opt('requests'), opt('assign')]); D.projs = pj || {}; D.reqs = rq || {}; D.asg = ag || {};
        D.emps = em || {}; D.set = st || DEF; D.codes = co || {}; D.tasks = tk || {}; D.ts = ts || {}; await getPlaces(); await getChat(); await heal();
      }
      await Promise.all([...new Set([c, addM(c, -1), S.month])].map(loadMonth));
      S.online = true; save();
    } catch (e) {
      if (e.message === 'gone') return logout(MSG.gone);
      if (e.message === 'denied' && ses.role !== 'mgr') return logout('החשבון הושבת על ידי המנהל.');
      S.online = false;
    }
    sync(); draw(); live(); if (ses && ses.role === 'mgr') pairEnd(true).catch(() => { });
  }
  let fl = null;
  function flush() {
    return fl || (fl = (async () => {
      while (out.length) {
        const o = out[0];
        try { await db('PATCH', '', o.p); }
        catch (e) {
          if (e.message !== 'denied') throw e;
          // ייתכן שהפעולה כבר נקלטה והתשובה אבדה בדרך
          let ok = false; try { ok = await db('GET', o.c[0]) === o.c[1]; } catch (x) { if (x.message !== 'denied') throw x; }
          if (!ok) { S.fail = `הפעולה "${o.n}" לא נקלטה. פנו למנהל לתיקון השעות.`; }
        }
        out.shift(); store.set('out', out);
      }
    })().finally(() => { fl = null; }));
  }
  function push(n, p, c) {
    for (const k in p) { // עדכון מיידי במכשיר
      const a = k.split('/'); if (a[0] === 'events') continue;
      let o = a[0] === 'shifts' ? D.shifts : a[0] === 'taskState' ? D.ts : a[0] === 'requests' ? D.reqs : a[0] === 'checks' ? D.checks : D.abs; for (let i = 1; i < a.length - 1; i++) o = o[a[i]] = o[a[i]] || {};
      const fix = v => v && v['.sv'] ? now() : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([q, w]) => [q, fix(w)])) : v, v = fix(p[k]);
      if (v === null) delete o[a[a.length - 1]]; else o[a[a.length - 1]] = v;
    }
    out.push({ n, p, c }); store.set('out', out); save(); sync(); draw(); return refresh();
  }
  // מעביר לצד האנדרואיד את מה שדרוש לתזכורות ולהתראות
  function sync() {
    if (!ses) return;
    if (ses.role === 'emp') {
      const c = cfg(), o = openOf(ses.uid), L = recent(ses.uid), l = L[L.length - 1], off = [];
      for (const m in D.abs) for (const a of absOf(ses.uid, m)) off.push(a.d);
      N.reminders(JSON.stringify({ morning: c.morning, evening: c.evening, days: c.days, openIn: o ? o.in : 0, lastIn: l ? l.in : 0, off }));
      if (N.live) N.live(o && !S.noCh ? JSON.stringify({ url, key, rt: ses.rt, uid: ses.uid, openIn: o.in }) : '');
    } else if (ses.role === 'mgr') {
      N.manager(JSON.stringify({ url, key, rt: ses.rt, names: Object.fromEntries([...Object.entries(D.emps).map(([u, e]) => [u, e.name]), ...Object.keys(D.projs).map(p => [p, pName(p)])]) }));
      if (N.live) N.live(S.noCh ? '' : JSON.stringify({ url, key, rt: ses.rt, uid: ses.uid }));
    }
  }
  function logout(msg) { ses = null; tok = null; out = []; D = blank(); if (es) es.close(); es = null; store.set('lastN', 0); store.set('wage', 0); store.set('ses', null); store.set('out', []); save(); N.signedOut(); S = { scr: 'who', tab: 'today', month: ym(now()), err: msg || '', online: true }; draw(); }
  // ---------- חיבור מכשיר נוסף למנהל בקוד ----------
  // הקוד הוא חשבון זמני. המנהל משאיר לו ב־inbox את החיבור שלו, המכשיר החדש קורא פעם אחת, מוחק את ההודעה ואת החשבון
  const PAIR = 10 * MIN, tempGet = (u, t) => http('GET', `${url}/inbox/${u}.json?auth=${t}`), tempDel = (u, t) => http('PATCH', `${url}/.json?auth=${t}`, { [`inbox/${u}/pair`]: null });
  async function pairNew() {
    await pairEnd(); await token();
    const b = new Uint32Array(10); crypto.getRandomValues(b); const c = [...b].map((x, i) => i ? x % 10 : 1 + x % 9).join('');
    const q = await auth('signUp', cred(c)); if (q.s !== 200) throw E('net');
    store.set('pair', { c, t: now() }); await db('PATCH', '', { [`inbox/${q.b.localId}/pair`]: { at: SV, by: ses.uid, k: 'pair', title: 'pair', uid: ses.uid, rt: ses.rt } });
    setTimeout(() => pairEnd().catch(() => { }), PAIR); return c;
  }
  async function pairEnd(old) { // old: רק אם עבר הזמן
    const p = store.get('pair', null); if (!p || (old && now() - p.t < PAIR)) return;
    const q = await auth('signInWithPassword', cred(p.c)); if (!q.s) return;
    if (q.s === 200) { await tempDel(q.b.localId, q.b.idToken); await auth('delete', { idToken: q.b.idToken }); }
    store.set('pair', null);
  }
  async function enter() {
    const m = await db('GET', 'meta/manager');
    if (m === ses.uid) ses.role = 'mgr';
    else { let e = null; try { e = await db('GET', 'employees/' + ses.uid); } catch (x) { if (x.message !== 'denied') throw x; } let role = 'emp';
      if (!e) { try { e = await db('GET', 'projects/' + ses.uid); role = 'proj'; } catch (x) { if (x.message !== 'denied') throw x; } }
      if (!e || !e.active) throw E('noemp'); ses.role = role; D.me = e; }
    store.set('ses', ses); S.scr = 'main'; S.err = ''; if (ses.role !== 'proj') N.askPermissions(ses.role); draw(); refresh();
  }

  // ---------- מסכים ----------
  const pin = () => N.pin ? btn('pin', 'קיצור דרך למסך הבית', 'link') : '';
  const BR = `<div class="brand"><img src="roof-white.png" alt=""><span>אביחי פילו<small>תוספות בנייה וקונסטרוקציה</small></span></div>`;
  const tag = (c, t) => `<span class="tag ${c}">${t}</span>`, btn = (a, t, c = 'btn', v = '') => `<button type="button" class="${c}" data-a="${a}" data-v="${esc(v)}"${S.busy ? ' disabled' : ''}>${t}</button>`;
  const range = s => s.out ? `<span class="t num">${hm(s.in)}–${hm(s.out)}</span>` : `<span class="num">כניסה ${hm(s.in)}</span>`;
  const flags = s => (!s.out && !isOpen(s) ? tag('bad', 'חסרה יציאה') : '') + (s.edited ? tag('', s.byEmp ? 'עודכן על ידי העובד' : 'תוקן') : '') + (s.inLoc || s.outLoc ? tag('in', 'מיקום') : '') + (late(s) ? tag('brk', 'נשלח באיחור') : '');
  const monthBar = x => `<div class="bar">${btn('mon', 'הקודם', 'sec', -1)}<b>${mName(S.month)}</b>${btn('mon', 'הבא', 'sec', 1)}<span class="sp"></span>${x || ''}</div>`;
  const V = {
    load: () => `<main class="nar"><p class="mut">טוען…</p></main>`,
    cfg: () => `<main class="nar"><h1>האפליקציה עוד לא מחוברת</h1><p>צריך למלא את הקובץ config.js לפי שלב 1 במדריך, ולבנות את האפליקציה מחדש.</p></main>`,
    who: () => C.mode === 'mgr' ? mlogV() : C.mode === 'proj' ? whoP() : `<main class="nar"><div style="height:3vh"></div><img class="hero" src="logo-full.png" alt="אביחי פילו, תוספות בנייה וקונסטרוקציה"><h1 style="font-size:28px;text-align:center">שעון נוכחות</h1><p class="mut">נכנסים עם מספר הטלפון שלכם, או עם הסיסמה שקיבלתם מהמנהל.</p>
      <form class="card" data-f="join"><label>מספר טלפון או סיסמה<input name="code" autocapitalize="characters" autocomplete="off" dir="ltr" required></label><div class="err" role="alert">${esc(S.err)}</div><button class="btn full"${S.busy ? ' disabled' : ''}>כניסה לאפליקציה</button></form>
      <p style="text-align:center;margin-top:16px">${btn('go', 'אני המנהל', 'link', 'mlog')}</p></main>`,
    mlog: () => mlogV(),
    main: () => ses.role === 'mgr' ? mgr() : ses.role === 'proj' ? proj() : emp()
  };
  const instMe = () => (D.me || {}).kind === 'inst';
  const whoP = () => `<main class="nar"><div style="height:3vh"></div><img class="hero" src="logo-full.png" alt="אביחי פילו, בנייה וקונסטרוקציה"><h1 style="font-size:28px;text-align:center">משימות ותקלות</h1><p class="mut" style="text-align:center">כאן שולחים לאביחי משימות ותקלות לטיפול ורואים מה מצבן.</p>
      <form class="card" data-f="join"><label>קוד הכניסה<input name="code" value="${esc(C.code || '')}" autocapitalize="characters" autocomplete="off" dir="ltr" required></label><div class="err" role="alert">${esc(S.err)}</div><button class="btn full"${S.busy ? ' disabled' : ''}>כניסה</button></form></main>`;
  const rTag = q => q.done ? tag('ok', 'בוצעה') : q.status === 'ok' ? tag('brk', 'בטיפול') : q.status === 'no' ? tag('bad', 'לא אושרה') : tag('', 'נשלחה, ממתינה');
  const rBody = q => `${q.place ? `<p style="margin:4px 0"><b>איפה:</b> ${esc(q.place)}</p>` : ''}${q.note ? `<p style="margin:4px 0">${esc(q.note)}</p>` : ''}${q.items ? `<div class="cl">${itemsOf(q).map(i => { const x = (q.checks || {})[i.k]; return `<div class="it ${x || ''}">${mark(x, i.t)}</div>`; }).join('')}</div>` : ''}${q.from ? `<p class="mut" style="margin:4px 0">דיווח: ${esc(q.from)}</p>` : ''}`;
  const when = t => dm(ymd(t)) + ' ' + hm(t);
  function proj() { // המסך של מנהל העבודה בפרויקט. שמות העובדים לא מוצגים כאן
    const L = reqList(ses.uid), o = L.filter(q => !q.done && q.status !== 'no'), d = L.filter(q => q.done || q.status === 'no').slice(0, 30);
    const card = q => `<div class="card tk"><h3>${esc(q.title)} ${q.urgent ? tag('bad', 'דחוף') : ''}</h3>${rBody(q)}<p style="margin:8px 0 0">${rTag(q)} <span class="mut num">${q.done ? 'בוצעה ' + when(q.done) : 'נשלחה ' + when(q.created || now())}</span></p>${q.reply ? `<p class="mut" style="margin:6px 0 0">תשובה: ${esc(q.reply)}</p>` : ''}${q.status === 'new' ? btn('reqdel', instMe() ? 'ביטול הפנייה' : 'ביטול המשימה', 'link', q.id) : ''}</div>`;
    return `<header><div>${BR}<h1 style="margin-top:6px">${esc(((D.me || {}).title ? D.me.title + ', ' : '') + ((D.me || {}).name || ''))}</h1></div></header><main class="nar">
      ${S.fail ? `<div class="note" role="alert">${esc(S.fail)} ${btn('okfail', 'הבנתי', 'link')}</div>` : ''}
      ${S.online ? '' : `<div class="note">${out.length ? 'אין אינטרנט. המשימה נשמרה ותישלח כשיהיה חיבור.' : 'אין חיבור כרגע. מוצג המצב האחרון שנשמר.'}</div>`}
      ${btn('newreq', instMe() ? 'דיווח על תקלה או תלונה' : 'משימה חדשה', 'btn full tall')}
      <h2>פתוחות ${o.length ? tag('', o.length) : ''}</h2>${o.map(card).join('') || `<div class="card mut">${instMe() ? 'אין פניות פתוחות.' : 'אין משימות פתוחות. לוחצים על ״משימה חדשה״ ושולחים.'}</div>`}
      ${d.length ? `<h2>הסתיימו</h2>${d.map(card).join('')}` : ''}<p style="margin-top:16px">${N.web ? '' : pin()} ${btn('logout', 'יציאה מהאפליקציה', 'link')}</p></main>`;
  }
  const pairF = () => `<form data-f="pair" class="card" style="margin-bottom:12px"><h2 style="margin:0 0 4px">כניסה עם קוד מהטאבלט</h2><p class="mut" style="margin:0 0 10px">בטאבלט: הגדרות, ״חיבור מכשיר נוסף למנהל״, ואז ״קבלת קוד״.</p><label>הקוד, 10 ספרות<input name="code" inputmode="numeric" autocomplete="off" maxlength="16" required style="font-size:24px;text-align:center;direction:ltr"></label><div class="err" role="alert"></div><button class="btn full">כניסה עם קוד</button></form>`;
  const IC = Object.fromEntries(Object.entries({
    today: '<path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    tasks: '<path d="M4 5h16v15H4z"/><path d="m8 12.500 3 3 5.500-6"/>', projs: '<path d="M3 11 12 4l9 7M5 10v10h14V10M9 20v-6h6v6"/>', sup: '<path d="M4 8 12 4l8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9"/>',
    chat: '<path d="M4 5h16v11h-9l-4 4v-4H4z"/>', places: '<path d="M12 21c4-4.500 6.500-7.700 6.500-11a6.500 6.500 0 0 0-13 0c0 3.300 2.500 6.500 6.500 11z"/><circle cx="12" cy="10" r="2.300"/>',
    emps: '<circle cx="9" cy="8.500" r="3.500"/><path d="M3 20c0-3.500 2.700-6 6-6s6 2.500 6 6M16 5.500a3.300 3.300 0 0 1 0 6.200M18 14.500c2 .9 3 2.900 3 5.500"/>',
    sett: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.200"/><circle cx="9" cy="17" r="2.200"/>', more: '<circle cx="5" cy="12" r="1.400"/><circle cx="12" cy="12" r="1.400"/><circle cx="19" cy="12" r="1.400"/>' }).map(([k, v]) => [k, `<svg viewBox="0 0 24 24" aria-hidden="true">${v}</svg>`]));
  IC.hours = IC.report = IC.clock;
  function mlogV() { return `<main class="nar"><div style="height:3vh"></div><img class="hero" src="logo-full.png" alt="אביחי פילו" style="width:150px"><h1 style="font-size:28px;text-align:center">כניסת מנהל</h1>${pairF()}<h2>או עם אימייל וסיסמה</h2><p class="mut">${C.mode === 'mgr' ? 'אותו אימייל ואותה סיסמה כמו בטאבלט.' : 'במכשיר נוסף כותבים את אותו אימייל ואותה סיסמה ולוחצים ״כניסה״. רק בפעם הראשונה בוחרים אימייל וסיסמה ולוחצים ״הגדרת מנהל חדש״.'}</p>
      <form class="card" data-f="mlog"><label>אימייל<input name="email" type="email" dir="ltr" required></label><label>סיסמה (6 תווים לפחות)<input name="pw" type="password" dir="ltr" minlength="6" required></label>
      <div class="err" role="alert">${esc(S.err)}</div><button class="btn full" value="in"${S.busy ? ' disabled' : ''}>כניסה</button>${C.mode === 'mgr' ? '' : `<div style="height:8px"></div><button class="sec full" value="new"${S.busy ? ' disabled' : ''}>הגדרת מנהל חדש</button>`}</form>
      <p style="text-align:center;margin-top:12px">${btn('forgot', 'שכחתי סיסמה', 'link')}${C.mode === 'mgr' ? '' : ' ' + btn('go', 'חזרה', 'link', 'who')}</p></main>`; }
  // לכל סוג התראה צבע אחד בכל האפליקציה: משימות ירוק, צ׳אט כחול, ציוד כתום, נוכחות אדום
  const NK = { t: ['tasks', 'משימות'], g: ['chat', 'צ׳אט כללי'], d: ['chat', 'הודעה פרטית'], s: ['sup', 'ציוד'], r: ['tasks', 'פנייה חדשה'], n: ['today', 'נוכחות'] };
  const kh = (k, t, x) => `<h2 class="kh k-${k}">${IC[k]}<span>${t}</span>${x || ''}</h2>`;
  function alerts() {
    const L = S.noCh ? [] : box(x => NK[x.k]).sort((a, b) => b[1].at - a[1].at); if (!L.length) return '<div data-live="alerts"></div>';
    return `<div data-live="alerts"><section class="pan al"><div class="ph"><h2>${L.length === 1 ? 'התראה חדשה' : L.length + ' התראות חדשות'}</h2>${btn('readall', 'קראתי הכול', 'link')}</div><div class="rows">${L.slice(0, 8).map(([id, x]) => { const [k, n] = NK[x.k]; return `<button type="button" class="row k-${k}" data-a="goal" data-v="${id}"><span class="ki">${IC[k]}</span><span class="g"><small class="kn">${n}</small><b>${esc(x.title)}</b>${x.text ? `<br><span class="mut">${esc(x.text)}</span>` : ''}</span><small class="mut num">${tm(x.at)}</small></button>`; }).join('')}</div>${L.length > 8 ? `<p class="mut" style="margin:12px 0 0">ועוד ${L.length - 8} התראות ישנות יותר</p>` : ''}</section></div>`;
  }
  // פותח את המקום שאליו ההתראה שייכת
  function goTo(k, by) { if (!ses || !ses.role || ses.role === 'proj') return; S.dlg = null;
    if (k === 's') A.tab('sup'); else if (k === 'g') { A.tab('chat'); A.room('g'); } else if (k === 'd' && by) { A.tab('chat'); A.room(by); } else if (k === 'r') A.tab('tasks');
    else { A.tab(ses.role === 'mgr' && k === 't' ? 'tasks' : 'today'); const e = k === 't' && root.querySelector('.c2'); if (e) e.scrollIntoView({ block: 'start' }); } }
  function arrive() { const p = N.pending ? N.pending() : ''; if (p) { const [k, by] = p.split('|'); goTo(k, by); } }
  const clearBox = L => { if (!L.length) return; L.forEach(k => delete D.inbox[k]); save(); db('PATCH', '', Object.fromEntries(L.map(k => [`inbox/${ses.uid}/${k}`, null]))).catch(() => { }); };
  const EMPNAV = () => `<nav>${[['today', 'ראשי'], ...(seeHrs() ? [['hours', 'השעות שלי']] : []), ['sup', 'ציוד', unS()], ['chat', 'צ׳אט', unC()], ['places', 'מיקומים']].map(([k, t, n]) => `<button type="button" class="${S.tab === k ? 'on' : ''}" data-a="tab" data-v="${k}">${k === 'today' ? IC.clock : k === 'hours' ? IC.tasks.replace('m8 12.500 3 3 5.500-6', 'M4 10h16M9 3v4M15 3v4') : IC[k]}<span>${t}</span>${n ? ` <span class="dot k-${k}">${n}</span>` : ''}</button>`).join('')}</nav>`;
  const placeBar = x => `<div class="bar" style="margin:8px 0">${go(x, oldApk ? 'ניווט' : 'ניווט בוויז', 'btn')}${sendBtns(x)}</div>`;
  function mPlaces() {
    const L = places();
    if (S.noPl) return `<div class="note">${ses.role === 'mgr' ? 'כדי לפתוח את המיקומים, את רשימות המטלות ואת ההכנסות וההוצאות צריך לעדכן פעם אחת את הכללים במאגר הנתונים. שאר האפליקציה עובדת כרגיל.' : 'מאגר המיקומים עוד לא נפתח. המנהל צריך להפעיל אותו.'}</div>`;
    const card = x => { const P = Object.keys(x.projs || {}).filter(p => D.projs[p]).map(pName);
      return `<div class="card tk pl" data-find="${esc([x.name, x.note, x.addr, ...P].join(' ').toLowerCase())}"><h3>${esc(x.name)}</h3>${x.note ? `<p style="margin:2px 0">${esc(x.note)}</p>` : ''}${x.addr && x.addr !== x.note ? `<p class="mut" style="margin:2px 0">${esc(x.addr)}</p>` : ''}${P.length ? `<p style="margin:4px 0">${P.map(n => tag('brk', esc(n))).join(' ')}</p>` : ''}
        <div class="bar" style="margin:12px 0 0">${go(x, oldApk ? 'ניווט' : 'ניווט בוויז', 'btn')}${sendBtns(x)}${mayEdit(x) ? btn('pledit', 'עריכה', 'sec', x.id) + btn('pldel', 'מחיקה', 'sec dan', x.id) : ''}</div>${x.byName ? `<p class="mut" style="margin:8px 0 0">הוסיף: ${esc(x.byName)}</p>` : ''}</div>`; };
    return `<div class="bar">${btn('addpl', 'הוספת מיקום')}${L.length > 1 ? btn('sendmany', 'שליחת כמה מיקומים', 'sec') : ''}</div>${oldApk ? '<div class="note">כדי שהניווט ייפתח ישר בוויז, מתקינים פעם אחת את הגרסה החדשה מהקישור של האפליקציה. עד אז הוא נפתח במפות גוגל.</div>' : ''}${L.length > 4 ? `<label>חיפוש<input name="q" type="search" value="${esc(S.q || '')}" autocomplete="off" placeholder="שם, כתובת או פרויקט"></label>` : ''}
      <div class="pls">${L.map(card).join('') || '<div class="card mut">עוד אין מיקומים. מוסיפים מקום פעם אחת, ומאז כולם יכולים לנווט אליו ולשלוח אותו, למשל לנהג משאית.</div>'}</div><p class="mut" id="nopl" hidden>לא נמצא מיקום כזה.</p>`;
  }
  function filterPl() { const i = root.querySelector('[name=q]'); if (!i) return; S.q = i.value; const w = S.q.trim().toLowerCase().split(/\s+/); let n = 0; root.querySelectorAll('.pl').forEach(e => { const y = w.every(k => e.dataset.find.includes(k)); e.hidden = !y; if (y) n++; }); root.querySelector('#nopl').hidden = n > 0; }
  // ---------- מסכי ציוד וצ׳אט ----------
  const NOCH = () => `<div class="note">${ses.role === 'mgr' ? 'כדי לפתוח את הציוד ואת הצ׳אט צריך לעדכן פעם אחת את הכללים במאגר הנתונים. שאר האפליקציה עובדת כרגיל.' : 'הציוד והצ׳אט עוד לא נפתחו. המנהל צריך להפעיל אותם.'}</div>`;
  const draft = {}, tm = t => (ymd(t) === ymd(now()) ? '' : dm(ymd(t)) + ' ') + hm(t);
  function supRow(x, f) { const b = (v, g, l) => `<button type="button" class="sq ${x.s === v ? v : ''}" aria-pressed="${x.s === v}" aria-label="${l}: ${esc(x.t)}" data-a="supchk" data-v="${x.id}|${v}">${g}</button>`;
    const I = [x.by === ses.uid ? 'כתבתי' : 'כתב: ' + esc(x.n || ''), !f.to && x.to ? 'ל' + esc(x.to === ses.uid ? 'י' : rname(x.to)) : '', x.cn && !f.ctx ? esc(x.cn) : '', x.s === 'v' ? 'בוצע' + (x.sn ? ', ' + esc(x.sn) : '') : x.s === 'x' ? 'אין' + (x.sn ? ', ' + esc(x.sn) : '') : ''].filter(Boolean).join(' · ');
    return `<div class="it ${x.s || ''}">${b('v', '✓', 'בוצע')}${b('x', '✗', 'אין')}<span class="g">${esc(x.t)}<small>${I}</small></span>${ses.role === 'mgr' || x.by === ses.uid ? `<button type="button" class="link del" data-a="supdel" data-v="${x.id}" aria-label="מחיקת ${esc(x.t)}">✕</button>` : ''}</div>`; }
  function supV(f) {
    if (S.noCh) return NOCH(); S.cur = f; const L = supList().filter(x => supFit(x, f)), K = f.to ? ['buy', 'store', 'todo'] : f.ctx && f.ctx !== 'g' ? ['buy', 'store'] : ['buy', 'store', 'low'], pend = L.filter(x => x.s !== 'v').length;
    return `<div class="sups">${K.map(k => { const R = L.filter(x => x.k === k); return `<section class="card tk"><h3>${KN[k]}</h3>${k === 'low' ? '<p class="mut" style="margin:0 0 8px">מה נגמר או חסר. ✓ הושלם, ✗ לא הושג.</p>' : ''}<div data-live="${k}">${R.length ? `<div class="cl">${R.map(x => supRow(x, f)).join('')}</div>` : '<p class="mut" style="margin:6px 0 10px">הרשימה ריקה.</p>'}</div>
      <form data-f="sup" data-v="${k}" class="say new"><span class="sq" aria-hidden="true"></span><input name="t" maxlength="120" enterkeyhint="next" autocomplete="off" data-draft="sup-${k}" value="${esc(draft['sup-' + k] || '')}" placeholder="${k === 'todo' ? 'מה לעשות?' : k === 'low' ? 'למשל: ברגים' : 'מה צריך?'}" aria-label="הוספה: ${KN[k]}"><button class="btn" aria-label="הוספת שורה">+ עוד</button></form></section>`; }).join('')}</div>${pend ? `<p>${btn('supwa', 'שליחת הרשימה בוואטסאפ', 'link')}</p>` : ''}`;
  }
  // בתוך העמוד של ציוד אפשר לבחור למי ולמה הרשימה שייכת
  function tripBar() { const my = trips().find(t => t.u === ses.uid), O = trips().filter(t => t.u !== ses.uid);
    return `<div data-live="trip">${O.map(t => `<div class="note"><b>${esc(rname(t.u))}</b> ${t.k === 'store' ? 'במחסן' : 'בקניות'} מ־${hm(t.at)}. מה שתוסיפו עכשיו יצפצף אצלו.</div>`).join('')}</div>
      <div class="bar">${my ? btn('tripend', my.k === 'store' ? 'חזרתי מהמחסן' : 'חזרתי מהקניות') : btn('trip', 'אני הולך למחסן', 'sec', 'store') + btn('trip', 'אני הולך לקניות', 'sec', 'buy')}</div>`; }
  const bub = (u, m) => `<div class="msg ${m.by === ses.uid ? 'me' : ''}">${u === 'g' && m.by !== ses.uid ? `<b>${esc(m.n || '')}</b>` : ''}<span>${esc(m.t)}</span><small>${tm(m.at)}</small></div>`;
  // הצ׳אט הכללי פתוח בדף הראשי של העובד, ומעליו מי שכתב לו בפרטי
  function homeChat() { const M = msgs.g ? Object.entries(msgs.g).sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-30) : null, P = mates().filter(m => unC(m.u));
    return `${kh('chat', 'צ׳אט')}<div data-live="priv">${P.map(m => `<button type="button" class="row card pv" data-a="toroom" data-v="${m.u}"><span class="g"><b>${esc(m.n)}</b> כתב לך בפרטי</span><span class="dot k-chat">${unC(m.u)}</span></button>`).join('')}</div>
      <div class="card hc"><div class="msgs mini" data-live="msgs">${M ? M.map(([, m]) => bub('g', m)).join('') || '<p class="mut">עוד אין הודעות. כתבו משהו לכולם.</p>' : '<p class="mut">טוען…</p>'}</div>
      <form data-f="msg" data-r="g" class="say"><input name="t" maxlength="1000" autocomplete="off" enterkeyhint="send" data-draft="msg-g" value="${esc(draft['msg-g'] || '')}" placeholder="הודעה לכולם" aria-label="הודעה לכולם"><button class="btn">שליחה</button></form>${btn('tab', 'לכתוב למישהו בפרטי', 'link', 'chat')}</div>`; }
  function mSup() {
    if (S.noCh) return NOCH(); const T = ses.role === 'mgr' ? taskList().filter(t => !tDone(t) && !t.off) : myTasks().filter(t => itemsOf(t).length ? !allV(t) : !tst(ses.uid, t.id).done), P = ses.role === 'mgr' ? projs().map(p => [p.id, p.name]) : myProj() ? [[myProj().id, myProj().name]] : [], c = S.sctx || '';
    if (c[0] === 't' && !T.some(t => t.id === c.slice(2)) && D.tasks[c.slice(2)]) T.push({ id: c.slice(2), ...D.tasks[c.slice(2)] });
    const op = (v, t) => `<option value="${esc(v)}"${v === c ? ' selected' : ''}>${esc(t)}</option>`;
    return `${tripBar()}
      <div class="two"><label>שייך ל<select data-c="sctx">${op('', 'הכול')}${op('g', 'כללי')}${P.map(([i, n]) => op('p|' + i, n)).join('')}${T.map(t => op('t|' + t.id, 'משימה: ' + t.title)).join('')}</select></label><label>למי<select data-c="sto"><option value="">כולם</option>${[{ u: ses.uid, n: 'אני' }, ...mates()].map(m => `<option value="${m.u}"${S.sto === m.u ? ' selected' : ''}>${esc(m.n)}</option>`).join('')}</select></label></div>
      ${supV({ to: S.sto || '', ctx: c })}`;
  }
  function mChat() {
    if (S.noCh) return NOCH(); const u = S.room;
    if (!u) return `<div class="rows">${[{ u: 'g', n: 'צ׳אט כללי' }, ...mates()].map(m => { const n = unC(m.u), t = trips().find(x => x.u === m.u); return `<button type="button" class="row" data-a="room" data-v="${m.u}"><span class="g"><b>${esc(m.n)}</b><br><span class="mut">${m.u === 'g' ? 'כל העובדים והמנהל' : t ? (t.k === 'store' ? 'במחסן עכשיו' : 'בקניות עכשיו') : m.m ? 'המנהל' : 'הודעה פרטית ורשימה'}</span></span>${n ? `<span class="dot k-chat">${n}</span>` : ''}</button>`; }).join('')}</div>`;
    const tabs = u === 'g' ? '' : `<div class="chips">${[['', 'צ׳אט פרטי'], ['1', 'רשימה ל' + rname(u)]].map(([v, t]) => `<button type="button" class="${(S.rl || '') === v ? 'on' : ''}" aria-pressed="${(S.rl || '') === v}" data-a="rl" data-v="${v}">${esc(t)}</button>`).join('')}</div>`;
    if (S.rl && u !== 'g') return btn('rooms', 'חזרה לכל הצ׳אטים', 'link') + tabs + supV({ to: u, ctx: '' });
    const M = msgs[u] ? Object.entries(msgs[u]).sort((a, b) => a[0] < b[0] ? -1 : 1) : null;
    return `${btn('rooms', 'חזרה לכל הצ׳אטים', 'link')}${tabs}<div class="msgs" data-live="msgs" aria-live="polite">${M ? M.map(([, m]) => bub(u, m)).join('') || `<p class="mut">עוד אין הודעות.${u === 'g' ? '' : ' רק שניכם רואים את הצ׳אט הזה.'}</p>` : '<p class="mut">טוען…</p>'}</div>
      <form data-f="msg" class="say bot"><input name="t" maxlength="1000" autocomplete="off" enterkeyhint="send" data-draft="msg-${u}" value="${esc(draft['msg-' + u] || '')}" placeholder="הודעה" aria-label="הודעה"><button class="btn">שליחה</button></form>`;
  }
  const chatT = () => S.room ? (S.room === 'g' ? 'צ׳אט כללי' : esc(rname(S.room))) : 'צ׳אט';
  const supBtn = t => { if (S.noCh) return ''; const n = supList().filter(x => x.task === t.id && x.s !== 'v').length; return btn('supt', 'ציוד' + (n ? ' (' + n + ')' : ''), 'sec', 't|' + t.id); };
  // ימי העבודה בחודש, וכל המשמרות של אותו יום יחד
  function daysOf(u, m) { const R = {}; for (const s of shiftsOf(u, m)) { const d = ymd(s.in); (R[d] = R[d] || { d, ms: 0, L: [] }).L.push(s); R[d].ms += net(s); } return Object.values(R).sort((a, b) => a.d < b.d ? 1 : -1); }
  // שכר לשעה שהעובד רושם לעצמו. נשמר רק בטלפון שלו ולא נשלח לשום מקום
  const wage = () => +store.get('wage', 0) || 0, pay = ms => nis2(ms / HR * wage()); // עם אגורות, כדי שסכום הימים ייצא בדיוק הסה״כ
  function mHours() {
    const u = ses.uid, H = daysOf(u, S.month), A = absOf(u, S.month), ed = canEdit(), t = ymd(now()), tot = H.reduce((n, d) => n + d.ms, 0);
    const n = new Date(+S.month.slice(0, 4), +S.month.slice(5), 0).getDate(), w = new Set(H.map(d => d.d)), v = new Set(A.map(a => a.d));
    let slots = ''; for (let i = 1; i <= n; i++) { const d = S.month + '-' + p2(i); slots += `<div class="slot ${w.has(d) ? 'w' : v.has(d) ? 'v' : ''} ${d === t ? 't' : ''}">${i}</div>`; }
    const line = s => { const x = `${range(s)}${s.out ? '' : isOpen(s) ? ' עד עכשיו' : ''}${brk(s) ? ` <span class="mut">הפסקה ${dur(brk(s))}</span>` : ''} ${flags(s)}`; return ed ? `<button type="button" class="hl" data-a="edit" data-v="${s.id}">${x} <span class="mut">תיקון</span></button>` : `<div class="hl">${x}</div>`; };
    return `<div data-live="hours">${ed ? `<div class="note">המנהל פתח לך הרשאה לעדכן שעות. לוחצים על ״תיקון״.</div>` : ''}${monthBar(ed ? btn('add', 'הוספת משמרת', 'sec') : '')}
      <section class="card tots"><div><b class="num">${dur(tot)}</b><span>סה״כ שעות</span></div><div><b class="num">${H.length}</b><span>ימי עבודה</span></div><div><b class="num">${dur(H.length ? tot / H.length : 0)}</b><span>ממוצע ליום</span></div></section>
      <section class="card" style="margin-top:12px">${wage() ? `<div class="row" style="padding:0;border:0"><span class="g"><b>יצא לך החודש</b><br><span class="mut">לפי ${nis2(wage())} לשעה, לפני ניכויים</span></span><b style="font-size:26px">${pay(tot)}</b></div>` : '<p style="margin:0"><b>כמה יצא לי?</b><br><span class="mut">רושמים כמה מקבלים לשעה, והחישוב נעשה לבד.</span></p>'}<div style="height:10px"></div>${btn('wage', wage() ? 'שינוי הסכום לשעה' : 'הזנת סכום לשעה', 'sec full')}<p class="mut" style="margin:8px 0 0">הסכום נשמר רק בטלפון שלך. המנהל לא רואה אותו.</p></section>
      <h2>לפי ימים</h2><div class="rows">${H.map(d => `<div class="row day"><span class="g"><b>יום ${dayName(d.d)}, <span class="num">${dm(d.d)}</span></b>${d.L.map(line).join('')}</span><span class="dt"><b class="num">${dur(d.ms)}</b><small>שעות</small>${wage() ? `<small class="pay">${pay(d.ms)}</small>` : ''}</span></div>`).join('') || '<div class="row mut">אין ימי עבודה בחודש הזה.</div>'}${H.length ? `<div class="row day sum"><b class="g">סה״כ ${mName(S.month)}</b><span class="dt"><b class="num">${dur(tot)}</b><small>שעות</small>${wage() ? `<small class="pay">${pay(tot)}</small>` : ''}</span></div>` : ''}</div>
      ${A.length ? `<h2>חופש ומחלה</h2><div class="rows">${list([], A, ed ? 'e' : false)}</div>` : ''}
      <h2>החודש במבט אחד</h2><section class="card"><div class="slots" style="margin:0">${slots}</div></section></div>`;
  }
  function emp() {
    if (S.tab === 'hours' && seeHrs()) return `<header><div>${BR}<h1 style="margin-top:6px">השעות שלי</h1></div></header><main class="nar">${S.online ? '' : '<div class="note">אין חיבור כרגע. מוצגות השעות האחרונות שנשמרו.</div>'}${mHours()}</main>${EMPNAV()}`;
    if (S.tab === 'sup' || S.tab === 'chat') return `<header><div>${BR}<h1 style="margin-top:6px">${S.tab === 'sup' ? 'חומר וציוד' : chatT()}</h1></div></header><main>${S.online ? '' : '<div class="note">אין חיבור כרגע.</div>'}${S.tab === 'sup' ? mSup() : mChat()}</main>${EMPNAV()}`;
    if (S.tab === 'places') return `<header><div>${BR}<h1 style="margin-top:6px">מיקומים</h1></div></header><main>${S.online ? '' : '<div class="note">אין חיבור כרגע. מוצגים המיקומים האחרונים שנשמרו.</div>'}${mPlaces()}</main>${EMPNAV()}`;
    const u = ses.uid, o = openOf(u), c = ym(now()), t = ymd(now());
    const miss = recent(u).filter(s => !s.out && !isOpen(s)).pop(), H = daysOf(u, ym(now()));
    return `<header><div>${BR}<h1 style="margin-top:6px">שלום ${esc((D.me || {}).name)}</h1></div><span class="mut">יום ${dayName(t)}, ${dm(t)}</span></header><main class="home"><div class="c0">${alerts()}</div><div class="c1">
      ${S.fail ? `<div class="note" role="alert">${esc(S.fail)} ${btn('okfail', 'הבנתי', 'link')}</div>` : ''}
      ${out.length && !S.online ? `<div class="note">אין אינטרנט. השעה נשמרה בטלפון ותישלח כשהאפליקציה פתוחה ויש חיבור.</div>` : ''}
      ${miss ? `<div class="note">ב־${dm(ymd(miss.in))} לא נרשמה יציאה. בקשו מהמנהל לתקן.</div>` : ''}
      ${canEdit() ? `<div class="note">המנהל פתח לך הרשאה לעדכן שעות ${D.me.editUntil >= FAR ? 'עד שיסגור אותה' : 'עד ' + hm(D.me.editUntil) + ' ב־' + dm(ymd(D.me.editUntil))}. התיקון בלשונית ״השעות שלי״.</div>` : ''}
      <section class="card punch"><div class="clock" data-clock>${hms(now())}</div>
        <button type="button" class="big ${o ? 'o' : ''}" data-a="${o ? 'askout' : 'in'}"><img src="roof-white.png" alt="">${o ? 'יציאה' : 'כניסה'}</button>
        <div>${o ? (o.brkStart ? tag('brk', 'בהפסקה מ־' + hm(o.brkStart)) : tag('in', 'בעבודה מ־' + hm(o.in))) : tag('', 'לא במשמרת')}</div>
        ${myProj() ? `<p style="margin:12px 0 0">הפרויקט שלך היום: <b>${esc(myProj().name)}</b></p>${placeOf(myProj().id) ? `<p style="margin:8px 0 0">${go(placeOf(myProj().id), 'ניווט לפרויקט', 'sec')}</p>` : ''}` : ''}
        <p style="margin:10px 0 0">היום: <b class="num" data-tot>${durS(todayMs(u))}</b> שעות</p>
        ${o ? `<div style="margin-top:12px">${o.brkStart ? btn('brkend', 'סיום הפסקה', 'sec full') : btn('brk', 'יציאה להפסקה', 'sec full')}</div>` : ''}</section>
      ${seeHrs() ? `<button type="button" class="row card" style="width:100%;margin-top:12px" data-a="tab" data-v="hours"><span class="g"><b>השעות שלי ב${mName(ym(now()))}</b></span><b class="num" style="font-size:22px">${dur(H.reduce((n, d) => n + d.ms, 0))}</b></button>` : ''}
      <div style="margin-top:12px">${btn('abs', 'דיווח על חופש או מחלה', 'sec full')}</div></div>
      <div class="c2" data-live="tasks">${taskView() || kh('tasks', 'משימות') + '<div class="card mut">אין לך משימות כרגע. משימה חדשה תופיע כאן ותצפצף.</div>'}</div>
      ${S.noCh ? '' : `<div class="c3">${homeChat()}</div><div class="c4 hs">${kh('sup', 'חומר וציוד')}${tripBar()}${supV({ to: '', ctx: '' })}</div>`}
      <div class="c5"><p class="mut"${N.web ? ' hidden' : ''}>תזכורת כניסה ב־${cfg().morning} ותזכורת יציאה ב־${cfg().evening}, בימים ${cfg().days.map(d => DAYS[d]).join(', ')}.</p>
      ${N.web ? `<a class="lnk" href="reminders.ics">הוספת התזכורות ליומן</a>` : btn('testn', 'בדיקת תזכורת', 'link')}${pin()}</div></main>${EMPNAV()}`;
  }
  function list(L, A, ed) {
    const R = [...L.map(s => ({ d: ymd(s.in), k: s.in, h: `<span class="g"><b class="num">${dm(ymd(s.in))}</b> יום ${dayName(ymd(s.in))} ${flags(s)}<br>${range(s)}${s.brkMs ? ` <span class="mut">הפסקה ${dur(s.brkMs)}</span>` : ''}</span><b class="num">${s.out ? dur(net(s)) : ''}</b>`, a: 'edit', v: s.id })),
    ...A.map(a => ({ d: a.d, k: at(a.d, '00:00'), h: `<span class="g"><b class="num">${dm(a.d)}</b> יום ${dayName(a.d)}<br>${ABS[a.type]}</span>${a.status === 'pending' ? tag('brk', 'ממתין לאישור') : tag('in', 'אושר')}`, a: ed === true ? 'absedit' : a.status === 'pending' ? 'absdel' : '', v: a.d }))].sort((a, b) => b.k - a.k);
    if (!R.length) return `<div class="row mut">אין רישומים בחודש הזה.</div>`;
    return R.map(r => (r.a && (ed || r.a === 'absdel')) ? `<button type="button" class="row" data-a="${r.a}" data-v="${esc(r.v)}">${r.h}</button>` : `<div class="row">${r.h}</div>`).join('');
  }
  function taskView() {
    const L = myTasks(), u = ses.uid, dn = t => itemsOf(t).length ? allV(t) : !!tst(u, t.id).done, o = L.filter(t => !dn(t)), d = L.filter(dn).slice(0, 5);
    const row = t => { const st = tst(u, t.id), nw = !st.seen, W = Object.entries(t.names || {}).filter(([k]) => k !== u).map(([, n]) => n);
      return `<div class="card tk"><h3>${esc(t.title)} ${nw ? tag('bad', 'חדש') : ''} ${t.scope === 'all' ? tag('', 'לכולם') : solo(t) ? tag('brk', 'אישית') : tag('', 'משותפת')}</h3>${solo(t) ? '<p class="mut" style="margin:4px 0">רק לך. שאר העובדים לא רואים אותה.</p>' : W.length ? `<p class="with"><b>איתך במשימה:</b> ${W.map(n => tag('', esc(n))).join(' ')}</p>` : ''}${t.projName ? `<p style="margin:4px 0"><b>${esc(t.projName)}</b>${t.place ? ', ' + esc(t.place) : ''}</p>` : t.place ? `<p style="margin:4px 0"><b>איפה:</b> ${esc(t.place)}</p>` : ''}${t.srcName ? `<p class="mut" style="margin:4px 0">דווח מ${esc(t.srcName)}</p>` : ''}${t.note ? `<p style="margin:4px 0">${esc(t.note)}</p>` : ''}${taskPlace(t) ? `<p style="margin:6px 0 0"><b>מיקום:</b> ${esc(taskPlace(t).name)}${taskPlace(t).note ? ', ' + esc(taskPlace(t).note) : ''}</p>${placeBar(taskPlace(t))}` : ''}${t.due ? `<p class="mut" style="margin:4px 0">להשלים עד ${dm(ymd(t.due))}</p>` : ''}${checklist(t)}${supBtn(t) ? `<p style="margin:8px 0">${supBtn(t)}</p>` : ''}${itemsOf(t).length ? (allV(t) ? tag('ok', 'הכול נעשה') : prog(t)) : st.done ? `<p class="mut" style="margin:4px 0">בוצע ב־${dm(ymd(st.done))} ${hm(st.done)}</p>${btn('taskundo', 'ביטול סימון', 'link', t.id)}` : btn('taskdone', 'סימון כבוצע', 'btn full', t.id)}</div>`; };
    return `${kh('tasks', 'משימות', o.length ? tag('in', o.length + ' פתוחות') : '')}${L.length ? o.map(row).join('') + (d.length ? `<p class="mut">בוצעו לאחרונה</p>` + d.map(row).join('') : '') : '<div class="card mut">אין משימות כרגע.</div>'}`;
  }
  const actives = () => Object.entries(D.emps).filter(([, e]) => e.active).map(([u, e]) => ({ u, ...e })).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  // בפלאפון מוצגות הלשוניות העיקריות, והשאר (lo) תחת ״עוד״
  const MNAV = [['today', 'ראשי'], ['tasks', 'משימות'], ['projs', 'פרויקטים'], ['sup', 'ציוד'], ['chat', 'צ׳אט'], ['report', 'שעות', 1], ['places', 'מיקומים', 1], ['emps', 'עובדים', 1], ['sett', 'הגדרות', 1]];
  const mMore = () => `<div class="rows">${MNAV.filter(x => x[2]).map(([k, t]) => `<button type="button" class="row" data-a="tab" data-v="${k}">${IC[k]}<b class="g">${t === 'שעות' ? 'שעות וכסף' : t}</b></button>`).join('')}</div>`;
  function mgr() {
    const T = { today: mToday, report: mReport, emps: mEmps, tasks: mTasks, projs: mProjs, places: mPlaces, sett: mSet, sup: mSup, chat: mChat, more: mMore }, nw = inbox().length;
    return `<header><div>${BR}<h1 style="margin-top:6px">${{ today: 'יום ' + dayName(ymd(now())) + ', ' + dm(ymd(now())), report: S.emp ? esc((D.emps[S.emp] || {}).name) : S.pj != null ? esc(pName(S.pj)) : 'שעות החודש', emps: 'עובדים', tasks: S.tp != null ? esc(S.tp ? pName(S.tp) : 'משימות כלליות') : 'משימות', projs: 'פרויקטים', places: 'מיקומים', sett: 'הגדרות', sup: 'חומר וציוד', chat: chatT(), more: 'עוד' }[S.tab]}</h1></div><span class="num" style="font-weight:700;font-size:20px" data-clock>${hms(now())}</span></header>
      <main>${S.online ? '' : `<div class="note">אין חיבור כרגע. מוצגים הנתונים האחרונים שנשמרו.</div>`}${S.rules ? '<div class="note">כדי להשתמש בפרויקטים צריך לעדכן פעם אחת את הכללים במאגר הנתונים. שאר האפליקציה עובדת כרגיל.</div>' : ''}${T[S.tab]()}</main>
      <nav><div class="side">${BR}</div>${MNAV.map(([k, t, lo]) => { const n = k === 'tasks' ? nw : k === 'sup' ? unS() : k === 'chat' ? unC() : 0; return `<button type="button" class="${S.tab === k ? 'on' : ''}${lo ? ' lo' : ''}" data-a="tab" data-v="${k}">${IC[k]}<span>${t}</span>${n ? ` <span class="dot k-${k}">${n}</span>` : ''}</button>`; }).join('')}<button type="button" class="mo ${S.tab === 'more' || (MNAV.find(x => x[0] === S.tab) || [])[2] ? 'on' : ''}" data-a="tab" data-v="more">${IC.more}<span>עוד</span></button></nav>`;
  }
  const wk = (e, x) => `<span class="wk"><button type="button" data-a="place" data-v="${e.u}">${esc(e.name)}</button>${x ? `<button type="button" class="x" data-a="unasg" data-v="${e.u}" aria-label="הסרת ${esc(e.name)} מהפרויקט">×</button>` : ''}</span>`;
  function board() {
    const E = actives(), L = projs(), of = e => { const p = projAt(e.u, now()); return (D.projs[p] || {}).active ? p : ''; }, F = E.filter(e => !of(e)), y = F.length ? lastDay() : null; if (!L.length) return '';
    return `<section class="pan brd"><div class="ph"><h2>${cfg().asgDay ? 'מי עובד איפה היום' : 'מי עובד איפה'}</h2></div>
      <div class="desk"><b>שולחן העבודה</b><small>${F.length ? 'לוחצים על עובד ובוחרים לאן לשלוח אותו' : 'כל העובדים משובצים'}</small>${F.length ? `<div class="wks">${F.map(e => wk(e)).join('')}</div>` : ''}${y && y.M.length ? btn('again', `שיבוץ כמו ביום ${dayName(y.d)}, ${dm(y.d)}`, 'sec') : ''}</div>
      <div class="pjs">${L.map(p => { const W = E.filter(e => of(e) === p.id); return `<div class="pj${W.length ? '' : ' no'}"><b>${esc(p.name)}</b><div class="wks">${W.map(e => wk(e, 1)).join('')}${btn('asg', '+ עובד', 'add', p.id)}</div></div>`; }).join('')}</div></section>`;
  }
  function mToday() {
    const t = ymd(now()), E = actives();
    if (!E.length) return `<div class="card"><p>עוד אין עובדים. מוסיפים עובד, ושולחים לו קוד הצטרפות לטלפון.</p>${btn('addemp', 'הוספת עובד')}</div>`;
    const R = E.map(e => { const o = openOf(e.u), L = recent(e.u).filter(s => ymd(s.in) === t || (o && s.id === o.id)), l = L[L.length - 1], a = absOf(e.u, ym(now())).find(x => x.d === t);
      const [r] = o ? o.brkStart ? [1, 'brk', tag('brk', 'בהפסקה')] : [0, 'in', tag('in', 'בעבודה')] : l ? [3, '', tag('', l.out ? 'יצא' : 'חסרה יציאה')] : a ? [4, '', tag('', ABS[a.type])] : [2, '', tag('bad', 'לא נכנס')];
      return { r, u: e.u, n: e.name, p: projAt(e.u, now()) ? pName(projAt(e.u, now())) : '', w: l ? (o ? 'בעבודה' : l.out ? 'יצא' : 'חסרה יציאה') : a ? ABS[a.type] : 'לא נכנס', ms: L.reduce((n, s) => n + net(s), 0) }; }).sort((a, b) => a.r - b.r);
    const P = E.flatMap(e => Object.keys(D.abs).flatMap(m => absOf(e.u, m)).filter(a => a.status === 'pending').map(a => ({ ...a, name: e.name })));
    const I = inbox(), m = ym(now()), miss = E.flatMap(e => shiftsOf(e.u, m).filter(s => !s.out && !isOpen(s)).map(s => ({ e, s }))), TL = taskList().filter(x => !x.off), op = TL.filter(x => !tDone(x)), bad = op.filter(x => cntS(x, 'x')), sup = S.noCh ? [] : supList().filter(x => x.s !== 'v'), inN = R.filter(x => x.r < 2).length;
    const W = [ // מה שמחכה להחלטה של המנהל
      ...P.map(a => `<div class="row"><span class="g"><b>${esc(a.name)}</b> מבקש ${ABS[a.type]}<br><span class="mut num">${dm(a.d)}</span></span>${btn('absok', 'אישור', 'btn', a.u + '|' + a.d)}${btn('absno', 'דחייה', 'sec dan', a.u + '|' + a.d)}</div>`),
      I.length ? `<button type="button" class="row" data-a="tab" data-v="tasks"><span class="g"><b>${I.length === 1 ? 'פנייה חדשה אחת' : I.length + ' פניות חדשות'}</b><br><span class="mut">${esc(I.slice(0, 2).map(q => q.title).join(', '))}</span></span>${tag('bad', 'לחלוקה')}</button>` : '',
      ...miss.slice(0, 5).map(({ e, s }) => `<button type="button" class="row" data-a="openemp" data-v="${e.u}"><span class="g"><b>${esc(e.name)}</b> לא רשם יציאה<br><span class="mut num">${dm(ymd(s.in))}, כניסה ${hm(s.in)}</span></span>${tag('brk', 'לתיקון')}</button>`),
      ...bad.slice(0, 5).map(x => `<button type="button" class="row" data-a="opentp" data-v="${esc(tProj(x))}"><span class="g"><b>${esc(x.title)}</b><br><span class="mut">${cntS(x, 'x') === 1 ? 'מטלה אחת לא נעשתה' : cntS(x, 'x') + ' מטלות לא נעשו'}</span></span>${tag('bad', '✗')}</button>`)].filter(Boolean);
    // קורות היום: לכל עובד פס מהכניסה עד היציאה, על ציר שעות אחד
    const d0 = at(t, '00:00'), segs = E.map(e => ({ e, L: recent(e.u).filter(s => (ymd(s.in) === t || isOpen(s))).map(s => ({ a: Math.max(s.in, d0), b: s.out || (isOpen(s) ? now() : s.in), s })) })), hr = x => (x - d0) / HR, A = segs.flatMap(x => x.L);
    const h0 = Math.max(0, Math.floor(Math.min(7, ...A.map(x => hr(x.a))))), h1 = Math.min(24, Math.ceil(Math.max(18, hr(now()) + .5, ...A.map(x => hr(x.b))))), pc = h => ((h - h0) / (h1 - h0) * 100).toFixed(2) + '%', tk = []; for (let h = Math.ceil(h0 / 2) * 2; h <= h1; h += 2) tk.push(h);
    const beam = R.map(x => { const L = segs.find(y => y.e.u === x.u).L; return `<button type="button" class="bm" data-a="openemp" data-v="${x.u}"><span class="who"><b>${esc(x.n)}</b><small>${x.p ? esc(x.p) : x.w}</small></span><span class="trk">${tk.map(h => `<i style="inset-inline-start:${pc(h)}"></i>`).join('')}${L.map(({ a, b, s }) => `<u class="${s.out ? 'dn' : isOpen(s) ? 'on' : 'ms'}" style="inset-inline-start:${pc(hr(a))};width:max(6px,${((b - a) / HR / (h1 - h0) * 100).toFixed(2)}%)"></u>${s.brkStart ? `<u class="bk" style="inset-inline-start:${pc(hr(Math.max(s.brkStart, d0)))};width:max(4px,${((now() - Math.max(s.brkStart, d0)) / HR / (h1 - h0) * 100).toFixed(2)}%)"></u>` : ''}`).join('')}${L.length ? '' : `<em>${x.w}</em>`}${hr(now()) >= h0 ? `<s style="inset-inline-start:${pc(hr(now()))}"></s>` : ''}</span><span class="hrs num">${L.length ? dur(x.ms) : ''}</span></button>`; }).join('');
    // שעות בכל יום, שבועיים אחרונים
    const ds = []; for (let i = 13; i >= 0; i--) { const d = ymd(at(t, '12:00') - i * 24 * HR); ds.push({ d, h: Object.keys(D.emps).reduce((n, u) => n + shiftsOf(u, d.slice(0, 7)).filter(s => ymd(s.in) === d).reduce((k, s) => k + net(s), 0), 0) }); } const mx = Math.max(HR, ...ds.map(x => x.h)), tot14 = ds.reduce((n, x) => n + x.h, 0);
    const H = projHours(m), pr = projs().map(p => ({ p, h: add(H[p.id]) })).filter(x => x.h > 0).sort((a, b) => b.h - a.h), pm0 = Math.max(1, ...pr.map(x => x.h));
    const pan = (c, h, x, body) => `<section class="pan ${c}"><div class="ph"><h2>${h}</h2>${x || ''}</div>${body}</section>`;
    return `<div class="top"><p class="now"><b class="num">${inN}</b><span>${inN === 1 ? 'עובד אחד בעבודה עכשיו' : 'עובדים בעבודה עכשיו'}<small>מתוך ${E.length}</small></span></p><div class="bar">${btn('newtask', 'משימה חדשה')}${S.noCh ? '' : btn('tochat', 'הודעה לכולם', 'sec')}${btn('sendnow', 'שליחת סיכום שעות', 'sec')}</div></div>
      ${alerts()}<div class="dash" data-live="dash">${board()}${pan('day', 'היום בשטח', `<span class="lg"><i class="on"></i>בעבודה<i class="bk"></i>הפסקה<i class="dn"></i>סיים</span>`, `<div class="beams"><div class="ax"><span></span><span class="trk">${tk.map(h => `<i class="num" style="inset-inline-start:${pc(h)}">${p2(h)}:00</i>`).join('')}</span><span></span></div>${beam}</div>`)}
      ${pan('wait', 'מחכה לך', W.length ? tag('bad', P.length + I.length + miss.length + bad.length) : '', W.length ? `<div class="rows">${W.join('')}</div>` : '<p class="mut emp0">הכול טופל. אין בקשות, פניות או תיקונים.</p>')}
      ${pan('days', 'שעות עבודה בשבועיים האחרונים', `<b class="num">${dur(tot14)}</b>`, `<div class="cols">${ds.map(x => `<div class="${x.d === t ? 'td' : ''}" title="${dm(x.d)}: ${dur(x.h)}"><small class="num">${x.h ? Math.round(x.h / HR * 10) / 10 : ''}</small><u style="height:${Math.round(x.h / mx * 120)}px"></u><span>${dayName(x.d)}<br><span class="num">${+x.d.slice(8)}</span></span></div>`).join('')}</div>`)}
      ${pan('prj', 'שעות לפי פרויקט, ' + MON[+m.slice(5) - 1], btn('gorep', 'לכל הפרויקטים', 'link'), pr.length ? pr.slice(0, 6).map(({ p, h }) => { const f = S.noPl ? null : fin(p.id, m); return `<button type="button" class="pb" data-a="gomoney" data-v="${p.id}"><span><b>${esc(p.name)}</b><b class="num">${dur(h)}</b></span><span class="tr"><u style="width:${(h / pm0 * 100).toFixed(1)}%"></u></span>${f && (f.inc || f.out) ? `<small>נשאר החודש ${nis(f.net)}</small>` : ''}</button>`; }).join('') : '<p class="mut emp0">עוד לא נרשמו שעות לפרויקטים החודש. משבצים עובדים בלשונית ״פרויקטים״.</p>')}
      ${pan('tsk', 'משימות פתוחות', tag('', op.length), op.length ? `<div class="rows">${op.slice(0, 6).map(x => `<button type="button" class="row" data-a="opentp" data-v="${esc(tProj(x))}"><span class="g"><b>${esc(x.title)}</b><br><span class="mut">${esc(x.projName || 'בלי פרויקט')}</span></span>${itemsOf(x).length ? `<b class="num" dir="ltr">${cntS(x, 'v')}/${itemsOf(x).length}</b>` : ''}</button>`).join('')}</div>${op.length > 6 ? btn('tab', 'לכל המשימות', 'link', 'tasks') : ''}` : '<p class="mut emp0">אין משימות פתוחות.</p>')}
      ${S.noCh ? '' : pan('sp', 'ציוד חסר', tag('', sup.length), sup.length ? `<div class="rows">${sup.slice(0, 6).map(x => `<button type="button" class="row" data-a="tab" data-v="sup"><span class="g"><b>${esc(x.t)}</b><br><span class="mut">${x.k === 'low' ? 'חוסר במחסן' : KN[x.k]}${x.cn ? ', ' + esc(x.cn) : ''}</span></span>${x.s === 'x' ? tag('bad', 'אין') : ''}</button>`).join('')}</div>${sup.length > 6 ? btn('tab', 'לכל הרשימה', 'link', 'sup') : ''}` : '<p class="mut emp0">הרשימות ריקות.</p>')}</div>`;
  }
  const inMonth = () => Object.entries(D.emps).map(([u, e]) => ({ u, ...e })).filter(e => e.active || shiftsOf(e.u, S.month).length || absOf(e.u, S.month).length).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  function mReport() {
    if (S.emp) { const q = sum(S.emp, S.month);
      return `${btn('back', 'חזרה לכל העובדים', 'link')}${monthBar(btn('add', 'הוספת משמרת', 'sec') + btn('absadd', 'הוספת חופש או מחלה', 'sec') + btn('send', 'שליחת סיכום', 'btn', 'e|' + S.emp))}
        <div class="card" style="margin-bottom:12px"><b class="num" style="font-size:30px">${dur(q.ms)}</b> שעות, ${q.days} ימי עבודה<br><span class="mut">חופש ${q.vac}, מחלה ${q.sick}, הפסקות ${dur(q.brk)}</span></div>
        <p class="mut">לחיצה על שורה פותחת אותה לתיקון.</p><div class="rows">${list(shiftsOf(S.emp, S.month), absOf(S.emp, S.month), true)}</div>`; }
    const tg = `<div class="chips" style="max-width:420px"><button type="button" class="${S.by === 'proj' ? '' : 'on'}" aria-pressed="${S.by !== 'proj'}" data-a="by" data-v="emp">לפי עובד</button><button type="button" class="${S.by === 'proj' ? 'on' : ''}" aria-pressed="${S.by === 'proj'}" data-a="by" data-v="proj">לפי פרויקט</button></div>`;
    if (S.by === 'proj') return mByProj(tg);
    return `${tg}${monthBar(btn('send', 'שליחת סיכום', 'btn', 'a|') + btn('xls', 'אקסל', 'sec'))}<div class="rows">${inMonth().map(e => { const q = sum(e.u, S.month); return `<button type="button" class="row" data-a="openemp" data-v="${e.u}"><span class="g"><b>${esc(e.name)}</b> ${q.miss ? tag('bad', 'חסרה יציאה') : ''}<br><span class="mut">${q.days} ימי עבודה, חופש ${q.vac}, מחלה ${q.sick}</span></span><b class="num" style="font-size:20px">${dur(q.ms)}</b></button>`; }).join('') || '<div class="row mut">אין עובדים.</div>'}</div>`;
  }
  function mByProj(tg) {
    const H = projHours(S.month), tot = p => allMonths().reduce((n, m) => n + add((D.shifts[m] ? projHours(m) : {})[p]), 0), big = ms => `<b class="num" style="font-size:20px">${dur(ms)}</b>`;
    if (S.pj != null) { const W = Object.entries(H[S.pj] || {}).sort((a, b) => b[1] - a[1]);
      return `${btn('back', 'חזרה לכל הפרויקטים', 'link')}${ptabs(S.pj, 'gomoney')}${monthBar(btn('send', 'שליחת סיכום', 'sec', 'p|' + S.pj))}<div class="card" style="margin-bottom:12px"><b class="num" style="font-size:30px">${dur(add(H[S.pj]))}</b> שעות ב${mName(S.month)}<br><span class="mut">סה״כ מתחילת הרישום: <b class="num">${allLoaded() ? dur(tot(S.pj)) : 'טוען…'}</b></span></div>${mMoney(S.pj)}<h2>שעות לפי עובד</h2>
        <div class="rows">${W.map(([u, ms]) => `<div class="row"><b class="g">${esc((D.emps[u] || { name: 'עובד' }).name)}</b>${big(ms)}</div>`).join('') || '<div class="row mut">אין שעות בפרויקט הזה בחודש הזה.</div>'}</div>`; }
    const L = projs(true).filter(p => p.active || H[p.id]).map(p => ({ id: p.id, name: p.name })); if (H['']) L.push({ id: '', name: 'ללא פרויקט' });
    return `${tg}${monthBar(btn('xlsp', 'אקסל', 'sec'))}<div class="rows">${L.map(p => `<button type="button" class="row" data-a="openpj" data-v="${p.id}"><span class="g"><b>${esc(p.name)}</b><br><span class="mut">${(n => n === 1 ? 'עובד אחד' : n + ' עובדים')(Object.keys(H[p.id] || {}).length)} החודש${S.noPl || !p.id ? '' : (f => f.inc || f.out ? ` · נשאר ${nis(f.net)}` : '')(fin(p.id, S.month))}</span></span>${big(add(H[p.id]))}</button>`).join('') || '<div class="row mut">עוד אין פרויקטים. מוסיפים בלשונית ״פרויקטים״.</div>'}</div>
      <p class="mut" style="margin-top:12px">סה״כ בכל הפרויקטים: <b class="num">${dur(Object.values(H).reduce((n, x) => n + add(x), 0))}</b>. משמרת פתוחה נכנסת לסיכום אחרי יציאה.</p>`;
  }
  // לשוניות בתוך פרויקט או מוסד
  const ptabs = (p, on) => p ? `<div class="chips">${[['opentp', isInst(p) ? 'פניות' : 'משימות'], ['oploc', 'מיקום'], ...(isInst(p) ? [] : [['opsup', 'ציוד'], ['gomoney', 'שעות וכסף']])].map(([a, t]) => `<button type="button" class="${a === on ? 'on' : ''}" aria-pressed="${a === on}" data-a="${a}" data-v="${p}">${t}</button>`).join('')}</div>` : '';
  function mLoc(p) {
    if (S.noPl) return mPlaces();
    return [{ id: p, name: D.projs[p].name }, ...subs(p)].map(x => { const l = placeOf(x.id);
      return `<div class="card tk"><h3>${esc(x.name)}</h3>${l ? `<p style="margin:4px 0"><b>${esc(l.name)}</b>${l.note ? '<br>' + esc(l.note) : ''}${l.addr && l.addr !== l.note ? `<br><span class="mut">${esc(l.addr)}</span>` : ''}</p>${placeBar(l)}<div class="bar" style="margin:0">${btn('pledit', 'עריכת המיקום', 'sec', l.id)}${btn('link', 'בחירת מיקום אחר', 'sec', 'p|' + x.id)}</div>` : `<p class="mut" style="margin:4px 0 12px">עוד לא נשמר מיקום.</p><div class="bar" style="margin:0">${btn('placek', 'הוספת מיקום', 'btn', 'p|' + x.id)}${places().length ? btn('link', 'בחירה מהמאגר', 'sec', 'p|' + x.id) : ''}</div>`}</div>`; }).join('');
  }
  function mMoney(q) {
    if (S.noPl) return ''; const a = fin(q, S.month), b = allLoaded() ? fin(q) : null, c = (k, sg) => `<td>${nis((sg || 1) * a[k])}</td><td>${b ? nis((sg || 1) * b[k]) : '…'}</td>`, L = mItems(q).filter(i => i.d.slice(0, 7) === S.month), miss = (b || a).miss, bill = +pm(q).bill || 0;
    return `<div class="card" style="margin-bottom:12px"><table class="mny"><thead><tr><th></th><th>${MON[+S.month.slice(5) - 1]}</th><th>מתחילת הרישום</th></tr></thead><tbody>
      ${q ? `<tr class="b"><th>הכנסות</th>${c('inc')}</tr><tr><th>לפי שעות${bill ? ` (${nis(bill)} לשעה)` : ''}</th>${c('hin')}</tr><tr><th>שנרשמו</th>${c('xin')}</tr>` : ''}<tr class="b"><th>הוצאות</th>${c('out')}</tr><tr><th>שעות עובדים</th>${c('lab')}</tr>${q ? `<tr><th>שנרשמו</th>${c('xout')}</tr><tr class="b tot"><th>נשאר</th>${c('net')}</tr>` : ''}</tbody></table>
      ${miss.length ? `<div class="note" style="margin:12px 0 0">חסרה עלות לשעה: ${miss.map(u => esc((D.emps[u] || { name: 'עובד שהוסר' }).name)).join(', ')}. עד שתירשם, ההוצאה חלקית.</div>` : ''}
      <div class="bar" style="margin:12px 0 0">${q ? btn('addmny', 'הוספת הכנסה', 'btn', q + '|in') + btn('addmny', 'הוספת הוצאה', 'btn', q + '|out') + btn('bill', 'מחיר לשעה ללקוח', 'sec', q) : ''}${btn('rates', 'עלות לשעה לעובדים', 'sec')}</div></div>
      ${L.length ? `<h2>הכנסות והוצאות שנרשמו</h2><div class="rows">${L.map(i => `<button type="button" class="row" data-a="edmny" data-v="${q}|${i.id}"><span class="g"><b>${esc(i.note || (i.k === 'in' ? 'הכנסה' : 'הוצאה'))}</b><br><span class="mut num">${dm(i.d)}</span></span>${tag(i.k === 'in' ? 'ok' : 'bad', i.k === 'in' ? 'הכנסה' : 'הוצאה')}<b>${nis(i.sum)}</b></button>`).join('')}</div>` : ''}`;
  }
  function mProjs() {
    const I = S.pk === 'inst', tg = `<div class="chips" style="max-width:420px">${[['', 'פרויקטים'], ['inst', 'מוסדות']].map(([k, t]) => `<button type="button" class="${I === !!k ? 'on' : ''}" aria-pressed="${I === !!k}" data-a="pk" data-v="${k}">${t}</button>`).join('')}</div>`;
    if (I) return tg + mInsts();
    const L = projs(), off = projs(true).filter(p => !p.active), E = actives(), free = E.filter(e => !(D.projs[projAt(e.u, now())] || {}).active), H = projHours(ym(now()));
    return `${tg}<div class="bar">${btn('addproj', 'הוספת פרויקט')}</div>${L.map(p => { const W = E.filter(e => projAt(e.u, now()) === p.id), o = [p.id, ...subs(p.id).map(x => x.id)].flatMap(reqList).filter(q => !q.done && q.status !== 'no').length;
      return `<div class="card tk"><h3>${esc(p.name)}</h3><p class="mut" style="margin:4px 0">${p.contact ? 'מנהל עבודה: ' + esc(p.contact) + ' · ' : ''}${o === 1 ? 'משימה פתוחה אחת' : o ? o + ' משימות פתוחות' : 'אין משימות פתוחות'}</p>${H[p.id] ? `<p style="margin:4px 0"><b class="num">${dur(add(H[p.id]))}</b> שעות החודש</p>` : ''}<div class="ch">${W.length ? `<div class="wks">${W.map(e => wk(e, 1)).join('')}</div>` : `<span class="mut">אף עובד לא משובץ ${cfg().asgDay ? 'היום' : 'כרגע'}.</span>`}</div>
        <div class="bar" style="margin:12px 0 0">${btn('asg', 'שיבוץ עובדים', 'btn', p.id)}${btn('opentp', 'משימות' + (o ? ' (' + o + ')' : ''), 'sec', p.id)}${btn('oploc', 'מיקום' + (placeOf(p.id) ? ' ✓' : ''), 'sec', p.id)}${btn('gomoney', 'שעות וכסף', 'sec', p.id)}${btn('plink', 'שליחת האפליקציה', 'sec', p.id)}</div>
        <div class="bar" style="margin:8px 0 0">${btn('projedit', 'שינוי שם ופרטים', 'sec', p.id)}${btn('projoff', 'סגירה', 'sec', p.id)}${btn('projdel', 'מחיקה', 'sec dan', p.id)}</div>
        <p style="margin:16px 0 4px"><b>אחראים לפי מקום</b> ${btn('addsub', 'הוספת אחראי או אחראית', 'link', p.id)}</p>${subs(p.id, true).length ? `<div class="rows">${subs(p.id, true).map(x => `<div class="row"><span class="g"><b>${esc(x.name)}</b>${x.contact ? `<br><span class="mut">${esc(x.contact)}</span>` : ''}</span>${x.active ? locBtn('p|' + x.id, placeOf(x.id)) + btn('plink', 'שליחה', 'sec', x.id) + btn('projedit', 'עריכה', 'sec', x.id) : tag('', 'סגור') + btn('projback', 'פתיחה', 'sec', x.id)}${btn('projdel', 'מחיקה', 'sec dan', x.id)}</div>`).join('')}</div>` : '<p class="mut" style="margin:0">כשיש כמה מקומות בפרויקט, למשל כמה מקלטים, מוסיפים אחראי לכל מקום. כל אחד מקבל קישור משלו ורואה רק את מה ששלח.</p>'}</div>`; }).join('') || '<div class="card mut">מוסיפים כאן כל מקום שעובדים בו, למשל ״בית הכנסת״. לכל פרויקט יש קישור אישי ששולחים למנהל העבודה.</div>'}
      ${L.length && free.length ? `<h2>שולחן העבודה, עוד לא שובצו</h2><div class="card"><div class="wks">${free.map(e => wk(e)).join('')}</div></div>` : ''}
      ${off.length ? `<h2>פרויקטים שנסגרו</h2><p class="mut">השעות והמשימות שלהם נשמרות. העובדים לא רואים אותם.</p><div class="rows">${off.map(p => `<div class="row"><span class="g">${esc(p.name)}</span>${btn('projback', 'פתיחה מחדש', 'sec', p.id)}${btn('projdel', 'מחיקה', 'sec dan', p.id)}</div>`).join('')}</div>` : ''}`;
  }
  function mInsts() {
    const L = insts(), off = insts(true).filter(p => !p.active);
    return `<div class="bar">${btn('addproj', 'הוספת מוסד', 'btn', 'inst')}</div>${L.map(p => { const q = tasksOf(p.id), W = subs(p.id, true);
      return `<div class="card tk"><h3>${esc(p.name)} ${q.nw.length ? tag('bad', q.nw.length === 1 ? 'פנייה חדשה' : q.nw.length + ' פניות חדשות') : ''}</h3><p class="mut" style="margin:4px 0">${p.contact ? 'איש קשר: ' + esc(p.contact) + ' · ' : ''}${q.open.length ? q.open.length + ' בטיפול' : 'אין פניות בטיפול'}</p>
        <div class="bar" style="margin:12px 0 0">${btn('opentp', 'פניות' + (q.nw.length + q.open.length ? ' (' + (q.nw.length + q.open.length) + ')' : ''), 'btn', p.id)}${btn('oploc', 'מיקום' + (placeOf(p.id) ? ' ✓' : ''), 'sec', p.id)}${btn('plink', 'שליחת האפליקציה', 'sec', p.id)}</div>
        <div class="bar" style="margin:8px 0 0">${btn('projedit', 'שינוי שם ופרטים', 'sec', p.id)}${btn('projoff', 'סגירה', 'sec', p.id)}${btn('projdel', 'מחיקה', 'sec dan', p.id)}</div>
        <p style="margin:16px 0 4px"><b>עובדי המוסד</b> ${btn('addsub', 'הוספת עובד מוסד', 'link', p.id)}</p>${W.length ? `<div class="rows">${W.map(x => `<div class="row"><span class="g"><b>${esc(x.name)}</b>${x.contact ? `<br><span class="mut">${esc(x.contact)}</span>` : ''}</span>${x.active ? btn('plink', 'שליחה', 'sec', x.id) + btn('projedit', 'עריכה', 'sec', x.id) : tag('', 'סגור') + btn('projback', 'פתיחה', 'sec', x.id)}${btn('projdel', 'מחיקה', 'sec dan', x.id)}</div>`).join('')}</div>` : '<p class="mut" style="margin:0">אפשר לשלוח לכולם את הקישור של המוסד, וכל אחד כותב את שמו בדיווח. מי שמקבל קישור אישי רואה רק את הפניות שלו.</p>'}</div>`; }).join('') || '<div class="card mut">מוסד הוא מקום שהעובדים שלו מדווחים לך על תקלות ותלונות. הם לא רואים שעות, עובדים או פרויקטים. מכל פנייה יוצרים משימה בפרויקט שבוחרים.</div>'}
      ${off.length ? `<h2>מוסדות שנסגרו</h2><div class="rows">${off.map(p => `<div class="row"><span class="g">${esc(p.name)}</span>${btn('projback', 'פתיחה מחדש', 'sec', p.id)}${btn('projdel', 'מחיקה', 'sec dan', p.id)}</div>`).join('')}</div>` : ''}`;
  }
  function mEmps() {
    const off = Object.entries(D.emps).filter(([, e]) => !e.active);
    return `<div class="bar">${btn('addemp', 'הוספת עובד')}${S.noPl ? '' : btn('rates', 'עלות לשעה', 'sec')}</div><div class="rows">${actives().map(e => `<div class="row"><b class="g">${esc(e.name)}</b>${e.editUntil > now() ? tag('in', 'עדכון שעות פתוח') : ''}${btn('perm', 'הרשאות', 'sec', e.u)}${btn('code', 'כניסה', 'sec', e.u)}${btn('empedit', 'עריכה', 'sec', e.u)}</div>`).join('') || '<div class="row mut">עוד אין עובדים.</div>'}</div>
      ${off.length ? `<h2>עובדים שהוסרו</h2><p class="mut">השעות שלהם נשמרות בדוחות.</p><div class="rows">${off.map(([u, e]) => `<div class="row"><span class="g">${esc(e.name)}</span>${btn('restore', 'החזרה', 'sec', u)}</div>`).join('')}</div>` : ''}`;
  }
  const reqCard = q => `<div class="card tk new"><h3>${esc(q.title)} ${q.urgent ? tag('bad', 'דחוף') : ''}</h3><p style="margin:4px 0"><b>${esc(pName(q.p))}</b>${D.projs[q.p].contact ? ' · ' + esc(D.projs[q.p].contact) : ''} <span class="mut num">${when(q.created || now())}</span></p>${rBody(q)}<div class="bar" style="margin:12px 0 0">${btn('give', isInst(q.p) ? 'הפיכה למשימה' : 'חלוקה לעובדים', 'btn', q.p + '|' + q.id)}${btn('reqno', 'לא לביצוע', 'sec', q.p + '|' + q.id)}${btn('rdel', 'מחיקה', 'sec dan', q.p + '|' + q.id)}</div></div>`;
  const locBtn = (k, x) => S.noPl ? '' : btn('link', x ? 'מיקום ✓' : 'הוספת מיקום', 'sec', k);
  const taskCard = t => { const E = actives(); const R = E.filter(e => forU(t, e.u)), seen = R.filter(e => tst(e.u, t.id).seen).length, done = R.filter(e => tst(e.u, t.id).done).length;
      return `<div class="card tk"><h3>${esc(t.title)} ${t.scope === 'all' ? tag('', 'כללית') : solo(t) ? tag('', 'אישית') : tag('', 'משותפת')}${t.projName ? tag('brk', esc(t.projName)) : ''} ${prog(t)}</h3>${t.srcName ? `<p class="mut" style="margin:4px 0">דווח מ${esc(t.srcName)}</p>` : ''}${t.place ? `<p style="margin:4px 0"><b>איפה:</b> ${esc(t.place)}</p>` : ''}${t.note ? `<p style="margin:4px 0">${esc(t.note)}</p>` : ''}<p class="mut" style="margin:4px 0">נוצרה ${dm(ymd(t.created || now()))}${t.due ? ', עד ' + dm(ymd(t.due)) : ''} · ראו ${seen} מתוך ${R.length}${itemsOf(t).length ? '' : ` · בוצע ${done} מתוך ${R.length}`}</p>${checklist(t)}
        <div class="ch">${R.map(e => { const s = itemsOf(t).length ? { seen: tst(e.u, t.id).seen } : tst(e.u, t.id); return `<span class="tag ${s.done ? 'in' : s.seen ? 'brk' : 'bad'}">${esc(e.name)}: ${s.done ? 'בוצע' : s.seen ? 'ראה' : 'לא ראה'}</span>`; }).join('') || '<span class="mut">אין עובדים פעילים.</span>'}</div>
        ${taskPlace(t) ? `<p style="margin:8px 0 0"><b>מיקום:</b> ${esc(taskPlace(t).name)}</p>` : ''}<div style="margin-top:8px">${supBtn(t)} ${locBtn('t|' + t.id, taskPlace(t))} ${btn('taskedit', 'עריכה', 'sec', t.id)} ${btn('taskdel', 'מחיקה', 'sec dan', t.id)}</div></div>`; };
  const tProj = t => t.proj && D.projs[t.proj] ? main(t.proj) : '';
  const tDone = t => { if (itemsOf(t).length) return allV(t); if (t.req) return !!((D.reqs[rp(t)] || {})[t.req] || {}).done; const R = actives().filter(e => forU(t, e.u)); return R.length > 0 && R.every(e => tst(e.u, t.id).done); };
  const tasksOf = p => { const L = taskList().filter(t => p && isInst(p) ? t.req && D.projs[rp(t)] && main(rp(t)) === p : tProj(t) === p); return { nw: inbox().filter(q => main(q.p) === p), open: L.filter(t => !tDone(t)), done: L.filter(tDone) }; };
  function mTasks() {
    if (S.tp != null) { const q = tasksOf(S.tp), sec = (t, L, f, c) => L.length ? `<h2>${t} ${tag(c, L.length)}</h2>${L.map(f).join('')}` : '';
      if (S.tp && S.tpl === 'sup') return `${btn('back', 'חזרה לכל המשימות', 'link')}${ptabs(S.tp, 'opsup')}${supV({ to: '', ctx: 'p|' + S.tp })}`;
      if (S.tp && S.tpl) return `${btn('back', 'חזרה לכל המשימות', 'link')}${ptabs(S.tp, 'oploc')}${mLoc(S.tp)}`;
      return `${btn('back', 'חזרה לכל המשימות', 'link')}${ptabs(S.tp, 'opentp')}<div class="bar">${S.tp && isInst(S.tp) ? '' : btn('newtask', 'משימה חדשה', 'btn', S.tp)}${q.nw.length + q.open.length + q.done.length ? btn('delmany', 'מחיקת משימות', 'sec', S.tp) : ''}</div>${sec('פניות חדשות', q.nw, reqCard, 'bad')}${sec('פתוחות', q.open, taskCard, 'brk')}${sec('בוצעו', q.done.slice(0, 30), taskCard, 'ok')}${q.nw.length + q.open.length + q.done.length ? '' : `<div class="card mut">${S.tp && isInst(S.tp) ? 'אין פניות מהמוסד הזה.' : 'אין כאן משימות. לוחצים על ״משימה חדשה״.'}</div>`}`; }
    const I = inbox(), A0 = taskList().sort((a, b) => tDone(a) - tDone(b)), P = [...projs().map(p => [p.id, p.name]), ...((q => q.open.length + q.done.length)(tasksOf('')) ? [['', 'משימות בלי פרויקט']] : []), ...insts().map(p => [p.id, 'מוסד: ' + p.name])];
    return `<div class="bar">${btn('newtask', 'משימה חדשה')}${taskList().length + I.length ? btn('delmany', 'מחיקת משימות', 'sec', 'all') : ''}</div><div class="grid">${P.map(([id, name]) => { const q = tasksOf(id);
      return `<button type="button" class="card ${q.nw.length ? 'hot' : q.open.length ? 'brk' : ''}" data-a="opentp" data-v="${id}"><span class="nm">${esc(name)}</span><span class="ch">${q.nw.length ? tag('bad', q.nw.length === 1 ? 'חדשה אחת' : q.nw.length + ' חדשות') : ''}${q.open.length ? tag('brk', q.open.length === 1 ? 'פתוחה אחת' : q.open.length + ' פתוחות') : ''}${(n => n ? tag('bad', n === 1 ? 'מטלה שלא נעשתה' : n + ' מטלות לא נעשו') : '')(q.open.reduce((n, t) => n + cntS(t, 'x'), 0))}${q.done.length ? tag('ok', q.done.length === 1 ? 'בוצעה אחת' : q.done.length + ' בוצעו') : ''}${q.nw.length + q.open.length + q.done.length ? '' : '<span class="mut">אין משימות</span>'}</span></button>`; }).join('')}</div>
      ${I.length ? `<h2>מחכות לחלוקה ${tag('bad', I.length)}</h2>${I.map(reqCard).join('')}` : ''}
      ${A0.length ? `<h2>כל המשימות ${tag('', A0.length)}</h2><div class="rows">${A0.slice(0, 100).map(t => `<div class="row"><span class="g"><b>${esc(t.title)}</b><br><span class="mut">${esc(t.projName || 'בלי פרויקט')} · ${tDone(t) ? 'בוצעה' : 'פתוחה'}${t.off ? ' · הפרויקט סגור' : ''}</span></span>${btn('taskedit', 'עריכה', 'sec', t.id)}${btn('taskdel', 'מחיקה', 'sec dan', t.id)}</div>`).join('')}</div>` : ''}`;
  }
  function mSet() {
    const c = S.form || (S.form = cfg());
    return `<form class="card" data-f="sett" style="max-width:480px"><h1 style="margin-bottom:12px">תזכורות לעובדים</h1><div class="two"><label>כניסה<input type="time" name="morning" value="${c.morning}" required></label><label>יציאה<input type="time" name="evening" value="${c.evening}" required></label></div>
      <b style="font-size:14px">ימי עבודה</b><div class="chips">${DAYS.map((d, i) => `<button type="button" aria-pressed="${c.days.includes(i)}" class="${c.days.includes(i) ? 'on' : ''}" data-a="day" data-v="${i}">${d}</button>`).join('')}</div>
      <label>מיקום בכניסה וביציאה<select name="loc"><option value="0"${c.needLoc ? '' : ' selected'}>לא נדרש</option><option value="1"${c.needLoc ? ' selected' : ''}>נדרש מהעובדים בכל כניסה ויציאה</option></select></label><label>שיבוץ עובדים לפרויקטים<select name="asgd"><option value="1"${c.asgDay ? ' selected' : ''}>מתאפס כל יום, ומשבצים מחדש</option><option value="0"${c.asgDay ? '' : ' selected'}>נשאר עד שמשנים אותו</option></select></label><label>השעות אצל העובדים<select name="hrs"><option value="0"${c.showHrs ? '' : ' selected'}>העובד לא רואה סיכום שעות</option><option value="1"${c.showHrs ? ' selected' : ''}>העובד רואה את השעות שלו ויכול לחשב כמה יצא לו</option></select></label><label>הפסקות<select name="deduct"><option value="1"${c.deduct ? ' selected' : ''}>יורדות מסך השעות</option><option value="0"${c.deduct ? '' : ' selected'}>נספרות כשעות עבודה</option></select></label><button class="btn full">שמירה</button></form>
      <p class="mut" style="margin-top:12px;max-width:480px">שינוי מגיע לטלפון של עובד בפעם הבאה שהוא פותח את האפליקציה.</p><div style="margin-top:12px">${btn('testn', 'בדיקת התראה', 'sec')} ${btn('mydev', 'חיבור מכשיר נוסף למנהל', 'sec')} ${btn('logout', 'התנתקות', 'link')}</div><p class="mut" style="margin-top:12px">גרסה ${VER}</p>`;
  }
  // ---------- חלונות ----------
  const cancel = btn('close', 'ביטול', 'sec'), sbm = t => `<div class="err" role="alert"></div><div class="act"><button class="btn">${t}</button>${cancel}</div>`;
  const absForm = `<label>סוג<select name="type"><option value="vacation">חופש</option><option value="sick">מחלה</option></select></label><div class="two"><label>מתאריך<input type="date" name="from" required></label><label>עד תאריך<input type="date" name="to" required></label></div>`;
  const whoF = (t = {}) => `<fieldset><legend>למי</legend><p class="mut" style="margin:0 0 4px">עובד אחד: משימה אישית, רק הוא רואה. כמה עובדים: כל אחד רואה מי איתו.</p><div class="cks"><label><input type="checkbox" name="all" value="1"${t.scope === 'all' ? ' checked' : ''}> כל העובדים</label>${actives().map(e => `<label><input type="checkbox" name="who" value="${e.u}"${t.scope && t.scope !== 'all' && forU(t, e.u) ? ' checked' : ''}> ${esc(e.name)}${projAt(e.u, now()) ? ` <small>${esc(pName(projAt(e.u, now())))}</small>` : ''}</label>`).join('')}</div></fieldset>`;
  const pOpts = (sel, first) => `${first}${projs(true).filter(p => p.active || p.id === sel).map(p => `<option value="${p.id}"${p.id === sel ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}`;
  const req = v => { const [p, id] = v.split('|'); return { p, id, ...((D.reqs[p] || {})[id] || {}) }; };
  const codeBox = v => `<label>קוד הכניסה, והסוף של הקישור${v ? '' : ' (לא חובה)'}<input name="pw" autocomplete="off" maxlength="24" value="${esc(v)}" placeholder="למשל: בית הכנסת 24"${v ? ' required' : ''}></label><p class="mut">אפשר לכתוב מה שנוח, בעברית או באנגלית, לפחות 6 תווים. ${v ? 'אחרי שינוי שולחים את הקישור החדש. הישן מפסיק לעבוד.' : 'אם משאירים ריק, נוצר קוד לבד.'}</p>`;
  const pwBox = v => `<label>מספר טלפון או סיסמה אחרת<input name="pw" dir="ltr" autocomplete="off" maxlength="24" value="${esc(v)}" placeholder="0501234567" required></label>`;
  const codeForm = u => `<form data-f="setcode" data-v="${u}"><label>${D.projs[u] ? 'קוד הכניסה' : 'מספר טלפון או סיסמה'}<input class="codein" name="pw" autocomplete="off" maxlength="24" value="${esc(D.codes[u] || '')}" required></label><button class="sec full" value="save">שמירת הקוד</button><div class="err" role="alert"></div><div class="act"><button class="btn" value="share">${D.projs[u] ? 'שליחת הקישור' : 'שליחה לעובד'}</button>${btn('close', 'סגירה', 'sec')}</div></form>`;
  const itRow = (k, t) => `<div class="itr"><input name="item" data-k="${k}" maxlength="120" value="${esc(t)}" placeholder="למשל: לפנות אשפה" aria-label="מטלה"><button type="button" class="sec" data-a="itdel" aria-label="הסרת המטלה">✕</button></div>`;
  const itemF = t => S.noPl && ses.role === 'mgr' ? '' : `<fieldset><legend>רשימת מטלות (לא חובה)</legend><p class="mut" style="margin:0 0 4px">כל מטלה בשורה משלה. ליד כל אחת מסמנים ✓ נעשה או ✗ לא נעשה.</p><div data-items>${[...itemsOf(t || {}), { k: '', t: '' }].map(i => itRow(i.k, i.t)).join('')}</div>${btn('itadd', '+ עוד מטלה', 'sec full')}</fieldset>`;
  const asgF = `<div class="cks" style="margin-bottom:14px"><label><input type="checkbox" name="asgn" checked> <span>לספור מעכשיו את השעות של העובדים שסימנתי לפרויקט הזה <small>(לא חל על ״כל העובדים״)</small></span></label></div>`;
  const kw = id => isInst(id) ? 'המוסד' : 'הפרויקט';
  const plOpts = sel => places().map(x => `<option value="${x.id}"${x.id === sel ? ' selected' : ''}>${esc(x.name)}${x.note ? ' · ' + esc(x.note) : ''}</option>`).join('');
  const locF = t => places().length ? `<label>מיקום (לא חובה)<select name="loc"><option value="">${'לפי הפרויקט, או ללא'}</option>${plOpts((t || {}).loc)}</select></label>` : '';
  // k: לאן לשייך את המיקום. p|פרויקט או t|משימה
  const linkOf = k => { const [a, id] = k.split('|'); return a === 'p' ? { name: (D.projs[id] || {}).name, full: pName(id), x: placeOf(id) } : { name: '', full: (D.tasks[id] || {}).title, x: taskPlace(D.tasks[id] || {}), own: !!D.places[(D.tasks[id] || {}).loc] }; };
  const placeForm = (id, k) => { const x = D.places[id] || {}, p = k && k[0] === 'p' ? k.slice(2) : Object.keys(x.projs || {})[0];
    return `<form data-f="place" data-v="${id}" data-k="${esc(k || '')}"><h1 style="margin-bottom:12px">${id ? 'עריכת מיקום' : 'מיקום חדש'}</h1><label>שם המקום<input name="name" maxlength="60" value="${esc(x.name || (k ? linkOf(k).name : '') || '')}" placeholder="למשל: מקלט יונה" required></label>
      <label>איפה זה (לא חובה)<input name="note" maxlength="150" value="${esc(x.note || '')}" placeholder="למשל: רחוב יונה 5, כניסה מאחור"></label>
      ${btn('geo', 'אני נמצא שם עכשיו', 'sec full')}<p class="mut" style="margin:8px 0 4px">או כותבים כתובת, או מדביקים קישור מוויז, מגוגל מפות או מוואטסאפ:</p>
      <label>המיקום<input name="where" maxlength="1000" value="${esc(ll(x) || x.addr || '')}" autocomplete="off" required></label><div class="mut" data-geo></div>
      ${ses.role === 'mgr' && !k && projs().length + insts().length ? `<label>לשייך לפרויקט או למוסד (לא חובה)<select name="proj"><option value="">ללא</option>${[...projs(), ...insts()].flatMap(q => [q, ...subs(q.id)]).map(q => `<option value="${q.id}"${q.id === p ? ' selected' : ''}>${esc(pName(q.id))}</option>`).join('')}</select></label>` : ''}${sbm('שמירה')}</form>`; };
  const mnyForm = (q, id, x) => `<form data-f="mny" data-v="${q}|${id}|${x.k}"><h1 style="margin-bottom:12px">${x.k === 'in' ? 'הכנסה' : 'הוצאה'}: ${esc(pName(q))}</h1><label>סכום בשקלים<input name="sum" type="number" inputmode="decimal" min="0.01" step="any" value="${x.sum || ''}" required></label><label>על מה<input name="note" maxlength="80" value="${esc(x.note || '')}" placeholder="${x.k === 'in' ? 'למשל: מקדמה מהלקוח' : 'למשל: ברזל'}"></label><label>תאריך<input name="d" type="date" value="${x.d || (S.month === ym(now()) ? ymd(now()) : S.month + '-01')}" required></label>${sbm('שמירה')}${id ? btn('delmny', 'מחיקה', 'link dan full', q + '|' + id) : ''}</form>`;
  const DL = {
    send: () => { const [k] = S.sv.split('|'), rb = (v, t) => `<button type="button" class="${S.sf === v ? 'on' : ''}" aria-pressed="${S.sf === v}" data-a="sfmt" data-v="${v}">${t}</button>`, one = N.sendFile && N.oneShare;
      return `<h1>שליחת סיכום שעות</h1><div class="snd"><img data-prev alt="תצוגה מקדימה של הסיכום"><div><label>חודש<select data-s="sm">${allMonths().reverse().map(m => `<option value="${m}"${m === S.sm ? ' selected' : ''}>${mName(m)}</option>`).join('')}</select></label>
        <div class="chips">${rb('img', 'תמונה')}${rb('pdf', 'PDF')}</div>${k === 'a' && S.sf === 'pdf' ? `<div class="cks"><label><input type="checkbox" data-s="sdet"${S.sdet ? ' checked' : ''}> <span>לצרף עמוד עם פירוט הימים של כל עובד</span></label></div>` : ''}
        ${one ? btn('sendto', 'שליחה בוואטסאפ, במייל או בהודעה', 'btn full', 'any') : `<div class="sto">${btn('sendto', 'וואטסאפ', 'btn', 'wa')}${btn('sendto', 'מייל', 'btn', 'mail')}${N.bg ? '' : btn('sendto', 'סמס', 'btn', 'sms')}${btn('sendto', N.bg ? 'הורדה למחשב' : 'אפליקציה אחרת', 'sec', 'any')}</div><label>כתובת מייל קבועה (לא חובה)<input name="mail" type="email" dir="ltr" value="${esc(store.get('mail', ''))}" placeholder="name@example.com"></label>`}<div class="err" role="alert"></div>${cancel}</div></div>`; },
    paircode: c => `<h1>כניסה בפלאפון עם קוד</h1>${!c ? '<p>מכין קוד…</p>' : c === '-' ? '<p>לא הצלחנו ליצור קוד. בודקים שיש אינטרנט ומנסים שוב.</p>' : `<p style="margin-top:12px">בפלאפון, במסך ״כניסת מנהל״, מקלידים את הקוד הזה ולוחצים ״כניסה עם קוד״:</p><div class="code" style="font-size:34px;user-select:text">${c.slice(0, 3)} ${c.slice(3, 6)} ${c.slice(6)}</div><p class="mut">הקוד עובד פעם אחת, למשך 10 דקות. מי שיש לו את הקוד נכנס כמנהל, אז לא מעבירים אותו לאף אחד.</p>`}<div class="act">${c === '-' ? btn('pair', 'ניסיון נוסף') : ''}${btn('close', 'סגירה', 'sec')}</div>`,
    wage: () => `<form data-f="wage"><h1 style="margin-bottom:12px">כמה מקבלים לשעה?</h1><label>שקלים לשעה<input name="sum" type="number" inputmode="decimal" min="0" step="any" value="${wage() || ''}" placeholder="למשל: 50"></label><p class="mut">נשמר רק בטלפון הזה. כדי לבטל את החישוב משאירים ריק. החישוב הוא הערכה: אותו סכום לכל שעה, בלי תוספת לשעות נוספות ולפני ניכויים.</p>${sbm('שמירה')}</form>`,
    mydev: e => `<h1>חיבור מכשיר נוסף למנהל</h1><p style="margin-top:12px">1. שולחים לעצמך את הקישור ופותחים אותו במכשיר השני.</p>${btn('devlink', 'שליחת הקישור', 'sec full')}<p style="margin-top:16px">2. מקבלים כאן קוד ומקלידים אותו שם, בלי אימייל וסיסמה.</p>${btn('pair', 'קבלת קוד לכניסה בפלאפון', 'btn full')}<p style="margin-top:20px">אפשר גם להיכנס עם האימייל הזה ועם הסיסמה שבחרת בטאבלט:</p><p dir="ltr" style="text-align:right;font-weight:700;overflow-wrap:anywhere;user-select:text">${!e ? '…' : e === '-' ? '<span dir="rtl">אין חיבור כרגע. נסו שוב.</span>' : esc(e)}</p><p class="mut">לא זוכרים את הסיסמה? אפשר לבחור חדשה. ייתכן שאחרי זה צריך להתחבר מחדש גם בטאבלט.</p>${e && e !== '-' ? btn('devreset', 'שליחת קישור לסיסמה חדשה', 'sec full') : ''}<div class="err" role="alert"></div><div class="act">${btn('close', 'סגירה', 'sec')}</div>`,
    place: v => placeForm(v, ''), placek: k => placeForm('', k),
    sendmany: () => `<form data-f="sendmany"><h1 style="margin-bottom:12px">איזה מיקומים לשלוח?</h1><div class="cks">${places().map(x => `<label><input type="checkbox" name="pl" value="${x.id}"> <span>${esc(x.name)}${x.note ? ` <small>${esc(x.note)}</small>` : ''}</span></label>`).join('')}</div>${sbm('שליחה בוואטסאפ')}${btn('sendother', 'שליחה באפליקציה אחרת', 'link full')}</form>`,
    pldel: id => `<h1>למחוק את ${esc((D.places[id] || {}).name)}?</h1><p>המיקום יימחק מהמאגר אצל כולם.</p><div class="err" role="alert"></div><div class="act">${btn('pldelok', 'מחיקה', 'btn', id)}${cancel}</div>`,
    link: k => { const l = linkOf(k), x = l.x; return `<form data-f="link" data-v="${esc(k)}"><h1 style="margin-bottom:12px">המיקום של ${esc(l.full)}</h1>${x ? `<p><b>${esc(x.name)}</b>${x.note ? '<br>' + esc(x.note) : ''}${k[0] === 't' && !l.own ? '<br><span class="mut">לפי הפרויקט</span>' : ''}</p>${placeBar(x)}` : ''}
      ${places().length ? `<label>${x ? 'להחליף ל' : 'לבחור מהמאגר'}<select name="loc"><option value="">${k[0] === 't' ? 'לפי הפרויקט, או ללא' : 'ללא מיקום'}</option>${plOpts(x && (k[0] === 'p' || l.own) ? x.id : '')}</select></label>` : ''}${btn('placek', 'הוספת מיקום חדש', 'sec full', k)}${places().length ? sbm('שמירה') : `<div class="act">${cancel}</div>`}</form>`; },
    newreq: () => `<form data-f="newreq"><h1 style="margin-bottom:12px">${instMe() ? 'דיווח חדש' : 'משימה חדשה'}</h1><label>${instMe() ? 'מה התקלה או התלונה' : 'מה צריך לעשות'}<input name="title" maxlength="80" placeholder="${instMe() ? 'למשל: נזילה בשירותים' : 'למשל: להחליף ידית בברז'}" required></label><label>איפה (לא חובה)<input name="place" maxlength="80" placeholder="למשל: קומה 2, שירותי גברים"></label><label>פירוט (לא חובה)<textarea name="note" rows="3" maxlength="400" style="width:100%;font:inherit"></textarea></label>${itemF()}${instMe() && !D.me.parent ? `<label>השם שלך<input name="from" maxlength="40" value="${esc(store.get('from', ''))}" required></label>` : ''}<div class="cks"><label><input type="checkbox" name="urgent"> דחוף</label></div>${sbm('שליחה')}</form>`,
    reqdel: id => `<h1>לבטל את ${instMe() ? 'הפנייה' : 'המשימה'}?</h1><p>${esc((((D.reqs[ses.uid] || {})[id]) || {}).title)}</p><div class="act">${btn('reqdelok', 'כן, לבטל', 'btn', id)}${btn('close', 'חזרה', 'sec')}</div>`,
    give: v => { const q = req(v); return `<form data-f="give" data-v="${v}"><h1>${isInst(q.p) ? 'הפיכה למשימה' : 'חלוקה לעובדים'}</h1><p class="mut" style="margin:6px 0 12px">${esc(pName(q.p))}</p><label>המשימה<input name="title" maxlength="80" value="${esc(q.title)}" required></label><label>איפה<input name="place" maxlength="80" value="${esc(q.place || '')}"></label><label>פירוט<textarea name="note" rows="2" maxlength="400" style="width:100%;font:inherit">${esc(q.note || '')}</textarea></label>${itemF(q)}${supF()}${isInst(q.p) && projs().length ? `<label>לאיזה פרויקט שלך<select name="proj">${pOpts('', '<option value="">ללא פרויקט</option>')}</select></label>` : ''}${whoF()}${isInst(q.p) && !projs().length ? '' : asgF}${locF()}<label>להשלים עד (לא חובה)<input type="date" name="due"></label>${sbm('שליחה לעובדים')}</form>`; },
    reqno: v => `<form data-f="reqno" data-v="${v}"><h1>לא לביצוע</h1><p>${esc(req(v).title)}</p><label>תשובה (לא חובה)<input name="reply" maxlength="200"></label>${sbm('שליחה')}</form>`,
    addproj: v => `<form data-f="addproj" data-v="${v || ''}"><h1 style="margin-bottom:12px">${v ? 'מוסד חדש' : 'פרויקט חדש'}</h1><label>${v ? 'שם המוסד' : 'שם הפרויקט'}<input name="name" maxlength="40" placeholder="${v ? 'למשל: בית הספר' : 'למשל: בית הכנסת'}" required></label><label>${v ? 'איש קשר' : 'שם מנהל העבודה'} (לא חובה)<input name="contact" maxlength="40"></label>${codeBox('')}${sbm('הוספה')}</form>`,
    addsub: p => isInst(p) ? `<form data-f="addsub" data-v="${p}"><h1 style="margin-bottom:12px">עובד חדש ב${esc(D.projs[p].name)}</h1><label>שם העובד<input name="name" maxlength="40" required></label><label>תפקיד (לא חובה)<input name="contact" maxlength="40" placeholder="למשל: אב בית"></label>${codeBox('')}${sbm('הוספה')}</form>` : `<form data-f="addsub" data-v="${p}"><h1 style="margin-bottom:12px">אחראי חדש ב${esc(D.projs[p].name)}</h1><label>המקום<input name="name" maxlength="40" placeholder="למשל: מקלט 1" required></label><label>שם האחראי או האחראית<input name="contact" maxlength="40"></label>${codeBox('')}${sbm('הוספה')}</form>`,
    projedit: p => `<form data-f="projedit" data-v="${p}"><h1 style="margin-bottom:12px">${isInst(p) ? 'עריכה' : D.projs[p].parent ? 'עריכת אחראי' : 'עריכת פרויקט'}</h1><label>${isInst(p) ? 'שם' : D.projs[p].parent ? 'המקום' : 'שם הפרויקט'}<input name="name" maxlength="40" value="${esc(D.projs[p].name)}" required></label><label>${isInst(p) ? (D.projs[p].parent ? 'תפקיד' : 'איש קשר') : D.projs[p].parent ? 'שם האחראי או האחראית' : 'שם מנהל העבודה'}<input name="contact" maxlength="40" value="${esc(D.projs[p].contact || '')}"></label>${codeBox(D.codes[p] || '')}${sbm('שמירה')}${btn('projoff', D.projs[p].parent ? 'סגירת הגישה' : 'סגירת ' + kw(p), 'link full', p)}${btn('projdel', 'מחיקה', 'link dan full', p)}</form>`,
    projoff: p => isInst(p) && !D.projs[p].parent ? `<h1>לסגור את ${esc(D.projs[p].name)}?</h1><p>העובדים של המוסד לא יוכלו לשלוח פניות. משימות שכבר חילקת נשארות, הכול נשמר, ואפשר לפתוח מחדש.</p><div class="act">${btn('projoffok', 'סגירה', 'btn', p)}${cancel}</div>` : D.projs[p].parent ? `<h1>לסגור את ${esc(D.projs[p].name)}?</h1><p>הקישור הזה יפסיק לעבוד. המשימות שכבר נשלחו נשמרות, ואפשר לפתוח מחדש.</p><div class="act">${btn('projoffok', 'סגירה', 'btn', p)}${cancel}</div>` : `<h1>לסגור את ${esc(D.projs[p].name)}?</h1><p>מנהל העבודה לא יוכל לשלוח משימות, העובדים המשובצים ישוחררו מהפרויקט, והמשימות שלו ייעלמו מהטלפונים שלהם. הכול נשמר, ואפשר לפתוח מחדש.</p><div class="act">${btn('projoffok', 'סגירת הפרויקט', 'btn', p)}${cancel}</div>`,
    projdel: p => { const x = D.projs[p], n = taskList().filter(t => t.proj && (t.proj === p || main(t.proj) === p)).length, h = x.parent || !allLoaded() ? 0 : allMonths().reduce((a, m) => a + add(projHours(m)[p]), 0);
      return `<h1>למחוק את ${esc(pName(p))}?</h1><p>${x.parent ? 'הקישור האישי יפסיק לעבוד.' : isInst(p) ? 'המוסד, הפניות והקישורים שלו יימחקו. משימות שכבר חילקת בפרויקטים נשארות.' : 'הפרויקט, האחראים והקישורים שלו יימחקו, וגם ההכנסות וההוצאות שנרשמו בו.'} ${n ? (n === 1 ? 'משימה אחת תימחק' : n + ' משימות יימחקו') + ' גם אצל העובדים.' : ''}</p>${x.parent || isInst(p) ? '' : `<p>שעות העובדים לא נמחקות, אבל הן יעברו ל״ללא פרויקט״${h ? ` (<b class="num">${dur(h)}</b> שעות)` : ''}.</p>`}<p><b>אי אפשר לשחזר אחרי מחיקה.</b>${x.active ? ' כדי לשמור את הנתונים, עדיף לסגור.' : ''}</p><div class="err" role="alert"></div><div class="act">${btn('projdelok', 'מחיקה', 'btn', p)}${x.active ? btn('projoff', 'סגירה במקום', 'sec', p) : ''}${cancel}</div>`; },
    plink: p => `<h1>האפליקציה של ${esc(pName(p))}</h1><p class="mut" style="margin-top:6px">${isInst(p) ? (D.projs[p].parent ? 'הקישור הזה אישי.' : 'שולחים את הקישור לעובדי המוסד. כל מי שנכנס בו רואה את כל הפניות שנשלחו ממנו.') : D.projs[p].parent ? 'שולחים את הקישור לאחראי או לאחראית על המקום הזה בלבד.' : 'שולחים את הקישור למנהל העבודה בלבד.'} פותחים אותו, מוסיפים למסך הבית ושולחים ${isInst(p) ? 'תקלות ותלונות' : 'משימות'}. אפשר לשנות כאן את הקוד, בעברית או באנגלית.</p>${codeForm(p)}`,
    place: u => { const c = projAt(u, now()), L = projs(); return `<h1>לאן לשלוח את ${esc(D.emps[u].name)} היום?</h1>${L.length ? `<div class="rows" style="margin:12px 0">${L.map(p => `<button type="button" class="row" data-a="placeok" data-v="${u}|${p.id}"><b class="g">${esc(p.name)}</b>${c === p.id ? tag('in', 'נמצא כאן') : ''}</button>`).join('')}</div>` : '<p>עוד אין פרויקטים. מוסיפים פרויקט בלשונית ״פרויקטים״.</p>'}<div class="act">${c ? btn('unasg', 'החזרה לשולחן העבודה', 'sec', u) : ''}${cancel}</div>`; },
    asg: p => `<form data-f="asg" data-v="${p}"><h1>מי עובד ב${esc(D.projs[p].name)}?</h1><fieldset style="margin-top:12px"><legend>עובדים</legend><div class="cks">${actives().map(e => { const c = projAt(e.u, now()); return `<label><input type="checkbox" name="who" value="${e.u}"${c === p ? ' checked' : ''}> ${esc(e.name)}${c && c !== p ? ` <small>עכשיו ב${esc(pName(c))}</small>` : ''}</label>`; }).join('') || '<span class="mut">עוד אין עובדים.</span>'}</div></fieldset><label>ממתי השעות נספרות לפרויקט<select name="from"><option value="auto">מעכשיו (${hm(now())})</option><option value="day">מתחילת היום</option></select></label><p class="mut">עובד שלא היה היום בשום פרויקט נרשם בכל מקרה מתחילת היום. ${cfg().asgDay ? 'מחר כולם חוזרים לשולחן העבודה, ומשבצים מחדש.' : 'השיבוץ נשאר גם בימים הבאים, עד שמשנים אותו.'}</p>${sbm('שמירה')}</form>`,
    out: () => `<h1>לסיים את יום העבודה?</h1><p>תירשם יציאה בשעה ${hm(now())}.</p><div class="act">${btn('out', 'יציאה')}${cancel}</div>`,
    abs: () => `<form data-f="abs"><h1 style="margin-bottom:12px">חופש או מחלה</h1>${absForm}${sbm('שליחה')}</form>`,
    absdel: d => `<h1>לבטל את הדיווח על ${dm(d)}?</h1><div class="act">${btn('absdelok', 'ביטול הדיווח', 'btn', d)}${btn('close', 'חזרה', 'sec')}</div>`,
    absedit: d => { const a = absOf(S.emp, S.month).find(x => x.d === d); return `<h1>${ABS[a.type]}, ${dm(d)}</h1><div class="act" style="margin-top:16px">${a.status === 'pending' ? btn('absok', 'אישור', 'btn', S.emp + '|' + d) : ''}${btn('abstype', 'שינוי ל' + (a.type === 'sick' ? 'חופש' : 'מחלה'), 'sec', S.emp + '|' + d + '|' + (a.type === 'sick' ? 'vacation' : 'sick'))}${btn('absno', 'מחיקה', 'sec dan', S.emp + '|' + d)}${cancel}</div>`; },
    edit: id => { const s = id ? shiftsOf(S.emp, S.month).find(x => x.id === id) : null, d = s ? ymd(s.in) : S.month === ym(now()) ? ymd(now()) : S.month + '-01';
      return `<form data-f="edit" data-v="${id || ''}"><h1 style="margin-bottom:12px">${s ? 'תיקון שעות' : 'הוספת משמרת'}</h1><label>תאריך<input type="date" name="d" value="${d}" required></label><div class="two"><label>כניסה<input type="time" name="i" value="${s ? hm(s.in) : '08:00'}" required></label><label>יציאה<input type="time" name="o" value="${s ? s.out ? hm(s.out) : '' : '17:00'}"></label></div><label>הפסקה בדקות<input type="number" inputmode="numeric" name="b" min="0" max="600" value="${s ? Math.round((s.brkMs || 0) / MIN) : 0}"></label>${ses.role === 'mgr' && projs(true).length ? `<label>פרויקט<select name="proj">${pOpts(s && s.proj, `<option value="">לפי השיבוץ</option><option value="-"${s && s.proj === '-' ? ' selected' : ''}>ללא פרויקט</option>`)}</select></label>` : ''}${s && (s.inLoc || s.outLoc) ? `<p class="mut">מיקום: ${mapLink(s.inLoc, 'כניסה במפה')} ${mapLink(s.outLoc, 'יציאה במפה')}</p>` : ''}${sbm('שמירה')}${s && ses.role === 'mgr' ? btn('del', 'מחיקת המשמרת', 'link dan full', id) : ''}</form>`; },
    del: id => `<h1>למחוק את המשמרת?</h1><p>אי אפשר לשחזר אותה אחרי המחיקה.</p><div class="act">${btn('delok', 'מחיקה', 'btn', id)}${cancel}</div>`,
    addemp: () => `<form data-f="addemp"><h1 style="margin-bottom:12px">עובד חדש</h1><label>שם<input name="name" maxlength="40" required></label>${pwBox('')}${sbm('הוספה')}</form>`,
    empedit: u => `<form data-f="empedit" data-v="${u}"><h1 style="margin-bottom:12px">עריכת עובד</h1><label>שם<input name="name" maxlength="40" value="${esc(D.emps[u].name)}" required></label>${pwBox(D.codes[u] || '')}${sbm('שמירה')}${btn('remove', 'הסרת העובד', 'link dan full', u)}</form>`,
    remove: u => `<h1>להסיר את ${esc(D.emps[u].name)}?</h1><p>האפליקציה בטלפון שלו תפסיק לעבוד. השעות שנרשמו יישמרו, ואפשר להחזיר אותו.</p><div class="act">${btn('removeok', 'הסרה', 'btn', u)}${cancel}</div>`,
    code: u => `<h1>הכניסה של ${esc(D.emps[u].name)}</h1><p class="mut" style="margin-top:6px">בשליחה העובד מקבל הודעה עם קישור הורדה לאנדרואיד, קישור לאייפון ומה לכתוב בכניסה. אפשר לשנות כאן את הסיסמה.</p>${codeForm(u)}`,
    perm: u => { const e = D.emps[u], x = e.editUntil, op = x > now();
      return `<h1>הרשאת עדכון שעות: ${esc(e.name)}</h1><p>${op ? tag('in', 'פתוחה') + ' ' + (x >= FAR ? 'עד שתסגרו' : 'עד ' + hm(x) + ' ב־' + dm(ymd(x))) : tag('', 'סגורה')}</p><p class="mut">כשההרשאה פתוחה העובד יכול להוסיף ולתקן שעות של עצמו. אחרי שתסגרו, הוא לא יוכל.</p>
      <b style="font-size:14px">לפתוח לזמן קצוב</b><div class="chips">${[['1', 'שעה'], ['3', '3 שעות'], ['24', 'יום'], ['72', '3 ימים']].map(([h, t]) => `<button type="button" data-a="permopen" data-v="${u}|${h}">${t}</button>`).join('')}</div>
      ${btn('permopen', 'לפתוח עד שאסגור בעצמי', 'sec full', u + '|0')}
      <form data-f="perm" data-v="${u}" style="margin-top:12px"><label>או לפתוח עד תאריך ושעה<input type="datetime-local" name="until" required></label><div class="err" role="alert"></div><button class="sec full">פתיחה עד המועד הזה</button></form>
      <div class="act" style="margin-top:12px">${op ? btn('permclose', 'סגירה עכשיו', 'btn', u) : ''}${btn('close', 'סגירה', 'sec')}</div>`; },
    newtask: p => `<form data-f="newtask"><h1 style="margin-bottom:12px">משימה חדשה</h1><label>כותרת<input name="title" maxlength="80" required></label><label>פירוט (לא חובה)<textarea name="note" rows="3" maxlength="400" style="width:100%;font:inherit"></textarea></label>${itemF()}${supF()}
      ${whoF()}${locF()}${projs().length ? `<label>פרויקט (לא חובה)<select name="proj">${pOpts(p, '<option value="">ללא</option>')}</select></label>${asgF}` : ''}<label>להשלים עד (לא חובה)<input type="date" name="due"></label>${sbm('יצירה')}</form>`,
    taskedit: id => { const t = D.tasks[id] || {}; return `<form data-f="newtask" data-v="${id}"><h1 style="margin-bottom:12px">עריכת משימה</h1><label>כותרת<input name="title" maxlength="80" value="${esc(t.title)}" required></label><label>איפה (לא חובה)<input name="place" maxlength="80" value="${esc(t.place || '')}"></label><label>פירוט (לא חובה)<textarea name="note" rows="3" maxlength="400" style="width:100%;font:inherit">${esc(t.note || '')}</textarea></label>${itemF(t)}
      ${whoF(t)}${locF(t)}${(!t.req || t.reqp && isInst(t.reqp)) && projs().length ? `<label>פרויקט (לא חובה)<select name="proj">${pOpts(t.proj, '<option value="">ללא</option>')}</select></label>` : ''}<label>להשלים עד (לא חובה)<input type="date" name="due" value="${t.due ? ymd(t.due) : ''}"></label>${sbm('שמירה')}</form>`; },
    addmny: v => mnyForm(v.split('|')[0], '', { k: v.split('|')[1] }), edmny: v => { const [q, id] = v.split('|'); return mnyForm(q, id, (pm(q).items || {})[id] || {}); },
    bill: q => `<form data-f="bill" data-v="${q}"><h1 style="margin-bottom:12px">כמה הלקוח משלם לשעה ב${esc(pName(q))}?</h1><label>שקלים לשעת עבודה של עובד<input name="sum" type="number" inputmode="decimal" min="0" step="any" value="${pm(q).bill || ''}"></label><p class="mut">אם המחיר סגור מראש, משאירים ריק ורושמים את התשלומים ב״הוספת הכנסה״.</p>${sbm('שמירה')}</form>`,
    rates: () => `<form data-f="rates"><h1>עלות לשעה לעובדים</h1><p class="mut" style="margin:6px 0 12px">כמה עולה לך שעת עבודה של כל עובד, בשקלים. רק אתה רואה את זה. שינוי משפיע גם על חישוב השעות שכבר נרשמו.</p>${actives().map(e => `<label>${esc(e.name)}<input name="rate" data-u="${e.u}" type="number" inputmode="decimal" min="0" step="any" value="${rate(e.u) || ''}"></label>`).join('') || '<p>עוד אין עובדים.</p>'}${sbm('שמירה')}</form>`,
    taskdel: id => { const t = D.tasks[id] || {}, rq = Object.keys(backToInbox(id)).length > 0; return `<h1>למחוק את המשימה?</h1><p><b>${esc(t.title || '')}</b><br>היא תימחק גם אצל העובדים, עם המטלות והציוד שלה.${rq ? '<br>היא הגיעה מפנייה. אפשר למחוק גם את הפנייה, או להחזיר אותה לרשימת הפניות החדשות.' : ''}</p><div class="err" role="alert"></div><div class="act">${btn('taskdelok', rq ? 'מחיקה לגמרי' : 'מחיקה', 'btn', id)}${cancel}</div>${rq ? btn('taskback', 'החזרה לפניות החדשות', 'link full', id) : ''}`; },
    rdel: v => `<h1>למחוק את הפנייה?</h1><p><b>${esc((req(v) || {}).title || '')}</b><br>היא תימחק גם אצל מי ששלח אותה.</p><div class="err" role="alert"></div><div class="act">${btn('rdelok', 'מחיקה', 'btn', v)}${cancel}</div>`,
    delmany: p => { const q = p === 'all' ? { nw: inbox(), open: taskList().filter(t => !tDone(t)), done: taskList().filter(tDone) } : tasksOf(p), sec = (h, L, f) => L.length ? `<fieldset><legend>${h}</legend><div class="cks">${L.map(f).join('')}</div></fieldset>` : '', tk = t => `<label><input type="checkbox" name="del" value="t|${t.id}"> <span>${esc(t.title)}${p === 'all' && t.projName ? ` <small>${esc(t.projName)}</small>` : ''}</span></label>`;
      return `<form data-f="delmany"><h1>מחיקת משימות</h1><p class="mut" style="margin:6px 0 12px">מסמנים מה למחוק. המחיקה היא גם אצל העובדים, ואי אפשר לשחזר.</p>${btn('delall', 'סימון הכול', 'sec full')}<div style="height:10px"></div>${sec('בוצעו', q.done, tk)}${sec('פתוחות', q.open, tk)}${sec('פניות חדשות', q.nw, x => `<label><input type="checkbox" name="del" value="r|${x.p}|${x.id}"> <span>${esc(x.title)} <small>${esc(pName(x.p))}</small></span></label>`)}<div class="err" role="alert"></div><div class="act"><button class="btn" data-n>מחיקת המסומנות</button>${cancel}</div></form>`; },
    logout: () => ses.role === 'proj' ? `<h1>לצאת מהאפליקציה?</h1><p>כדי לחזור צריך את הקישור או את הקוד.</p><div class="act">${btn('logoutok', 'יציאה')}${cancel}</div>` : `<h1>להתנתק מהטאבלט?</h1><p>לא יתקבלו כאן התראות עד שתתחברו שוב.</p><div class="act">${btn('logoutok', 'התנתקות')}${cancel}</div>`
  };
  function draw() {
    if (S.dlg && root.querySelector('.dlg')) { S.stale = true; return; } // לא מוחקים הקלדה באמצע
    const f = root.contains(document.activeElement) && document.activeElement.matches('input,select'); if (f && (S.scr !== 'main' || S.tab === 'sett' || document.activeElement.name === 'q')) return;
    if (f && document.activeElement.dataset.draft) { // באמצע כתיבה מעדכנים רק את הרשימות סביב
      const t = document.createElement('div'); t.innerHTML = V[S.scr](); let ok = true; root.querySelectorAll('[data-live]').forEach(e => { const n = t.querySelector(`[data-live="${e.dataset.live}"]`); if (n) { if (e.innerHTML !== n.innerHTML) e.innerHTML = n.innerHTML; } else ok = false; }); if (ok) { down(); markSeen(); return; }
    }
    paint();
  }
  function paint() { S.stale = false; root.classList.toggle('mgr', S.scr === 'main' && !!ses && ses.role === 'mgr'); root.classList.toggle('in', S.scr === 'main'); root.innerHTML = V[S.scr]() + (S.dlg ? `<div class="ov"><div class="dlg" role="dialog" aria-modal="true">${DL[S.dlg[0]](S.dlg[1])}</div></div>` : ''); filterPl(); down(); markSeen(); }
  let dk = ''; function down() { const h = root.querySelector('.mini'); if (h) h.scrollTop = h.scrollHeight; const m = root.querySelector('.msgs:not(.mini)'); if (!m) { dk = ''; return; } const k = S.room + m.children.length + (m.lastElementChild || {}).textContent; if (k !== dk) { dk = k; window.scrollTo(0, document.body.scrollHeight); } }
  const seen = q => { const e = ses.role === 'emp' && S.tab === 'today' && root.querySelector(q); if (!e) return false; const b = e.getBoundingClientRect(); return b.top < innerHeight - 120 && b.bottom > 120; }; // נחשב כנקרא רק כשהוא על המסך
  let sT = 0; addEventListener('scroll', () => { clearTimeout(sT); sT = setTimeout(later, 100); }, { passive: true });
  let lT = 0; const later = () => { clearTimeout(lT); lT = setTimeout(() => { if (ses && ses.role === 'emp' && Object.keys(D.inbox).length) { const n = Object.keys(D.inbox).length; readBox(true); if (Object.keys(D.inbox).length !== n) draw(); } }, 6000); };
  let clr = false; function readBox(long) { // מה שמוצג על המסך כבר לא חדש
    if (!ses || !ses.role || ses.role === 'proj' || S.noCh || S.scr !== 'main' || document.hidden || S.dlg || clr) return;
    const L = box(x => (x.k === 's' && (S.tab === 'sup' || long && seen('.hs'))) || (x.k === 'g' && long && seen('.hc')) || (x.k === 't' && (long && seen('.c2') || ses.role === 'mgr' && S.tab === 'tasks')) || (S.tab === 'chat' && S.room && !S.rl && (x.k === 'g' ? S.room === 'g' : x.k === 'd' && x.by === S.room)) || (S.tab === 'chat' && S.rl && x.k === 's' && x.by === S.room) || now() - x.at > 7 * 24 * HR); if (!L.length) return;
    clr = true; L.forEach(([k]) => delete D.inbox[k]); save(); db('PATCH', '', Object.fromEntries(L.map(([k]) => [`inbox/${ses.uid}/${k}`, null]))).catch(() => { }).finally(() => { clr = false; });
  }
  function markSeen() { readBox(); if (ses && ses.role === 'emp' && S.tab === 'today') later(); // משימה שהוצגה לעובד על המסך נחשבת כנקראה
    if (!ses || ses.role !== 'emp' || S.scr !== 'main' || S.tab !== 'today' || document.hidden || S.dlg) return;
    const p = {}; for (const t of myTasks()) if (!tst(ses.uid, t.id).seen) p[`taskState/${ses.uid}/${t.id}/seen`] = SV;
    if (Object.keys(p).length) push('משימה נקראה', p, [Object.keys(p)[0], null]);
  }
  const open = (k, v) => { S.dlg = [k, v]; paint(); const i = root.querySelector('.dlg input[name=name]'); if (i) i.focus(); }, close = () => { S.dlg = null; if (ses && ses.role === 'emp') S.emp = null; paint(); };
  let tt; function toast(t) { let e = root.querySelector('.toast'); if (e) e.remove(); e = document.createElement('div'); e.className = 'toast'; e.setAttribute('role', 'status'); e.textContent = t; root.appendChild(e); clearTimeout(tt); tt = setTimeout(() => e.remove(), 4000); }
  async function mw(p, msg) { try { await db('PATCH', '', p); S.dlg = null; if (rl) await rl.catch(() => { }); await refresh(); /* טעינה שהתחילה לפני השמירה מחזירה נתונים ישנים */ paint(); if (msg) toast(msg); return true; } catch (e) { const x = root.querySelector('.dlg .err'); if (x) x.textContent = MSG[e.message] || MSG.srv; else toast(MSG[e.message] || MSG.srv); return false; } }
  const base = s => `shifts/${s.m}/${s.u}/${s.id}`, ev = (type, t, title) => ({ [`events/${uidKey()}`]: { uid: ses.uid, type, t, at: SV, ...(title ? { title } : {}) } });
  const reqDone = (id, v) => { const t = D.tasks[id] || {}; return t.req ? { [`requests/${rp(t)}/${t.req}/done`]: v } : {}; };
  const span = (a, b) => { const r = []; for (let t = at(a, '12:00'); ymd(t) <= b && r.length < 62; t += 24 * HR) r.push(ymd(t)); return r; };

  // משבץ עובד לפרויקט מזמן מסוים, ומבטל שיבוצים מאוחרים ממנו
  const assign = (u, p, t) => ({ ...Object.fromEntries(asgOf(u).filter(a => a.t >= t).map(a => [`assign/${u}/${a.k}`, null])), [`assign/${u}/${uidKey()}`]: { p, t, d: cfg().asgDay ? 1 : 0 }, [`employees/${u}/projDay`]: p ? cfg().asgDay ? ymd(now()) : 0 : null, [`employees/${u}/proj`]: p || null, [`employees/${u}/projName`]: p ? pName(p) : null });
  const backToInbox = id => { const t = D.tasks[id] || {}, b = `requests/${rp(t)}/${t.req}/`, q = t.req && (D.reqs[rp(t)] || {})[t.req]; return q && !q.done ? { [b + 'status']: 'new', [b + 'task']: null, [b + 'checks']: null } : {}; };
  // whole: גם הפנייה שממנה נוצרה המשימה נמחקת. אחרת היא חוזרת לרשימת החדשות
  const delTask = (v, whole) => { const t = D.tasks[v] || {}, open = Object.keys(backToInbox(v)).length > 0; return { [`tasks/${v}`]: null, ...(S.noPl ? {} : { [`checks/${v}`]: null }), ...Object.fromEntries(Object.entries(D.sup).filter(([, x]) => x.task === v).map(([k]) => [`supplies/${k}`, null])), ...(!open ? {} : whole ? { [`requests/${rp(t)}/${t.req}`]: null } : backToInbox(v)), ...Object.fromEntries(Object.keys(D.emps).map(u => [`taskState/${u}/${v}`, null])) }; };
  const asgNow = (u, p, day) => { const d0 = at(ymd(now()), '00:00'); return assign(u, p, day || (!projAt(u, d0) && !asgOf(u).some(a => a.t >= d0)) ? d0 : now()); };
  // שיגור עובד לפרויקט: שיבוץ, והודעה לטלפון שלו
  const send1 = (u, p, day) => ({ ...asgNow(u, p, day), ...note([u], 't', 'היום אתה ב' + pName(p), placeOf(p) ? 'המיקום: ' + placeOf(p).name : '') });
  // הסרה מפרויקט: אם העובד עוד לא נכנס היום, כאילו לא שובץ. אחרת השעות עד עכשיו נשארות בפרויקט
  const unasg = u => { const d0 = at(ymd(now()), '00:00'); return assign(u, '', recent(u).some(s => s.in >= d0 || isOpen(s)) ? now() : d0); };
  const lastDay = () => { for (let i = 1; i <= 8; i++) { const d = ymd(at(ymd(now()), '12:00') - i * 24 * HR), M = actives().map(e => { const e1 = at(d, '23:59'), L = asgOf(e.u).filter(a => a.p && ymd(a.t) === d); return [e.u, projAt(e.u, e1) || (L[L.length - 1] || {}).p]; }).filter(([, p]) => p && (D.projs[p] || {}).active); if (M.length) return { d, M: M.filter(([u]) => !projAt(u, now())) }; } return null; };
  const asgTask = (f, w, p) => !f.asgn || !f.asgn.checked || !p || isInst(p) || w.scope === 'all' ? {} : Object.assign({}, ...(w.who ? Object.keys(w.who) : [w.scope]).filter(u => projAt(u, now()) !== main(p)).map(u => send1(u, main(p))));
  const readItems = (f, old) => { const R = {}; let n = 0; f.querySelectorAll('[name=item]').forEach(i => { const t = i.value.trim(), k = i.dataset.k; if (t) R[k || uidKey()] = { t, n: n++, ...(k && ((old || {})[k] || {}).r ? { r: true } : {}) }; }); return n ? R : null; };
  function whoOf(f) { const x = f.querySelector('.err'); if (f.all.checked) return { scope: 'all' }; const w = [...f.querySelectorAll('[name=who]:checked')].map(i => i.value); if (!w.length) { x.textContent = 'סמנו למי המשימה.'; return null; } return w.length === 1 ? { scope: w[0] } : { scope: 'some', who: Object.fromEntries(w.map(u => [u, true])) }; }
  // שם חדש לפרויקט או לאחראי מתעדכן אצל העובדים, במשימות ואצל האחראים שתחתיו
  function renamed(p, n) {
    const P = {}, pr = D.projs[p] || {}, full = (pr.parent ? pName(pr.parent) + ', ' : '') + n, K = subs(p, true);
    for (const [u, e] of Object.entries(D.emps)) if (e.proj === p) P[`employees/${u}/projName`] = n;
    for (const t of taskList()) { if (t.srcName && t.reqp === p) P[`tasks/${t.id}/srcName`] = full; else if (t.srcName && K.some(x => x.id === t.reqp)) P[`tasks/${t.id}/srcName`] = n + ', ' + K.find(x => x.id === t.reqp).name; if (t.proj === p) P[`tasks/${t.id}/projName`] = full; const k = K.find(x => x.id === t.proj); if (k) P[`tasks/${t.id}/projName`] = n + ', ' + k.name; }
    for (const k of K) P[`projects/${k.id}/title`] = n;
    return P;
  }
  const span6 = () => { const M = [], end = addM(ym(now()), 4); for (let m = '2026-06'; m <= end; m = addM(m, 1)) M.push(m); return M; };
  const drop = async (c, u) => { const r = c ? await signIn(norm(c)) : { s: 0 }; if (r.s === 200 && r.b.localId === u) await auth('delete', { idToken: r.b.idToken }); }; // סוגר את הכניסה הישנה
  // שינוי קוד של פרויקט: כל מה ששייך לפרויקט עובר למזהה החדש
  async function moveProj(p, w, name) {
    const P = renamed(p, name), full = (D.projs[p].parent ? pName(D.projs[p].parent) + ', ' : '') + name, [pj, rq, ag, tk, em] = await Promise.all(['projects/' + p, 'requests/' + p, 'assign', 'tasks', 'employees'].map(k => db('GET', k)));
    P[`projects/${w}`] = pj; P[`projects/${p}`] = null; P[`codes/${p}`] = null; if (rq) { P[`requests/${w}`] = rq; P[`requests/${p}`] = null; }
    for (const u in ag || {}) for (const k in ag[u]) if (ag[u][k].p === p) P[`assign/${u}/${k}/p`] = w;
    for (const id in tk || {}) if (tk[id].reqp === p) P[`tasks/${id}/reqp`] = w;
    if (((D.money || {}).proj || {})[p]) { P[`money/proj/${w}`] = D.money.proj[p]; P[`money/proj/${p}`] = null; }
    for (const id in tk || {}) if (tk[id].proj === p) { P[`tasks/${id}/proj`] = w; P[`tasks/${id}/projName`] = full; }
    for (const [k, x] of Object.entries(D.sup)) if (x.proj === p) P[`supplies/${k}/proj`] = w;
    for (const x of places()) if ((x.projs || {})[p]) { P[`places/${x.id}/projs/${p}`] = null; P[`places/${x.id}/projs/${w}`] = true; }
    for (const k of subs(p, true)) P[`projects/${k.id}/parent`] = w;
    for (const u in em || {}) if (em[u].proj === p) { P[`employees/${u}/proj`] = w; P[`employees/${u}/projName`] = name; }
    await Promise.all(span6().map(async m => { const s = await db('GET', 'shifts/' + m); for (const u in s || {}) for (const k in s[u]) if (s[u][k].proj === p) P[`shifts/${m}/${u}/${k}/proj`] = w; }));
    return P;
  }
  // מחיקת פרויקט עם האחראים והמשימות שלו. שעות העובדים נשארות ועוברות ל״ללא פרויקט״
  async function delProj(p) {
    const K = new Set([p, ...subs(p, true).map(k => k.id)]), P = {}, [ag, tk, em, ts] = await Promise.all(['assign', 'tasks', 'employees', 'taskState'].map(k => db('GET', k)));
    if (((D.money || {}).proj || {})[p]) P[`money/proj/${p}`] = null;
    for (const [k, x] of Object.entries(D.sup)) if (K.has(x.proj) || (x.task && K.has((D.tasks[x.task] || {}).proj))) P[`supplies/${k}`] = null;
    for (const k of K) P[`projects/${k}`] = P[`codes/${k}`] = P[`requests/${k}`] = null;
    for (const x of places()) for (const k in x.projs || {}) if (K.has(k)) P[`places/${x.id}/projs/${k}`] = null;
    for (const id in tk || {}) if (!K.has(tk[id].proj)) { if (K.has(tk[id].reqp)) P[`tasks/${id}/req`] = P[`tasks/${id}/reqp`] = null; } else { P[`tasks/${id}`] = null; if (!S.noPl) P[`checks/${id}`] = null; if (tk[id].reqp && !K.has(tk[id].reqp)) Object.assign(P, backToInbox(id)); for (const u in ts || {}) if (ts[u][id]) P[`taskState/${u}/${id}`] = null; }
    for (const u in ag || {}) for (const k in ag[u]) if (K.has(ag[u][k].p)) P[`assign/${u}/${k}/p`] = '';
    for (const u in em || {}) if (K.has(em[u].proj)) P[`employees/${u}/proj`] = P[`employees/${u}/projName`] = null;
    await Promise.all(span6().map(async m => { const s = await db('GET', 'shifts/' + m); for (const u in s || {}) for (const k in s[u]) if (K.has(s[u][k].proj)) P[`shifts/${m}/${u}/${k}/proj`] = '-'; }));
    return P;
  }
  // שומר קוד חדש לעובד או לפרויקט. מחזיר את המזהה העדכני, או null אם לא נשמר
  async function setCode(f, u, x) {
    const pj = D.projs[u], old = D.codes[u] || '', er = f.querySelector('.err'), bs = f.querySelectorAll('button'); if (!x && norm(f.pw.value) === norm(old)) return u;
    bs.forEach(b => { b.disabled = true; }); er.textContent = 'שומר…'; const dl = S.dlg;
    try { const [w, c] = await login(f.pw.value), P = pj ? await moveProj(u, w, (x || pj).name) : await moveEmp(u, w); Object.assign(P[`${pj ? 'projects' : 'employees'}/${w}`], x || {}); P[`codes/${w}`] = c;
      if (await mw(P)) { drop(old, u); if (S.emp === u) S.emp = w; open(pj ? 'plink' : 'code', w); return w; } S.dlg = dl;
    } catch (e) { er.textContent = MSG[e.message] || (e.say ? e.message : MSG.srv); }
    bs.forEach(b => { b.disabled = false; }); return null;
  }
  const say = t => Object.assign(E(t), { say: true });
  // חשבון כניסה לעובד לפי מספר טלפון או סיסמה. מחזיר [מזהה, סיסמה]
  async function login(v) {
    const c = norm(v); if (c.length < 6) throw say('צריך לפחות 6 אותיות או ספרות.');
    let r = await auth('signUp', cred(c)); if (r.s === 400 && /EMAIL_EXISTS/.test(((r.b || {}).error || {}).message)) r = await auth('signInWithPassword', cred(c));
    if (r.s !== 200) throw r.s ? say('אי אפשר להשתמש בקוד הזה. נסו אחר. (' + String(((r.b || {}).error || {}).message || r.s).slice(0, 40) + ')') : E('net');
    const u = r.b.localId, e = D.emps[u]; if (e) throw say(e.active ? `המספר הזה כבר שייך ל${e.name}.` : `המספר הזה שייך ל${e.name}, שהוסר. אפשר להחזיר אותו ברשימת ״עובדים שהוסרו״.`); if (D.projs[u]) throw say(`הקוד הזה כבר שייך לפרויקט ${pName(u)}.`);
    return [u, /^\d+$/.test(c) ? c : String(v).trim()];
  }
  // שינוי סיסמה פותח חשבון כניסה חדש, וכל הנתונים של העובד עוברים אליו בבת אחת
  async function moveEmp(u, w) {
    const M = span6(), P = {};
    const mv = (p, v) => { if (v) { P[p(w)] = v; P[p(u)] = null; } };
    await Promise.all(M.flatMap(m => ['shifts', 'absences'].map(async k => mv(q => `${k}/${m}/${q}`, await db('GET', `${k}/${m}/${u}`)))));
    const [e, ts, ag, tk] = await Promise.all([db('GET', 'employees/' + u), db('GET', 'taskState'), opt('assign'), db('GET', 'tasks')]);
    P[`employees/${w}`] = e; P[`employees/${u}`] = null; P[`codes/${u}`] = null; mv(q => `taskState/${q}`, (ts || {})[u]); mv(q => `assign/${q}`, (ag || {})[u]);
    for (const x of places()) if (x.by === u) P[`places/${x.id}/by`] = w;
    for (const [k, x] of Object.entries(D.sup)) { if (x.to === u) P[`supplies/${k}/to`] = w; if (x.by === u) P[`supplies/${k}/by`] = w; }
    if (D.trips[u]) P[`trips/${u}`] = null;
    if (rate(u)) { P[`money/emp/${w}`] = rate(u); P[`money/emp/${u}`] = null; }
    for (const t in D.checks) for (const k in D.checks[t]) if (D.checks[t][k].by === u) P[`checks/${t}/${k}/by`] = w;
    for (const [id, t] of Object.entries(tk || {})) { if (t.scope === u) P[`tasks/${id}/scope`] = w; if ((t.who || {})[u]) { P[`tasks/${id}/who/${u}`] = null; P[`tasks/${id}/who/${w}`] = true; } }
    return P;
  }
  async function newCode() { const c = rnd(12), r = await auth('signUp', { email: c.slice(0, 6).toLowerCase() + '@clock.example.com', password: c, returnSecureToken: true }); if (r.s !== 200) throw E(r.s ? 'srv' : 'net'); return [r.b.localId, c.replace(/(.{4})(?=.)/g, '$1-')]; }
  const setProjLoc = (p, id) => ({ ...Object.fromEntries(places().filter(x => (x.projs || {})[p] && x.id !== id).map(x => [`places/${x.id}/projs/${p}`, null])), ...(id ? { [`places/${id}/projs/${p}`]: true } : {}) }); // לכל פרויקט מיקום אחד
  let lastPunch = 0;
  const A = {
    go: v => { S.scr = v; S.err = ''; paint(); }, tab: v => { S.tab = v; S.emp = null; S.pj = null; S.tp = null; S.form = null; S.room = null; S.rl = ''; if (v === 'hours') S.month = ym(now()); if (v === 'sup') { S.sctx = ''; S.sto = ''; } paint(); window.scrollTo(0, 0); }, close, okfail: () => { S.fail = ''; paint(); },
    back: () => { S.emp = null; S.pj = null; S.tp = null; paint(); }, oploc: v => { S.tab = 'tasks'; S.pj = null; S.tp = v; S.tpl = true; paint(); window.scrollTo(0, 0); }, opentp: v => { S.tab = 'tasks'; S.pj = null; S.tpl = false; S.tp = v; paint(); window.scrollTo(0, 0); }, openemp: v => { if (S.tab !== 'report') S.month = ym(now()); S.tab = 'report'; S.emp = v; paint(); window.scrollTo(0, 0); },
    mon: v => { S.month = addM(S.month, +v); paint(); loadMonth(S.month).then(() => { S.online = true; draw(); }, () => { S.online = false; draw(); }); },
    by: v => { S.by = v; S.pj = null; paint(); if (v === 'proj') loadAll(); }, openpj: v => { S.pj = v; paint(); window.scrollTo(0, 0); loadAll(); },
    goal: v => { const x = D.inbox[v]; if (!x) return paint(); const same = box(y => y.k === x.k && (x.k === 'g' || x.k === 's' || y.by === x.by) && x.k !== 't').map(([k]) => k); clearBox([...new Set([v, ...same])]); goTo(x.k, x.by); }, readall: () => { clearBox(Object.keys(D.inbox)); paint(); },
    toroom: v => { A.tab('chat'); A.room(v); },
    room: v => { S.room = v; S.rl = ''; dk = ''; paint(); window.scrollTo(0, document.body.scrollHeight); getMsgs(v).then(draw, () => toast(MSG.net)); }, rooms: () => { S.room = null; S.rl = ''; paint(); }, rl: v => { S.rl = v; paint(); },
    supt: v => { S.tab = 'sup'; S.tp = null; S.pj = null; S.sctx = v; S.sto = ''; paint(); window.scrollTo(0, 0); }, opsup: v => { S.tab = 'tasks'; S.pj = null; S.tp = v; S.tpl = 'sup'; paint(); window.scrollTo(0, 0); },
    supchk: async v => { const [id, x] = v.split('|'), o = D.sup[id]; if (!o) return; const s = o.s === x ? null : x, was = { ...o }; D.sup[id] = { ...o, s, sby: ses.uid, sn: myName(), sat: now() }; paint();
      try { await db('PATCH', '', { ...Object.fromEntries(Object.entries({ s, sby: s && ses.uid, sn: s && myName(), sat: s && SV }).map(([k, w]) => [`supplies/${id}/${k}`, w])), ...(s === 'x' ? note([o.by], 's', `${myName()}: אין ${o.t}`, o.k === 'store' ? 'לא נמצא במחסן' : o.k === 'buy' ? 'לא נקנה' : o.k === 'low' ? 'לא הושג' : 'לא נעשה') : {}) }); } catch (e) { D.sup[id] = was; paint(); toast(MSG[e.message] || MSG.srv); } },
    supdel: async v => { const o = D.sup[v]; delete D.sup[v]; paint(); try { await db('PATCH', '', { [`supplies/${v}`]: null }); } catch (e) { D.sup[v] = o; paint(); toast(MSG[e.message] || MSG.srv); } },
    supwa: () => { const L = supList().filter(x => supFit(x, S.cur) && x.s !== 'v'); wa(['buy', 'store', 'low', 'todo'].map(k => [k, L.filter(x => x.k === k)]).filter(([, R]) => R.length).map(([k, R]) => `*${KN[k]}*\n` + R.map(x => '- ' + x.t).join('\n')).join('\n\n')); },
    trip: v => mw({ [`trips/${ses.uid}`]: { k: v, at: SV }, ...note(all(), 's', `${myName()} הולך ${v === 'store' ? 'למחסן' : 'לקניות'}`, 'צריך משהו? כותבים ברשימת הציוד.') }, 'כולם קיבלו הודעה'), tripend: () => mw({ [`trips/${ses.uid}`]: null }),
    tochat: () => { A.tab('chat'); A.room('g'); }, gorep: () => { S.month = ym(now()); S.tab = 'report'; S.by = 'proj'; S.pj = null; S.emp = null; paint(); window.scrollTo(0, 0); },
    send: async v => { S.sv = v; S.sm = S.month; S.sf = S.sf || 'img'; S.sdet = S.sdet || false; open('send'); preview(); }, sendnow: () => { S.month = ym(now()); A.send('a|'); },
    sfmt: v => { S.sf = v; paint(); preview(); }, sendto: v => sendTo(v),
    pk: v => { S.pk = v; paint(); }, gomoney: v => { S.tp = null; S.month = ym(now()); S.tab = 'report'; S.by = 'proj'; S.emp = null; A.openpj(v); },
    addmny: v => open('addmny', v), edmny: v => open('edmny', v), bill: v => open('bill', v), rates: () => open('rates'), delmny: v => { const [q, id] = v.split('|'); return mw({ [`money/proj/${q}/items/${id}`]: null }, 'נמחק'); },
    itadd: () => { const b = root.querySelector('[data-items]'); b.insertAdjacentHTML('beforeend', itRow('', '')); b.lastElementChild.querySelector('input').focus(); },
    itdel: (v, b) => { const x = b.closest('[data-items]'); b.closest('.itr').remove(); if (!x.children.length) x.innerHTML = itRow('', ''); },
    chk: v => { const [id, k, x] = v.split('|'), t = { id, ...D.tasks[id] }, c = chk(t, k), s = c.s === x ? null : x, was = allV(t), all = itemsOf(t).every(i => (i.k === k ? s : chk(t, i.k).s) === 'v');
      const P = { [`checks/${id}/${k}`]: s ? { s, by: ses.uid, at: SV } : null, ...(t.req && ((t.items || {})[k] || {}).r ? { [`requests/${rp(t)}/${t.req}/checks/${k}`]: s } : {}), ...(was !== all ? reqDone(id, all ? SV : null) : {}) };
      if (ses.role === 'emp') return push('סימון מטלה', { ...P, ...(all && !was && t.req ? ev('done', now(), String(t.title).slice(0, 80)) : {}) }, [`checks/${id}/${k}/s`, s]);
      const o = D.checks[id] = { ...D.checks[id] }; if (s) o[k] = { s, by: ses.uid }; else delete o[k]; paint(); return mw(P); },
    addpl: () => open('place', ''), pledit: v => open('place', v), pldel: v => open('pldel', v), link: v => open('link', v), placek: v => open('placek', v),
    pldelok: v => mw({ [`places/${v}`]: null, ...(ses.role === 'mgr' ? Object.fromEntries(taskList().filter(t => t.loc === v).map(t => [`tasks/${t.id}/loc`, null])) : {}) }, 'המיקום נמחק'),
    sendpl: v => { const x = D.places[v]; if (x) wa(plText(x)); }, sharepl: v => { const x = D.places[v]; if (x) N.share(plText(x)); }, sendmany: () => open('sendmany'),
    sendother: () => { const L = pickedPl(); if (L.length) { N.share(L.map(plText).join('\n\n')); close(); } },
    geo: async () => { const g = root.querySelector('[data-geo]'), f = root.querySelector('[data-f=place]'); g.textContent = 'מאתר מיקום…';
      try { const l = await (window.__geo || realGeo)(0); if (!root.contains(f)) return; f.where.value = l.lat.toFixed(6) + ', ' + l.lng.toFixed(6); g.textContent = l.acc > 60 ? `נמצא, אבל בדיוק של ${l.acc} מטר בלבד. כדאי לצאת לשטח פתוח ולנסות שוב.` : 'המיקום נקלט. לוחצים ״שמירה״.'; } catch (e) { g.textContent = 'לא הצלחנו לאתר. צריך לאשר גישה למיקום בטלפון, או לכתוב כתובת.'; } },
    newreq: () => open('newreq'), reqdel: v => open('reqdel', v), give: v => open('give', v), reqno: v => open('reqno', v),
    reqdelok: v => { S.dlg = null; paint(); const p = `requests/${ses.uid}/${v}`; push('ביטול משימה', { [p]: null }, [p, null]); toast('המשימה בוטלה'); },
    addsub: v => open('addsub', v), addproj: v => S.rules ? toast('קודם צריך לעדכן את הכללים במאגר הנתונים.') : open('addproj', v), projedit: v => open('projedit', v), projoff: v => open('projoff', v), projdel: v => { open('projdel', v); if (!allLoaded()) loadAll().then(() => { if (S.dlg && S.dlg[0] === 'projdel' && S.dlg[1] === v) paint(); }); },
    projdelok: async v => { const x = root.querySelector('.dlg .err'), B = root.querySelectorAll('.dlg button'); x.textContent = 'מוחק…'; B.forEach(b => { b.disabled = true; });
      try { const L = [v, ...subs(v, true).map(k => k.id)].map(k => [D.codes[k], k]), P = await delProj(v); if (await mw(P, 'נמחק')) { L.forEach(([c, k]) => drop(c, k).catch(() => { })); return; } } catch (e) { x.textContent = MSG[e.message] || MSG.srv; } B.forEach(b => { b.disabled = false; }); }, plink: v => open('plink', v), asg: v => open('asg', v), place: v => open('place', v),
    unasg: u => mw(unasg(u), `${D.emps[u].name} ירד מהפרויקט`), placeok: v => { const [u, p] = v.split('|'); return projAt(u, now()) === p ? close() : mw(send1(u, p), `${D.emps[u].name} שובץ ל${pName(p)}`); },
    again: () => { const y = lastDay(); if (y && y.M.length) return mw(Object.assign({}, ...y.M.map(([u, p]) => send1(u, p))), y.M.length === 1 ? 'עובד אחד שובץ' : `${y.M.length} עובדים שובצו`); },
    projback: v => mw({ [`projects/${v}/active`]: true, [`projects/${v}/byp`]: null, ...Object.assign({}, ...subs(v, true).filter(x => x.byp).map(x => ({ [`projects/${x.id}/active`]: true, [`projects/${x.id}/byp`]: null }))) }, D.projs[v].parent ? 'הוחזר' : 'הפרויקט נפתח מחדש'),
    projoffok: v => mw({ [`projects/${v}/active`]: false, ...Object.assign({}, ...subs(v).map(x => ({ [`projects/${x.id}/active`]: false, [`projects/${x.id}/byp`]: true }))), ...Object.assign({}, ...actives().filter(e => projAt(e.u, now()) === v).map(e => assign(e.u, '', now()))) }, D.projs[v].parent ? 'הוסר' : 'הפרויקט נסגר'),
    sharep: v => N.share(`שלום${isInst(v) ? (D.projs[v].parent ? ' ' + D.projs[v].name : '') : D.projs[v].contact ? ' ' + D.projs[v].contact : ''}, זו האפליקציה לשליחת ${isInst(v) ? 'תקלות ותלונות' : 'הערות ומשימות'} לאביחי פילו עבור ${pName(v)}:\n${C.projUrl}#${encodeURIComponent(D.codes[v].replace(/\s+/g, '-'))}\nפותחים את הקישור, מוסיפים למסך הבית, ושולחים בכפתור ״${isInst(v) ? 'דיווח על תקלה או תלונה' : 'משימה חדשה'}״.\nאם מתבקש קוד: ${D.codes[v]}`),
    xlsp: () => loadAll().then(() => N.save(`שעות לפי פרויקט ${S.month}.xlsx`, window.makeXlsx(projReport()))),
    in: async () => { if (openOf(ses.uid) || now() - lastPunch < 2000) return; const loc = await needLoc(); if (loc === false) return; if (openOf(ses.uid) || now() - lastPunch < 2000) return; const t = lastPunch = now(), p = `shifts/${ym(t)}/${ses.uid}/${uidKey()}`; push('כניסה', { [p]: { in: t, inSent: SV, ...(loc ? { inLoc: loc } : {}) }, ...ev('in', t) }, [p + '/in', t]); toast('נרשמה כניסה ב־' + hm(t)); },
    askout: () => { if (now() - lastPunch > 2000) open('out'); },
    out: async () => { const s = openOf(ses.uid); S.dlg = null; paint(); if (!s) return; const loc = await needLoc(); if (loc === false) return; const t = lastPunch = now(), p = base(s); push('יציאה', { [p + '/out']: t, [p + '/outSent']: SV, ...(loc ? { [p + '/outLoc']: loc } : {}), [p + '/brkStart']: null, [p + '/brkMs']: brk(s), ...ev('out', t) }, [p + '/out', t]); toast('נרשמה יציאה ב־' + hm(t)); },
    brk: () => { const s = openOf(ses.uid), t = now(); if (s) push('הפסקה', { [base(s) + '/brkStart']: t }, [base(s) + '/brkStart', t]); },
    brkend: () => { const s = openOf(ses.uid); if (s) { const b = brk(s); push('סיום הפסקה', { [base(s) + '/brkStart']: null, [base(s) + '/brkMs']: b }, [base(s) + '/brkMs', b]); } },
    abs: () => open('abs'), absadd: () => open('abs'), absdel: v => open('absdel', v), absedit: v => open('absedit', v),
    absdelok: v => { S.dlg = null; paint(); const p = `absences/${v.slice(0, 7)}/${ses.uid}/${v}`; push('ביטול דיווח', { [p]: null }, [p, null]); },
    absok: v => { const [u, d] = v.split('|'); return mw({ [`absences/${d.slice(0, 7)}/${u}/${d}/status`]: 'approved' }, 'אושר'); },
    abstype: v => { const [u, d, t] = v.split('|'); return mw({ [`absences/${d.slice(0, 7)}/${u}/${d}/type`]: t }, 'עודכן'); },
    absno: v => { const [u, d] = v.split('|'); return mw({ [`absences/${d.slice(0, 7)}/${u}/${d}`]: null }, 'הוסר'); },
    edit: v => { if (ses.role === 'emp') S.emp = ses.uid; open('edit', v); }, add: () => { if (ses.role === 'emp') S.emp = ses.uid; open('edit', ''); },
    perm: v => open('perm', v), permopen: v => { const [u, h] = v.split('|'); return mw({ [`employees/${u}/editUntil`]: +h ? now() + h * HR : FAR }, 'ההרשאה נפתחה'); }, permclose: v => mw({ [`employees/${v}/editUntil`]: null }, 'ההרשאה נסגרה'),
    newtask: v => open('newtask', v), taskedit: v => open('taskedit', v), taskdel: v => open('taskdel', v),
    taskdelok: v => mw(delTask(v, true), 'המשימה נמחקה'), taskback: v => mw(delTask(v), 'המשימה חזרה לפניות החדשות'),
    rdel: v => open('rdel', v), rdelok: v => { const [p, id] = v.split('|'); return mw({ [`requests/${p}/${id}`]: null }, 'הפנייה נמחקה'); },
    delmany: v => open('delmany', v), delall: () => { const L = [...root.querySelectorAll('.dlg [name=del]')], on = !L.every(i => i.checked); L.forEach(i => { i.checked = on; }); },
    taskdone: v => push('משימה בוצעה', { [`taskState/${ses.uid}/${v}/done`]: SV, ...reqDone(v, SV), ...((D.tasks[v] || {}).req ? ev('done', now(), String(D.tasks[v].title).slice(0, 80)) : {}) }, [`taskState/${ses.uid}/${v}/done`, null]),
    taskundo: v => push('ביטול סימון', { [`taskState/${ses.uid}/${v}/done`]: null, ...reqDone(v, null) }, [`taskState/${ses.uid}/${v}/done`, null]), del: v => ses.role === 'mgr' && open('del', v), delok: v => mw({ [`shifts/${S.month}/${S.emp}/${v}`]: null }, 'המשמרת נמחקה'),
    addemp: () => open('addemp'), empedit: v => open('empedit', v), code: v => open('code', v), remove: v => open('remove', v),
    removeok: v => mw({ [`employees/${v}/active`]: false }, 'העובד הוסר'), restore: v => mw({ [`employees/${v}/active`]: true }, 'העובד הוחזר'),
    share: v => { const u = C.projUrl.replace('project/', ''); N.share(`היי ${D.emps[v].name}, זו אפליקציית שעון הנוכחות של אביחי פילו.\n\nלטלפון אנדרואיד, הורדה ישירה:\n${u}shaon-nochehut.apk\nפותחים את הקובץ שירד ולוחצים ״התקנה״.\n\nלאייפון, או אם ההורדה נחסמת באנדרואיד:\n${u}\nפותחים וממשיכים לפי ההוראות בדף (באייפון פותחים בספארי).\n\nבכניסה הראשונה כותבים:\n${D.codes[v]}`); },
    day: v => { v = +v; readSet(); const c = S.form; c.days = c.days.includes(v) ? c.days.filter(x => x !== v) : [...c.days, v].sort(); paint(); },
    xls: () => { N.save(`נוכחות ${S.month}.xlsx`, window.makeXlsx(report())); }, testn: () => N.testNotification(ses.role),
    wage: () => open('wage'),
    pair: async () => { S.dlg = ['paircode', '']; paint(); let c = null; try { c = await pairNew(); } catch (e) { } if (S.dlg && S.dlg[0] === 'paircode') { S.dlg = ['paircode', c || '-']; paint(); } },
    mydev: async () => { open('mydev', ''); try { const t = await token(), q = await auth('lookup', { idToken: t }), e = q.s === 200 && q.b.users && q.b.users[0].email; if (S.dlg && S.dlg[0] === 'mydev') { S.dlg = ['mydev', e || '-']; paint(); } } catch (e) { if (S.dlg && S.dlg[0] === 'mydev') { S.dlg = ['mydev', '-']; paint(); } } },
    devlink: () => N.share(`כניסת מנהל לשעון הנוכחות:\n${C.mgrUrl}`),
    devreset: async () => { const x = root.querySelector('.dlg .err'), q = await auth('sendOobCode', { requestType: 'PASSWORD_RESET', email: S.dlg[1] }); x.textContent = q.s === 200 ? 'נשלח לאימייל קישור לבחירת סיסמה חדשה. אם הוא לא מופיע, בודקים בדואר הזבל.' : MSG.net; },
    logout: () => open('logout'), logoutok: () => logout(),
    forgot: async () => { const e = root.querySelector('[name=email]').value.trim(); if (!e) { root.querySelector('[data-f=mlog] .err').textContent = 'קודם כתבו את האימייל.'; return; } const r = await auth('sendOobCode', { requestType: 'PASSWORD_RESET', email: e }); root.querySelector('[data-f=mlog] .err').textContent = r.s === 200 ? 'אם האימייל רשום, נשלח אליו קישור לאיפוס.' : MSG.net; }
  };
  function readSet() { const f = root.querySelector('[data-f=sett]'); Object.assign(S.form, { morning: f.morning.value, evening: f.evening.value, deduct: f.deduct.value === '1', needLoc: f.loc.value === '1', showHrs: f.hrs.value === '1', asgDay: f.asgd.value === '1' }); }
  const fe = t => { S.busy = false; S.err = t; paint(); };
  const F = {
    delmany: f => { const L = [...f.querySelectorAll('[name=del]:checked')].map(i => i.value.split('|')); if (!L.length) { f.querySelector('.err').textContent = 'לא סומנה אף משימה.'; return; }
      return mw(Object.assign({}, ...L.map(x => x[0] === 't' ? delTask(x[1], true) : { [`requests/${x[1]}/${x[2]}`]: null })), L.length === 1 ? 'נמחקה משימה אחת' : `נמחקו ${L.length} משימות`); },
    pair: async f => {
      const c = f.code.value.replace(/\D/g, ''), x = f.querySelector('.err'), B = f.querySelector('button'), bad = t => { ses = null; tok = null; x.textContent = t; B.disabled = false; };
      if (c.length !== 10) { x.textContent = 'בקוד יש 10 ספרות.'; return; } B.disabled = true; x.textContent = 'מתחבר…';
      const q = await auth('signInWithPassword', cred(c)); if (q.s !== 200) return bad(q.s ? 'הקוד לא נכון או שפג תוקפו. מקבלים קוד חדש בטאבלט.' : MSG.net);
      const u = q.b.localId, t = q.b.idToken, g = await tempGet(u, t), p = g.s === 200 && g.b && g.b.pair; if (!p) return bad(g.s ? 'הקוד עוד לא מוכן. מחכים רגע ומנסים שוב.' : MSG.net);
      if (now() - p.at > PAIR * 1.5) return bad('הקוד פג. מקבלים קוד חדש בטאבלט.');
      ses = { uid: p.uid, rt: p.rt, role: null }; tok = null; exp = 0;
      try { document.activeElement.blur(); await enter(); } catch (e) { return bad(MSG[e.message] || MSG.srv); }
      await tempDel(u, t); await auth('delete', { idToken: t });
    },
    wage: f => { store.set('wage', +f.sum.value || 0); close(); },
    sup: async f => { const k = f.dataset.v, t = f.t.value.trim(); if (!t) return; const P = supNew(k, t, S.cur), id = Object.keys(P)[0].split('/')[1]; f.t.value = ''; draft['sup-' + k] = ''; D.sup[id] = { ...Object.values(P)[0], at: now() }; draw();
      try { await db('PATCH', '', P); } catch (e) { delete D.sup[id]; draft['sup-' + k] = t; paint(); toast('לא נשלח. ' + (MSG[e.message] || MSG.srv)); } },
    msg: async f => { const u = f.dataset.r || S.room, t = f.t.value.trim(); if (!t) return; const id = uidKey(), m = { t, by: ses.uid, n: myName(), at: SV }; f.t.value = ''; draft['msg-' + u] = ''; msgs[u] = { ...msgs[u], [id]: { ...m, at: now() } }; draw();
      try { await db('PATCH', '', { [`${room(u)}/${id}`]: m, ...note(u === 'g' ? all() : [u], u === 'g' ? 'g' : 'd', myName() + (u === 'g' ? ' בצ׳אט הכללי' : ''), t) }); } catch (e) { delete msgs[u][id]; draft['msg-' + u] = t; paint(); toast('לא נשלח. ' + (MSG[e.message] || MSG.srv)); } },
    sendmany: () => { const L = pickedPl(); if (L.length) { wa(L.map(plText).join('\n\n')); close(); } },
    mny: f => { const [q, id, k] = f.dataset.v.split('|'), sum = +f.sum.value; if (!(sum > 0)) return; const v = { k, sum, d: f.d.value }; if (f.note.value.trim()) v.note = f.note.value.trim(); return mw({ [`money/proj/${q}/items/${id || uidKey()}`]: v }, 'נשמר'); },
    bill: f => mw({ [`money/proj/${f.dataset.v}/bill`]: +f.sum.value || null }, 'נשמר'),
    rates: f => { const P = {}; f.querySelectorAll('[name=rate]').forEach(i => { if ((+i.value || 0) !== rate(i.dataset.u)) P[`money/emp/${i.dataset.u}`] = +i.value || null; }); return Object.keys(P).length ? mw(P, 'נשמר') : close(); },
    place: async f => { const id = f.dataset.v, k = f.dataset.k, o = D.places[id] || {}, name = f.name.value.trim(), note = f.note.value.trim(), w = f.where.value.trim(), x = f.querySelector('.err'), b = f.querySelector('.act .btn'); if (!name || !w) return;
      b.disabled = true; x.textContent = ''; const L = await readLoc(w); if (!root.contains(f)) return; b.disabled = false;
      if (!L) { x.textContent = 'לא הצלחנו לקרוא את הקישור הזה. אפשר לכתוב כתובת במקום.'; return; }
      const n = id || uidKey(), v = { name, ...L, by: o.by || ses.uid, at: o.at || SV }; if (note) v.note = note; if (id ? o.byName : ses.role === 'emp') v.byName = id ? o.byName : D.me.name; if (o.projs) v.projs = { ...o.projs };
      const P = {}, p = k[0] === 'p' ? k.slice(2) : f.proj ? f.proj.value : ''; if (f.proj) { const was = Object.keys(o.projs || {})[0] || ''; if (p !== was) { v.projs = { ...o.projs }; delete v.projs[was]; } }
      if (p) { v.projs = { ...v.projs, [p]: true }; Object.assign(P, setProjLoc(p, n)); delete P[`places/${n}/projs/${p}`]; } if (k[0] === 't') P[`tasks/${k.slice(2)}/loc`] = n;
      return mw({ ...P, [`places/${n}`]: v }, 'המיקום נשמר'); },
    link: f => { const k = f.dataset.v, id = k.slice(2), v = f.loc.value; const P = k[0] === 'p' ? setProjLoc(id, v) : { [`tasks/${id}/loc`]: v || null }; return Object.keys(P).length ? mw(P, 'נשמר') : close(); },
    join: async f => { const c = norm(f.code.value); if (c.length < 6) return fe('חסרות ספרות. בדקו שכתבתם את המספר המלא.');
      S.busy = true; f.querySelector('button').disabled = true; const r = await signIn(c);
      if (r.s !== 200) return fe(r.s ? 'המספר או הסיסמה לא נכונים. בדקו מול המנהל.' : MSG.net);
      setSes(r.b); try { S.busy = false; f.code.blur(); await enter(); } catch (e) { ses = null; fe(e.message === 'noemp' ? 'החשבון הזה הושבת. פנו למנהל.' : MSG[e.message] || MSG.srv); } },
    mlog: async (f, b) => { const nw = b === 'new', q = { email: f.email.value.trim(), password: f.pw.value, returnSecureToken: true }; f.querySelectorAll('button').forEach(x => { x.disabled = true; });
      let r = await auth(nw ? 'signUp' : 'signInWithPassword', q); const m = r.b && r.b.error && r.b.error.message || '';
      if (nw && /EMAIL_EXISTS/.test(m)) r = await auth('signInWithPassword', q); // הרשמה שנקטעה באמצע
      const back = t => { const k = f.email.value; fe(t); root.querySelector('[name=email]').value = k; };
      if (r.s !== 200) return back(!r.s ? MSG.net : /OPERATION_NOT_ALLOWED|CONFIGURATION/.test(m) ? 'הכניסה עם סיסמה עוד לא הופעלה במאגר הנתונים.' : /WEAK/.test(m) ? 'הסיסמה קצרה מדי.' : 'האימייל או הסיסמה לא נכונים.');
      setSes(r.b);
      try { if (nw) { try { await db('PUT', 'meta/manager', ses.uid); } catch (e) { if (e.message !== 'denied') throw e; } } document.activeElement.blur(); await enter(); }
      catch (e) { ses = null; back(e.message === 'noemp' || e.message === 'denied' ? 'החשבון הזה לא מוגדר כמנהל.' : MSG[e.message] || MSG.srv); } },
    abs: async f => { const a = f.from.value, b = f.to.value, x = f.querySelector('.err'); if (b < a) { x.textContent = 'תאריך הסיום לפני תאריך ההתחלה.'; return; } const mg = ses.role === 'mgr', u = mg ? S.emp : ses.uid, p = {};
      const L = span(a, b).filter(d => cfg().days.includes(new Date(d + 'T12:00').getDay())); if (!L.length) { x.textContent = 'אין ימי עבודה בתאריכים האלה.'; return; }
      if (!mg) { await Promise.all([...new Set(L.map(d => d.slice(0, 7)))].filter(m => !D.abs[m]).map(m => loadMonth(m).catch(() => { }))); if (L.some(d => (absOf(u, d.slice(0, 7)).find(q => q.d === d) || {}).status === 'approved')) { x.textContent = 'חלק מהתאריכים כבר אושרו.'; return; } }
      for (const d of L) p[`absences/${d.slice(0, 7)}/${u}/${d}`] = { type: f.type.value, status: mg ? 'approved' : 'pending' };
      if (mg) return mw(p, 'נשמר'); S.dlg = null; paint(); push('דיווח היעדרות', { ...p, ...ev(f.type.value, at(L[0], '12:00')) }, [Object.keys(p)[0] + '/type', f.type.value]); toast('הדיווח נשלח למנהל'); },
    edit: async f => { const id = f.dataset.v, s = id ? shiftsOf(S.emp, S.month).find(x => x.id === id) : null, i = at(f.d.value, f.i.value), x = f.querySelector('.err'); let o = f.o.value ? at(f.d.value, f.o.value) : null;
      if (o && o <= i) { const n = new Date(o); n.setDate(n.getDate() + 1); o = +n; } // משמרת שעוברת חצות
      if (o && o - i > MAXOPEN) { x.textContent = 'המשמרת ארוכה מ־16 שעות. בדקו את השעות.'; return; }
      const b = (+f.b.value || 0) * MIN; if (o && b >= o - i) { x.textContent = 'ההפסקה ארוכה מהמשמרת.'; return; }
      if (o && o > now() + 5 * MIN || i > now() + 5 * MIN) { x.textContent = 'השעה הזו עוד לא הגיעה.'; return; }
      if (ses.role === 'emp' && !canEdit()) { x.textContent = 'ההרשאה לעדכון שעות נסגרה.'; return; }
      const v = { in: i, brkMs: b, edited: now() }; if (ses.role === 'emp') v.byEmp = true; if (f.proj ? f.proj.value : s && s.proj) v.proj = f.proj ? f.proj.value : s.proj; if (s && s.inLoc) v.inLoc = s.inLoc; if (s && s.outLoc) v.outLoc = s.outLoc; if (o) v.out = o; else if (s && s.brkStart) v.brkStart = s.brkStart;
      const n = id || uidKey(), p = { [`shifts/${ym(i)}/${S.emp}/${n}`]: v }; if (s && ym(i) !== S.month) p[`shifts/${S.month}/${S.emp}/${id}`] = null; const ok = await mw(p, 'השעות נשמרו'); if (ok && ses.role === 'emp') S.emp = null; return ok; },
    addemp: async f => { const name = f.name.value.trim(), x = f.querySelector('.err'), b = f.querySelector('.btn'); if (!name) return; b.disabled = true;
      try { const [u, c] = await login(f.pw.value); if (await mw({ [`employees/${u}`]: { name, active: true }, [`codes/${u}`]: c })) return open('code', u); } catch (e) { x.textContent = MSG[e.message] || (e.say ? e.message : MSG.srv); } b.disabled = false; },
    perm: f => { const t = +new Date(f.until.value), x = f.querySelector('.err'); if (!(t > now())) { x.textContent = 'בחרו מועד עתידי.'; return; } return mw({ [`employees/${f.dataset.v}/editUntil`]: t }, 'ההרשאה נפתחה'); },
    newtask: f => { const title = f.title.value.trim(); if (!title) return; const w = whoOf(f); if (!w) return; const id = f.dataset.v, o = id && D.tasks[id] || {}, t = { title, ...w, created: o.created || SV }; if (o.req) { t.req = o.req; for (const k of ['reqp', 'srcName', ...(f.proj ? [] : ['proj', 'projName'])]) if (o[k]) t[k] = o[k]; } const it = S.noPl ? o.items : readItems(f, o.items), gone = Object.keys(o.items || {}).filter(k => !(it || {})[k]); if (it) t.items = it; if (f.place && f.place.value.trim()) t.place = f.place.value.trim(); if (f.proj && f.proj.value) { t.proj = f.proj.value; t.projName = pName(t.proj); } if (f.note.value.trim()) t.note = f.note.value.trim(); if (f.loc && f.loc.value) t.loc = f.loc.value; if (f.due.value) t.due = at(f.due.value, '12:00'); const nid = id || uidKey(); return mw({ [`tasks/${nid}`]: t, ...(id ? {} : taskExtra(f, nid, t)), ...Object.fromEntries(gone.map(k => [`checks/${id}/${k}`, null])), ...asgTask(f, w, t.proj) }, id ? 'המשימה עודכנה' : 'המשימה נוצרה'); },
    newreq: f => { const title = f.title.value.trim(); if (!title) return; const id = uidKey(), p = `requests/${ses.uid}/${id}`, q = { title, status: 'new', created: SV }; if (f.place.value.trim()) q.place = f.place.value.trim(); if (f.note.value.trim()) q.note = f.note.value.trim(); if (f.urgent.checked) q.urgent = true; const it = readItems(f); if (it) q.items = it; if (f.from) { q.from = f.from.value.trim(); store.set('from', q.from); }
      S.dlg = null; paint(); push('משימה חדשה', { [p]: q, ...ev('req', now(), (q.urgent ? 'דחוף: ' : '') + title) }, [p + '/title', title]); toast('נשלח לאביחי'); },
    give: f => { const w = whoOf(f); if (!w) return; const q = req(f.dataset.v), id = uidKey(), t = { title: f.title.value.trim() || q.title, ...w, created: SV, req: q.id, reqp: q.p }, np = isInst(q.p) ? f.proj ? f.proj.value : '' : q.p, it = S.noPl ? null : readItems(f, Object.fromEntries(Object.entries(q.items || {}).map(([k, x]) => [k, { ...x, r: true }]))); if (np) { t.proj = np; t.projName = pName(np); } if (isInst(q.p)) t.srcName = pName(q.p); if (it) t.items = it; if (f.note.value.trim()) t.note = f.note.value.trim(); if (f.place.value.trim()) t.place = f.place.value.trim(); if (f.loc && f.loc.value) t.loc = f.loc.value; if (f.due.value) t.due = at(f.due.value, '12:00');
      return mw({ [`tasks/${id}`]: t, [`requests/${q.p}/${q.id}/status`]: 'ok', [`requests/${q.p}/${q.id}/task`]: id, ...taskExtra(f, id, t), ...asgTask(f, w, np) }, 'המשימה נשלחה לעובדים'); },
    reqno: f => { const [p, id] = f.dataset.v.split('|'); return mw({ [`requests/${p}/${id}/status`]: 'no', [`requests/${p}/${id}/reply`]: f.reply.value.trim() || null }, 'התשובה נשלחה'); },
    addproj: async f => { const name = f.name.value.trim(), x = f.querySelector('.err'), b = f.querySelector('.btn'); if (!name) return; b.disabled = true;
      try { const [u, c] = f.pw.value.trim() ? await login(f.pw.value) : await newCode(); if (await mw({ [`projects/${u}`]: { name, active: true, created: SV, ...(f.dataset.v ? { kind: 'inst' } : {}), ...(f.contact.value.trim() ? { contact: f.contact.value.trim() } : {}) }, [`codes/${u}`]: c })) return open('plink', u); } catch (e) { x.textContent = MSG[e.message] || (e.say ? e.message : MSG.srv); } b.disabled = false; },
    setcode: async (f, b) => { const u = f.dataset.v, pj = !!D.projs[u], w = await setCode(f, u); if (!w) return; if (b === 'share') { A[pj ? 'sharep' : 'share'](w); } else toast('הקוד נשמר'); },
    addsub: async f => { const name = f.name.value.trim(), x = f.querySelector('.err'), b = f.querySelector('.btn'), par = f.dataset.v; if (!name) return; b.disabled = true;
      try { const [u, c] = f.pw.value.trim() ? await login(f.pw.value) : await newCode(); if (await mw({ [`projects/${u}`]: { name, parent: par, title: D.projs[par].name, ...(isInst(par) ? { kind: 'inst' } : {}), active: true, created: SV, ...(f.contact.value.trim() ? { contact: f.contact.value.trim() } : {}) }, [`codes/${u}`]: c })) return open('plink', u); } catch (e) { x.textContent = MSG[e.message] || (e.say ? e.message : MSG.srv); } b.disabled = false; },
    projedit: async f => { const n = f.name.value.trim(), p = f.dataset.v; if (!n) return;
      if (norm(f.pw.value) !== norm(D.codes[p] || '')) { const w = await setCode(f, p, { name: n, contact: f.contact.value.trim() || null }); if (w) open('plink', w); return; }
      return mw({ [`codes/${p}`]: f.pw.value.trim(), [`projects/${p}/name`]: n, [`projects/${p}/contact`]: f.contact.value.trim() || null, ...renamed(p, n) }, 'נשמר'); },
    asg: f => { const p = f.dataset.v, w = [...f.querySelectorAll('[name=who]')], P = {}; for (const i of w) { const c = projAt(i.value, now()), day = f.from.value === 'day'; if (i.checked && c !== p) Object.assign(P, send1(i.value, p, day)); else if (!i.checked && c === p) Object.assign(P, asgNow(i.value, '', day)); } if (!Object.keys(P).length) return close(); return mw(P, 'השיבוץ נשמר'); },
    empedit: async f => { const n = f.name.value.trim(), u = f.dataset.v; if (!n) return; if (norm(f.pw.value) === norm(D.codes[u] || '')) return mw({ [`employees/${u}/name`]: n }, 'נשמר'); const w = await setCode(f, u, { name: n }); if (w) open('code', w); },
    sett: async () => { readSet(); const c = S.form, x = { morning: c.morning, evening: c.evening, days: c.days, deduct: c.deduct, needLoc: !!c.needLoc, showHrs: !!c.showHrs, asgDay: !!c.asgDay, v: 1 }; if (!x.days.length) return toast('בחרו לפחות יום עבודה אחד'); document.activeElement.blur(); const sw = x.asgDay !== cfg().asgDay, K = sw ? actives().map(e => [e.u, projAt(e.u, now())]).filter(([, p]) => p) : []; if (sw) D.set = x; // השיבוצים של עכשיו עוברים לשיטה החדשה
      if (await mw({ settings: x, ...Object.assign({}, ...K.map(([u, p]) => assign(u, p, now()))) }, 'ההגדרות נשמרו')) S.form = null; }
  };
  function projReport() {
    const m = S.month, H = projHours(m), dec = ms => Math.round(ms / HR * 100) / 100, a = [['פרויקט', 'עובדים', 'סה״כ שעות', 'שעות (עשרוני)', 'סה״כ מתחילת הרישום', ...(S.noPl ? [] : ['הכנסות החודש', 'הוצאות החודש', 'נשאר החודש', 'נשאר מתחילת הרישום'])]], b = [['פרויקט', 'עובד', 'סה״כ שעות', 'שעות (עשרוני)']], M = allMonths().map(projHours);
    for (const p of [...projs(true).map(x => x.id), '']) { const h = H[p], all = M.reduce((n, x) => n + add(x[p]), 0); const f = fin(p, m), g = fin(p), z = Math.round; if (!all && !g.inc && !g.out) continue; a.push([pName(p), Object.keys(h || {}).length, { h: add(h) / HR }, dec(add(h)), { h: all / HR }, ...(S.noPl ? [] : [z(f.inc), z(f.out), z(f.net), z(g.net)])]);
      for (const [u, ms] of Object.entries(h || {}).sort((x, y) => y[1] - x[1])) b.push([pName(p), (D.emps[u] || { name: 'עובד' }).name, { h: ms / HR }, dec(ms)]); }
    return [{ name: 'פרויקטים ' + m, widths: [24, 10, 13, 15, 20, 15, 15, 15, 20], rows: a }, { name: 'פירוט לפי עובד', widths: [24, 20, 13, 15], rows: b }];
  }
  // ---------- שליחת סיכום שעות כתמונה או PDF ----------
  const names = m => Object.keys(D.emps).filter(u => D.emps[u].active || shiftsOf(u, m).length).map(u => ({ u, name: D.emps[u].name })).sort((a, b) => a.name.localeCompare(b.name, 'he')), hd = ms => String(Math.round(ms / HR * 100) / 100);
  function specEmp(u, m) { const q = sum(u, m), R = [];
    for (const d of daysOf(u, m)) d.L.forEach((s, i) => R.push([ymd(s.in) + i, { k: s.out || isOpen(s) ? '' : 'miss', c: [i ? '' : dm(d.d), i ? '' : dayName(d.d), hm(s.in), s.out ? hm(s.out) : isOpen(s) ? 'בעבודה' : 'חסרה יציאה', brk(s) ? dur(brk(s)) : '', s.out ? dur(net(s)) : ''] }]));
    for (const a of absOf(u, m)) R.push([a.d, { k: 'abs', c: [dm(a.d), dayName(a.d), ABS[a.type] + (a.status === 'pending' ? ', לא אושר' : ''), '', '', ''] }]);
    R.sort((a, b) => a[0] < b[0] ? -1 : 1); const rows = R.map(x => x[1]); rows.push({ k: 'sum', c: ['סה״כ', '', '', '', q.brk ? dur(q.brk) : '', dur(q.ms)] });
    return { title: D.emps[u].name, sub: 'סיכום שעות, ' + mName(m), stats: [[dur(q.ms), 'שעות'], [q.days, 'ימי עבודה'], [q.vac, 'חופש'], [q.sick, 'מחלה']], cols: [{ t: 'תאריך', w: 15 }, { t: 'יום', w: 9, n: 1 }, { t: 'כניסה', w: 20, n: 1 }, { t: 'יציאה', w: 22, n: 1 }, { t: 'הפסקה', w: 14, n: 1 }, { t: 'שעות', w: 14, n: 1 }], rows, note: `בשעות עשרוניות: ${hd(q.ms)}${q.miss ? (q.miss === 1 ? '. חסרה יציאה אחת, והיא לא נספרה' : `. חסרות ${q.miss} יציאות, והן לא נספרו`) : ''}` }; }
  function specAll(m) { const L = names(m).map(e => [e, sum(e.u, m)]), T = k => L.reduce((n, [, q]) => n + q[k], 0), ms = T('ms'), miss = T('miss');
    return { title: 'סיכום שעות עובדים', sub: mName(m), stats: [[dur(ms), 'שעות'], [L.filter(([, q]) => q.ms).length, 'עובדים'], [T('days'), 'ימי עבודה']], cols: [{ t: 'עובד', w: 28 }, { t: 'ימים', w: 11, n: 1 }, { t: 'חופש', w: 11, n: 1 }, { t: 'מחלה', w: 11, n: 1 }, { t: 'עשרוני', w: 14, n: 1 }, { t: 'שעות', w: 15, n: 1 }], rows: [...L.map(([e, q]) => ({ k: '', c: [e.name + (q.miss ? ' *' : ''), q.days, q.vac || '', q.sick || '', hd(q.ms), dur(q.ms)] })), { k: 'sum', c: ['סה״כ', T('days'), T('vac') || '', T('sick') || '', hd(ms), dur(ms)] }], note: miss ? '* חסרה יציאה, והיא לא נספרה' : '' }; }
  function specProj(p, m) { const H = Object.entries(projHours(m)[p] || {}).sort((a, b) => b[1] - a[1]), t = H.reduce((n, x) => n + x[1], 0);
    return { title: p ? pName(p) : 'ללא פרויקט', sub: 'שעות עבודה, ' + mName(m), stats: [[dur(t), 'שעות'], [H.length, 'עובדים']], cols: [{ t: 'עובד', w: 40 }, { t: 'עשרוני', w: 20, n: 1 }, { t: 'שעות', w: 20, n: 1 }], rows: [...H.map(([u, x]) => ({ k: '', c: [(D.emps[u] || { name: 'עובד' }).name, hd(x), dur(x)] })), { k: 'sum', c: ['סה״כ', hd(t), dur(t)] }], note: '' }; }
  const specs = () => { const [k, id] = S.sv.split('|'), m = S.sm, a = [k === 'e' ? specEmp(id, m) : k === 'p' ? specProj(id, m) : specAll(m)]; if (k === 'a' && S.sf === 'pdf' && S.sdet) for (const e of names(m)) if (daysOf(e.u, m).length || absOf(e.u, m).length) a.push(specEmp(e.u, m)); return a; };
  const sumText = () => { const s = specs()[0], a = S.sv[0] === 'a' || S.sv[0] === 'p'; return `${s.title}\n${s.sub}\n${a ? s.rows.map(x => `${x.c[0]}: ${x.c[x.c.length - 1]}`).join('\n') : s.stats.map(([v, t]) => `${t}: ${v}`).join('\n')}`; };
  function makeFile() { const L = specs(), pdf = S.sf === 'pdf', n = `${L[0].title} ${mName(S.sm)}`.replace(/[^\p{L}\p{N} ._-]/gu, '') + (pdf ? '.pdf' : '.jpg'); return { name: n, mime: pdf ? 'application/pdf' : 'image/jpeg', b64: pdf ? window.Report.pdf(L) : window.Report.image(L[0]), title: `${L[0].title}, ${L[0].sub}`, text: sumText() }; }
  let pvT = 0; function preview() { const n = ++pvT; window.Report.ready.then(() => { const i = root.querySelector('[data-prev]'); if (n === pvT && i && S.dlg) i.src = 'data:image/jpeg;base64,' + window.Report.image(specs()[0]); }); }
  async function sendTo(to) {
    const x = root.querySelector('.dlg .err'); x.textContent = 'מכין את הקובץ…'; await new Promise(k => setTimeout(k, 30)); await window.Report.ready; let f; try { f = makeFile(); } catch (e) { x.textContent = 'לא הצלחנו להכין את הקובץ. נסו שוב.'; return; }
    const m = root.querySelector('.dlg [name=mail]'), mail = m ? m.value.trim() : ''; if (to === 'mail') store.set('mail', mail); x.textContent = '';
    if (N.sendFile) N.sendFile(to, f.name, f.mime, f.b64, f.title, f.text, mail); else { N.share(f.text); x.textContent = 'נשלח כטקסט. כדי לשלוח תמונה או PDF צריך להתקין פעם אחת את הגרסה החדשה.'; }
  }
  function report() {
    const m = S.month, a = [['עובד', 'ימי עבודה', 'סה״כ שעות', 'שעות (עשרוני)', 'הפסקות', 'ימי חופש', 'ימי מחלה', 'הערות']], b = [['עובד', 'תאריך', 'יום', 'כניסה', 'יציאה', 'הפסקה (דקות)', 'סה״כ', 'שעות (עשרוני)', 'הערות', 'מיקום כניסה', 'מיקום יציאה']], dec = ms => Math.round(ms / HR * 100) / 100;
    for (const e of inMonth()) { const q = sum(e.u, m); a.push([e.name, q.days, { h: q.ms / HR }, dec(q.ms), { h: q.brk / HR }, q.vac, q.sick, q.miss ? `חסרה יציאה: ${q.miss}` : '']);
      const R = [...shiftsOf(e.u, m).map(s => [ymd(s.in), s]), ...absOf(e.u, m).map(x => [x.d, x])].sort((x, y) => x[0] < y[0] ? -1 : 1);
      for (const [d, s] of R) { const dt = d.split('-').reverse().join('/');
        if (s.type) b.push([e.name, dt, dayName(d), '', '', '', '', '', ABS[s.type] + (s.status === 'pending' ? ' (לא אושר)' : '')]);
        else b.push([e.name, dt, dayName(d), hm(s.in), s.out ? hm(s.out) : '', Math.round((s.brkMs || 0) / MIN), s.out ? { h: net(s) / HR } : '', s.out ? dec(net(s)) : '', [!s.out && (isOpen(s) ? 'משמרת פתוחה' : 'חסרה יציאה'), s.edited && 'תוקן ידנית', late(s) && 'נשלח באיחור'].filter(Boolean).join(', '), fmtLoc(s.inLoc), fmtLoc(s.outLoc)]); } }
    return [{ name: 'סיכום ' + m, widths: [20, 11, 12, 15, 11, 11, 11, 20], rows: a }, { name: 'פירוט', widths: [20, 13, 7, 10, 10, 15, 10, 15, 26, 22, 22], rows: b }];
  }
  root.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && root.contains(b) && b.dataset.a) { e.preventDefault(); A[b.dataset.a](b.dataset.v, b); } else if (e.target.classList.contains('ov')) close(); });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.name === 'item') { e.preventDefault(); if (e.target.value.trim()) { const n = e.target.closest('.itr').nextElementSibling; if (n) n.querySelector('input').focus(); else A.itadd(); } } });
  root.addEventListener('input', e => { if (e.target.name === 'q') filterPl(); if (e.target.dataset.draft) draft[e.target.dataset.draft] = e.target.value; });
  root.addEventListener('change', async e => { const k = e.target.dataset.s; if (!k) return; S[k] = k === 'sdet' ? e.target.checked : e.target.value; if (k === 'sm' && !D.shifts[S.sm]) { try { await loadMonth(S.sm); } catch (x) { root.querySelector('.dlg .err').textContent = MSG.net; return; } } preview(); });
  root.addEventListener('change', e => { const c = e.target.dataset.c; if (c) { S[c] = e.target.value; e.target.blur(); paint(); } });
  // הודעות הבדיקה של הדפדפן מופיעות בשפת הטלפון, ולכן כותבים אותן כאן בעברית
  root.addEventListener('invalid', e => { const v = e.target.validity; e.target.setCustomValidity(''); if (!e.target.validity.valid) e.target.setCustomValidity(v.valueMissing ? 'צריך למלא את השדה הזה.' : v.typeMismatch ? 'הכתובת לא נכונה.' : v.rangeUnderflow || v.rangeOverflow || v.badInput ? 'המספר לא מתאים.' : 'הערך לא מתאים.'); }, true);
  for (const k of ['input', 'change']) root.addEventListener(k, e => { if (e.target.setCustomValidity) e.target.setCustomValidity(''); }, true);
  root.addEventListener('submit', e => { e.preventDefault(); F[e.target.dataset.f](e.target, e.submitter && e.submitter.value); });
  const tick = setInterval(() => { root.querySelectorAll('[data-clock]').forEach(c => { c.textContent = hms(now()); }); const x = root.querySelector('[data-tot]'); if (x && ses) x.textContent = durS(todayMs(ses.uid)); }, 1000);
  setInterval(() => { if (S.scr === 'main' && !document.hidden) draw(); }, 30000);
  setInterval(() => { if (S.scr === 'main' && !document.hidden && out.length) refresh(); }, 20000);
  setInterval(() => { if (S.scr === 'main' && !hid()) { live(); if (S.tab === 'sup' || S.tab === 'chat' || (S.tab === 'today' && ses && ses.role === 'emp') || S.tpl === 'sup' || !es || es.readyState === 2) pull(); } }, 15000);
  setInterval(() => { if (S.scr === 'main' && !hid()) refresh(); }, 180000);
  setInterval(() => { if (S.scr === 'main' && !document.hidden && ses && ses.role === 'mgr' && S.tab === 'today' && !S.dlg) refresh(); }, 60000);

  if (!url || !key) S.scr = 'cfg'; else if (ses && ses.role) { S.scr = 'main'; refresh(); } else S.scr = 'who';
  paint();
  if (S.scr === 'who' && C.mode === 'proj' && C.code) setTimeout(() => { const f = root.querySelector('[data-f=join]'); if (f) F.join(f); }, 0); // הקישור כולל את הקוד
  arrive(); return { cb, arrive, refresh, toast, live: pull, tick, back: () => { if (S.dlg) close(); else if (S.room) A.rooms(); else if (S.emp || S.pj != null || S.tp != null) A.back(); else if (S.scr === 'mlog') A.go('who'); else if (S.scr === 'main' && ses.role !== 'proj' && S.tab !== 'today') A.tab('today'); else return false; return true; }, resume: () => { if (S.scr === 'main') refresh(); }, saved: ok => toast(ok ? 'הקובץ נשמר' : 'הקובץ לא נשמר') };
};
