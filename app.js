window.App = function (root, N, C) {
  'use strict';
  const MIN = 60000, HR = 3600000, MAXOPEN = 16 * HR, SV = { '.sv': 'timestamp' };
  const DAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'], MON = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const ABS = { vacation: 'חופש', sick: 'מחלה' }, DEF = { morning: '08:00', evening: '17:00', days: [0, 1, 2, 3, 4], deduct: true };
  const now = () => Date.now(), p2 = n => String(n).padStart(2, '0');
  const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }, ym = t => ymd(t).slice(0, 7);
  const hm = t => { const d = new Date(t); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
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
  async function db(m, p, b) {
    for (let i = 0; ; i++) {
      const t = await token(i > 0), r = await http(m, `${url}/${p}.json?auth=${t}`, b);
      if (r.s === 200) return r.b;
      if (r.s === 401 && !i) continue;
      throw E(r.s === 401 || r.s === 403 ? 'denied' : r.s ? 'srv' : 'net');
    }
  }
  const MSG = { net: 'אין חיבור לאינטרנט. נסו שוב.', srv: 'השרת לא הגיב כראוי. נסו שוב.', denied: 'אין הרשאה לפעולה הזו.', gone: 'הכניסה פגה. צריך להתחבר מחדש.' };

  // ---------- מצב ----------
  let D = store.get('cache', null) || { shifts: {}, abs: {}, emps: {}, codes: {}, set: DEF, me: null };
  let out = store.get('out', []), S = { scr: 'load', tab: 'today', month: ym(now()), emp: null, err: '', busy: false, dlg: null, online: true };
  const save = () => store.set('cache', D), cfg = () => Object.assign({}, DEF, D.set || {}, { days: Object.values((D.set || {}).days || DEF.days) });
  const shiftsOf = (u, m) => Object.entries((D.shifts[m] || {})[u] || {}).map(([id, s]) => ({ id, m, u, ...s })).sort((a, b) => a.in - b.in);
  const absOf = (u, m) => Object.entries((D.abs[m] || {})[u] || {}).map(([d, a]) => ({ d, m, u, ...a })).sort((a, b) => a.d < b.d ? -1 : 1);
  const isOpen = s => !s.out && now() - s.in < MAXOPEN;
  const brk = s => (s.brkMs || 0) + (s.brkStart ? now() - s.brkStart : 0);
  const net = s => s.out ? s.out - s.in - (cfg().deduct ? s.brkMs || 0 : 0) : isOpen(s) ? now() - s.in - (cfg().deduct ? brk(s) : 0) : 0;
  const late = s => !s.edited && ((s.inSent && s.inSent - s.in > 10 * MIN) || (s.outSent && s.outSent - s.out > 10 * MIN));
  const recent = u => [...shiftsOf(u, addM(ym(now()), -1)), ...shiftsOf(u, ym(now()))];
  const openOf = u => recent(u).filter(isOpen).pop();
  function sum(u, m) { const L = shiftsOf(u, m), A = absOf(u, m).filter(a => a.status === 'approved');
    return { ms: L.filter(s => s.out).reduce((n, s) => n + net(s), 0), brk: L.reduce((n, s) => n + (s.out ? s.brkMs || 0 : 0), 0), days: new Set(L.map(s => ymd(s.in))).size, vac: A.filter(a => a.type === 'vacation').length, sick: A.filter(a => a.type === 'sick').length, miss: L.filter(s => !s.out && !isOpen(s)).length }; }

  // ---------- טעינה ----------
  async function loadMonth(m) {
    const suf = ses.role === 'emp' ? '/' + ses.uid : '';
    const [s, a] = await Promise.all([db('GET', `shifts/${m}${suf}`), db('GET', `absences/${m}${suf}`)]);
    if (ses.role === 'emp' && out.length) return;
    D.shifts[m] = suf ? { [ses.uid]: s || {} } : s || {}; D.abs[m] = suf ? { [ses.uid]: a || {} } : a || {};
  }
  let rl = null;
  function refresh() { return rl || (rl = doRefresh().finally(() => { rl = null; })); }
  async function doRefresh() {
    if (!ses || !ses.role) return;
    try {
      const c = ym(now());
      if (ses.role === 'emp') {
        await flush();
        const [me, st] = await Promise.all([db('GET', 'employees/' + ses.uid), db('GET', 'settings')]);
        if (!me || !me.active) return logout('החשבון הושבת על ידי המנהל.');
        D.me = me; D.set = st || DEF;
      } else {
        const [em, st, co] = await Promise.all([db('GET', 'employees'), db('GET', 'settings'), db('GET', 'codes')]);
        D.emps = em || {}; D.set = st || DEF; D.codes = co || {};
      }
      await Promise.all([...new Set([c, addM(c, -1), S.month])].map(loadMonth));
      S.online = true; save();
    } catch (e) {
      if (e.message === 'gone') return logout(MSG.gone);
      if (e.message === 'denied' && ses.role === 'emp') return logout('החשבון הושבת על ידי המנהל.');
      S.online = false;
    }
    sync(); draw();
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
      let o = a[0] === 'shifts' ? D.shifts : D.abs; for (let i = 1; i < a.length - 1; i++) o = o[a[i]] = o[a[i]] || {};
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
    } else if (ses.role === 'mgr') {
      N.manager(JSON.stringify({ url, key, rt: ses.rt, names: Object.fromEntries(Object.entries(D.emps).map(([u, e]) => [u, e.name])) }));
    }
  }
  function logout(msg) { ses = null; tok = null; out = []; D = { shifts: {}, abs: {}, emps: {}, codes: {}, set: DEF, me: null }; store.set('ses', null); store.set('out', []); save(); N.signedOut(); S = { scr: 'who', tab: 'today', month: ym(now()), err: msg || '', online: true }; draw(); }
  async function enter() {
    const m = await db('GET', 'meta/manager');
    if (m === ses.uid) ses.role = 'mgr';
    else { let e = null; try { e = await db('GET', 'employees/' + ses.uid); } catch (x) { if (x.message !== 'denied') throw x; } if (!e || !e.active) throw E('noemp'); ses.role = 'emp'; D.me = e; }
    store.set('ses', ses); S.scr = 'main'; S.err = ''; N.askPermissions(ses.role); draw(); refresh();
  }

  // ---------- מסכים ----------
  const tag = (c, t) => `<span class="tag ${c}">${t}</span>`, btn = (a, t, c = 'btn', v = '') => `<button type="button" class="${c}" data-a="${a}" data-v="${esc(v)}"${S.busy ? ' disabled' : ''}>${t}</button>`;
  const range = s => s.out ? `<span class="t num">${hm(s.in)}–${hm(s.out)}</span>` : `<span class="num">כניסה ${hm(s.in)}</span>`;
  const flags = s => (!s.out && !isOpen(s) ? tag('bad', 'חסרה יציאה') : '') + (s.edited ? tag('', 'תוקן') : '') + (late(s) ? tag('brk', 'נשלח באיחור') : '');
  const pin = () => N.pin ? btn('pin', 'קיצור דרך למסך הבית', 'link') : '';
  const monthBar = x => `<div class="bar">${btn('mon', 'הקודם', 'sec', -1)}<b>${mName(S.month)}</b>${btn('mon', 'הבא', 'sec', 1)}<span class="sp"></span>${x || ''}</div>`;
  const V = {
    load: () => `<main class="nar"><p class="mut">טוען…</p></main>`,
    cfg: () => `<main class="nar"><h1>האפליקציה עוד לא מחוברת</h1><p>צריך למלא את הקובץ config.js לפי שלב 1 במדריך, ולבנות את האפליקציה מחדש.</p></main>`,
    who: () => `<main class="nar"><div style="height:8vh"></div><h1 style="font-size:28px">שעון נוכחות</h1><p class="mut">הזינו את קוד ההצטרפות שקיבלתם מהמנהל.</p>
      <form class="card" data-f="join"><label>קוד הצטרפות<input name="code" autocapitalize="characters" autocomplete="off" dir="ltr" required></label><div class="err" role="alert">${esc(S.err)}</div><button class="btn full"${S.busy ? ' disabled' : ''}>כניסה לאפליקציה</button></form>
      <p style="text-align:center;margin-top:16px">${btn('go', 'אני המנהל', 'link', 'mlog')}</p></main>`,
    mlog: () => `<main class="nar"><div style="height:6vh"></div><h1 style="font-size:28px">כניסת מנהל</h1><p class="mut">בפעם הראשונה בוחרים אימייל וסיסמה ולוחצים על ״הגדרת מנהל חדש״.</p>
      <form class="card" data-f="mlog"><label>אימייל<input name="email" type="email" dir="ltr" required></label><label>סיסמה (6 תווים לפחות)<input name="pw" type="password" dir="ltr" minlength="6" required></label>
      <div class="err" role="alert">${esc(S.err)}</div><button class="btn full" value="in"${S.busy ? ' disabled' : ''}>כניסה</button><div style="height:8px"></div><button class="sec full" value="new"${S.busy ? ' disabled' : ''}>הגדרת מנהל חדש</button></form>
      <p style="text-align:center;margin-top:12px">${btn('forgot', 'שכחתי סיסמה', 'link')} ${btn('go', 'חזרה', 'link', 'who')}</p></main>`,
    main: () => ses.role === 'mgr' ? mgr() : emp()
  };
  function emp() {
    const u = ses.uid, o = openOf(u), c = ym(now()), t = ymd(now()), today = recent(u).filter(s => ymd(s.in) === t || s === o), tot = today.reduce((n, s) => n + net(s), 0);
    const miss = recent(u).filter(s => !s.out && !isOpen(s)).pop(), L = shiftsOf(u, S.month), A = absOf(u, S.month), q = sum(u, S.month);
    const n = new Date(+S.month.slice(0, 4), +S.month.slice(5), 0).getDate(), w = new Set(L.map(s => ymd(s.in))), v = new Set(A.map(a => a.d));
    let slots = ''; for (let i = 1; i <= n; i++) { const d = S.month + '-' + p2(i); slots += `<div class="slot ${w.has(d) ? 'w' : v.has(d) ? 'v' : ''} ${d === t ? 't' : ''}">${i}</div>`; }
    return `<header><h1>שלום ${esc((D.me || {}).name)}</h1><span class="mut">יום ${dayName(t)}, ${dm(t)}</span></header><main class="nar">
      ${S.fail ? `<div class="note" role="alert">${esc(S.fail)} ${btn('okfail', 'הבנתי', 'link')}</div>` : ''}
      ${out.length && !S.online ? `<div class="note">אין אינטרנט. השעה נשמרה בטלפון ותישלח כשהאפליקציה פתוחה ויש חיבור.</div>` : ''}
      ${miss ? `<div class="note">ב־${dm(ymd(miss.in))} לא נרשמה יציאה. בקשו מהמנהל לתקן.</div>` : ''}
      <section class="card punch"><div class="clock" data-clock>${hm(now())}</div>
        <button type="button" class="big ${o ? 'o' : ''}" data-a="${o ? 'askout' : 'in'}">${o ? 'יציאה' : 'כניסה'}</button>
        <div>${o ? (o.brkStart ? tag('brk', 'בהפסקה מ־' + hm(o.brkStart)) : tag('in', 'בעבודה מ־' + hm(o.in))) : tag('', 'לא במשמרת')}</div>
        <p style="margin:10px 0 0">היום: <b class="num" data-tot>${dur(tot)}</b> שעות</p>
        ${o ? `<div style="margin-top:12px">${o.brkStart ? btn('brkend', 'סיום הפסקה', 'sec full') : btn('brk', 'יציאה להפסקה', 'sec full')}</div>` : ''}</section>
      <h2>השעות שלי</h2>${monthBar()}
      <section class="card"><b class="num" style="font-size:26px">${dur(q.ms)}</b> שעות ב־${q.days} ימים<div class="slots">${slots}</div></section>
      <div style="height:12px"></div>${btn('abs', 'דיווח על חופש או מחלה', 'sec full')}<div style="height:12px"></div>
      <div class="rows">${list(L, A, false)}</div>
      <p class="mut" style="margin-top:16px"${N.web ? ' hidden' : ''}>תזכורת כניסה ב־${cfg().morning} ותזכורת יציאה ב־${cfg().evening}, בימים ${cfg().days.map(d => DAYS[d]).join(', ')}.</p>
      ${N.web ? `<a class="lnk" href="reminders.ics">הוספת התזכורות ליומן האייפון</a>` : btn('testn', 'בדיקת תזכורת', 'link')}${pin()}</main>`;
  }
  function list(L, A, ed) {
    const R = [...L.map(s => ({ d: ymd(s.in), k: s.in, h: `<span class="g"><b class="num">${dm(ymd(s.in))}</b> יום ${dayName(ymd(s.in))} ${flags(s)}<br>${range(s)}${s.brkMs ? ` <span class="mut">הפסקה ${dur(s.brkMs)}</span>` : ''}</span><b class="num">${s.out ? dur(net(s)) : ''}</b>`, a: 'edit', v: s.id })),
    ...A.map(a => ({ d: a.d, k: at(a.d, '00:00'), h: `<span class="g"><b class="num">${dm(a.d)}</b> יום ${dayName(a.d)}<br>${ABS[a.type]}</span>${a.status === 'pending' ? tag('brk', 'ממתין לאישור') : tag('in', 'אושר')}`, a: ed ? 'absedit' : a.status === 'pending' ? 'absdel' : '', v: a.d }))].sort((a, b) => b.k - a.k);
    if (!R.length) return `<div class="row mut">אין רישומים בחודש הזה.</div>`;
    return R.map(r => (ed || r.a === 'absdel') ? `<button type="button" class="row" data-a="${r.a}" data-v="${esc(r.v)}">${r.h}</button>` : `<div class="row">${r.h}</div>`).join('');
  }
  const actives = () => Object.entries(D.emps).filter(([, e]) => e.active).map(([u, e]) => ({ u, ...e })).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  function mgr() {
    const T = { today: mToday, report: mReport, emps: mEmps, sett: mSet };
    return `<header><h1>${{ today: 'היום, יום ' + dayName(ymd(now())) + ' ' + dm(ymd(now())), report: S.emp ? esc((D.emps[S.emp] || {}).name) : 'שעות החודש', emps: 'עובדים', sett: 'הגדרות' }[S.tab]}</h1><span class="num" style="font-weight:700;font-size:20px" data-clock>${hm(now())}</span></header>
      <main>${S.online ? '' : `<div class="note">אין חיבור כרגע. מוצגים הנתונים האחרונים שנשמרו.</div>`}${T[S.tab]()}</main>
      <nav>${[['today', 'היום'], ['report', 'שעות'], ['emps', 'עובדים'], ['sett', 'הגדרות']].map(([k, t]) => `<button type="button" class="${S.tab === k ? 'on' : ''}" data-a="tab" data-v="${k}">${t}</button>`).join('')}</nav>`;
  }
  function mToday() {
    const t = ymd(now()), E = actives();
    if (!E.length) return `<div class="card"><p>עוד אין עובדים. מוסיפים עובד, ושולחים לו קוד הצטרפות לטלפון.</p>${btn('addemp', 'הוספת עובד')}</div>`;
    const R = E.map(e => { const o = openOf(e.u), L = recent(e.u).filter(s => ymd(s.in) === t || (o && s.id === o.id)), l = L[L.length - 1], a = absOf(e.u, ym(now())).find(x => x.d === t);
      const [r, c, g] = o ? o.brkStart ? [1, 'brk', tag('brk', 'בהפסקה')] : [0, 'in', tag('in', 'בעבודה')] : l ? [3, '', tag('', l.out ? 'יצא' : 'חסרה יציאה')] : a ? [4, '', tag('', ABS[a.type])] : [2, '', tag('bad', 'לא נכנס')];
      return { r, c, h: `<button type="button" class="card ${c}" data-a="openemp" data-v="${e.u}"><span class="nm">${esc(e.name)}${g}</span><span class="num">${l ? `כניסה ${hm(L[0].in)}${l.out ? `, יציאה ${hm(l.out)}` : ''}<br><b>${dur(L.reduce((n, s) => n + net(s), 0))}</b> שעות היום` : '<span class="mut">אין רישום היום</span>'}</span></button>` }; }).sort((a, b) => a.r - b.r);
    const P = E.flatMap(e => Object.keys(D.abs).flatMap(m => absOf(e.u, m)).filter(a => a.status === 'pending').map(a => ({ ...a, name: e.name })));
    return `<div class="count num">${R.filter(r => r.r < 2).length} <small>מתוך ${E.length} עובדים נמצאים עכשיו</small></div>
      ${P.length ? `<h2>ממתינים לאישור</h2><div class="rows" style="margin-bottom:16px">${P.map(a => `<div class="row"><span class="g"><b>${esc(a.name)}</b><br>${ABS[a.type]}, ${dm(a.d)}</span>${btn('absok', 'אישור', 'btn', a.u + '|' + a.d)}${btn('absno', 'דחייה', 'sec dan', a.u + '|' + a.d)}</div>`).join('')}</div>` : ''}
      <div class="grid">${R.map(r => r.h).join('')}</div>`;
  }
  const inMonth = () => Object.entries(D.emps).map(([u, e]) => ({ u, ...e })).filter(e => e.active || shiftsOf(e.u, S.month).length || absOf(e.u, S.month).length).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  function mReport() {
    if (S.emp) { const q = sum(S.emp, S.month);
      return `${btn('back', 'חזרה לכל העובדים', 'link')}${monthBar(btn('add', 'הוספת משמרת', 'sec') + btn('absadd', 'הוספת חופש או מחלה', 'sec'))}
        <div class="card" style="margin-bottom:12px"><b class="num" style="font-size:30px">${dur(q.ms)}</b> שעות, ${q.days} ימי עבודה<br><span class="mut">חופש ${q.vac}, מחלה ${q.sick}, הפסקות ${dur(q.brk)}</span></div>
        <p class="mut">לחיצה על שורה פותחת אותה לתיקון.</p><div class="rows">${list(shiftsOf(S.emp, S.month), absOf(S.emp, S.month), true)}</div>`; }
    return `${monthBar(btn('xls', 'ייצוא לאקסל'))}<div class="rows">${inMonth().map(e => { const q = sum(e.u, S.month); return `<button type="button" class="row" data-a="openemp" data-v="${e.u}"><span class="g"><b>${esc(e.name)}</b> ${q.miss ? tag('bad', 'חסרה יציאה') : ''}<br><span class="mut">${q.days} ימי עבודה, חופש ${q.vac}, מחלה ${q.sick}</span></span><b class="num" style="font-size:20px">${dur(q.ms)}</b></button>`; }).join('') || '<div class="row mut">אין עובדים.</div>'}</div>`;
  }
  function mEmps() {
    const off = Object.entries(D.emps).filter(([, e]) => !e.active);
    return `<div class="bar">${btn('addemp', 'הוספת עובד')}</div><div class="rows">${actives().map(e => `<div class="row"><b class="g">${esc(e.name)}</b>${btn('code', 'קוד', 'sec', e.u)}${btn('empedit', 'עריכה', 'sec', e.u)}</div>`).join('') || '<div class="row mut">עוד אין עובדים.</div>'}</div>
      ${off.length ? `<h2>עובדים שהוסרו</h2><p class="mut">השעות שלהם נשמרות בדוחות.</p><div class="rows">${off.map(([u, e]) => `<div class="row"><span class="g">${esc(e.name)}</span>${btn('restore', 'החזרה', 'sec', u)}</div>`).join('')}</div>` : ''}`;
  }
  function mSet() {
    const c = S.form || (S.form = cfg());
    return `<form class="card" data-f="sett" style="max-width:480px"><h1 style="margin-bottom:12px">תזכורות לעובדים</h1><div class="two"><label>כניסה<input type="time" name="morning" value="${c.morning}" required></label><label>יציאה<input type="time" name="evening" value="${c.evening}" required></label></div>
      <b style="font-size:14px">ימי עבודה</b><div class="chips">${DAYS.map((d, i) => `<button type="button" aria-pressed="${c.days.includes(i)}" class="${c.days.includes(i) ? 'on' : ''}" data-a="day" data-v="${i}">${d}</button>`).join('')}</div>
      <label>הפסקות<select name="deduct"><option value="1"${c.deduct ? ' selected' : ''}>יורדות מסך השעות</option><option value="0"${c.deduct ? '' : ' selected'}>נספרות כשעות עבודה</option></select></label><button class="btn full">שמירה</button></form>
      <p class="mut" style="margin-top:12px;max-width:480px">שינוי מגיע לטלפון של עובד בפעם הבאה שהוא פותח את האפליקציה.</p><div style="margin-top:12px">${N.web ? '' : btn('testn', 'בדיקת התראה', 'sec')} ${pin()} ${btn('logout', 'התנתקות', 'link')}</div>`;
  }
  // ---------- חלונות ----------
  const cancel = btn('close', 'ביטול', 'sec'), sbm = t => `<div class="err" role="alert"></div><div class="act"><button class="btn">${t}</button>${cancel}</div>`;
  const absForm = `<label>סוג<select name="type"><option value="vacation">חופש</option><option value="sick">מחלה</option></select></label><div class="two"><label>מתאריך<input type="date" name="from" required></label><label>עד תאריך<input type="date" name="to" required></label></div>`;
  const DL = {
    out: () => `<h1>לסיים את יום העבודה?</h1><p>תירשם יציאה בשעה ${hm(now())}.</p><div class="act">${btn('out', 'יציאה')}${cancel}</div>`,
    abs: () => `<form data-f="abs"><h1 style="margin-bottom:12px">חופש או מחלה</h1>${absForm}${sbm('שליחה')}</form>`,
    absdel: d => `<h1>לבטל את הדיווח על ${dm(d)}?</h1><div class="act">${btn('absdelok', 'ביטול הדיווח', 'btn', d)}${btn('close', 'חזרה', 'sec')}</div>`,
    absedit: d => { const a = absOf(S.emp, S.month).find(x => x.d === d); return `<h1>${ABS[a.type]}, ${dm(d)}</h1><div class="act" style="margin-top:16px">${a.status === 'pending' ? btn('absok', 'אישור', 'btn', S.emp + '|' + d) : ''}${btn('absno', 'מחיקה', 'sec dan', S.emp + '|' + d)}${cancel}</div>`; },
    edit: id => { const s = id ? shiftsOf(S.emp, S.month).find(x => x.id === id) : null, d = s ? ymd(s.in) : S.month === ym(now()) ? ymd(now()) : S.month + '-01';
      return `<form data-f="edit" data-v="${id || ''}"><h1 style="margin-bottom:12px">${s ? 'תיקון שעות' : 'הוספת משמרת'}</h1><label>תאריך<input type="date" name="d" value="${d}" required></label><div class="two"><label>כניסה<input type="time" name="i" value="${s ? hm(s.in) : '08:00'}" required></label><label>יציאה<input type="time" name="o" value="${s ? s.out ? hm(s.out) : '' : '17:00'}"></label></div><label>הפסקה בדקות<input type="number" inputmode="numeric" name="b" min="0" max="600" value="${s ? Math.round((s.brkMs || 0) / MIN) : 0}"></label>${sbm('שמירה')}${s ? btn('del', 'מחיקת המשמרת', 'link dan full', id) : ''}</form>`; },
    del: id => `<h1>למחוק את המשמרת?</h1><p>אי אפשר לשחזר אותה אחרי המחיקה.</p><div class="act">${btn('delok', 'מחיקה', 'btn', id)}${cancel}</div>`,
    addemp: () => `<form data-f="addemp"><h1 style="margin-bottom:12px">עובד חדש</h1><label>שם<input name="name" maxlength="40" required></label>${sbm('הוספה')}</form>`,
    empedit: u => `<form data-f="empedit" data-v="${u}"><h1 style="margin-bottom:12px">עריכת עובד</h1><label>שם<input name="name" maxlength="40" value="${esc(D.emps[u].name)}" required></label>${sbm('שמירה')}${btn('remove', 'הסרת העובד', 'link dan full', u)}</form>`,
    remove: u => `<h1>להסיר את ${esc(D.emps[u].name)}?</h1><p>האפליקציה בטלפון שלו תפסיק לעבוד. השעות שנרשמו יישמרו, ואפשר להחזיר אותו.</p><div class="act">${btn('removeok', 'הסרה', 'btn', u)}${cancel}</div>`,
    code: u => `<h1>קוד ההצטרפות של ${esc(D.emps[u].name)}</h1><p class="mut" style="margin-top:6px">העובד מתקין את האפליקציה ומזין את הקוד פעם אחת. הקוד אישי, אז שולחים אותו רק אליו.</p><div class="code">${esc(D.codes[u] || '')}</div><div class="act">${btn('share', 'שליחה לעובד', 'btn', u)}${btn('close', 'סגירה', 'sec')}</div>`,
    logout: () => `<h1>להתנתק מהטאבלט?</h1><p>לא יתקבלו כאן התראות עד שתתחברו שוב.</p><div class="act">${btn('logoutok', 'התנתקות')}${cancel}</div>`
  };
  function draw() {
    if (S.dlg && root.querySelector('.dlg')) { S.stale = true; return; } // לא מוחקים הקלדה באמצע
    const f = root.contains(document.activeElement) && document.activeElement.matches('input,select'); if (f && (S.scr !== 'main' || S.tab === 'sett')) return;
    paint();
  }
  function paint() { S.stale = false; root.innerHTML = V[S.scr]() + (S.dlg ? `<div class="ov"><div class="dlg" role="dialog" aria-modal="true">${DL[S.dlg[0]](S.dlg[1])}</div></div>` : ''); }
  const open = (k, v) => { S.dlg = [k, v]; paint(); const i = root.querySelector('.dlg input[name=name]'); if (i) i.focus(); }, close = () => { S.dlg = null; paint(); };
  let tt; function toast(t) { let e = root.querySelector('.toast'); if (e) e.remove(); e = document.createElement('div'); e.className = 'toast'; e.setAttribute('role', 'status'); e.textContent = t; root.appendChild(e); clearTimeout(tt); tt = setTimeout(() => e.remove(), 4000); }
  async function mw(p, msg) { try { await db('PATCH', '', p); S.dlg = null; await refresh(); paint(); if (msg) toast(msg); return true; } catch (e) { const x = root.querySelector('.dlg .err'); if (x) x.textContent = MSG[e.message] || MSG.srv; else toast(MSG[e.message] || MSG.srv); return false; } }
  const base = s => `shifts/${s.m}/${s.u}/${s.id}`, ev = (type, t) => ({ [`events/${uidKey()}`]: { uid: ses.uid, type, t, at: SV } });
  const span = (a, b) => { const r = []; for (let t = at(a, '12:00'); ymd(t) <= b && r.length < 62; t += 24 * HR) r.push(ymd(t)); return r; };

  let lastPunch = 0;
  const A = {
    go: v => { S.scr = v; S.err = ''; paint(); }, tab: v => { S.tab = v; S.emp = null; S.form = null; paint(); window.scrollTo(0, 0); }, close, okfail: () => { S.fail = ''; paint(); },
    back: () => { S.emp = null; paint(); }, openemp: v => { if (S.tab !== 'report') S.month = ym(now()); S.tab = 'report'; S.emp = v; paint(); window.scrollTo(0, 0); },
    mon: v => { S.month = addM(S.month, +v); paint(); loadMonth(S.month).then(() => { S.online = true; draw(); }, () => { S.online = false; draw(); }); },
    in: () => { if (openOf(ses.uid) || now() - lastPunch < 2000) return; const t = lastPunch = now(), p = `shifts/${ym(t)}/${ses.uid}/${uidKey()}`; push('כניסה', { [p]: { in: t, inSent: SV }, ...ev('in', t) }, [p + '/in', t]); toast('נרשמה כניסה ב־' + hm(t)); },
    askout: () => { if (now() - lastPunch > 2000) open('out'); },
    out: () => { const s = openOf(ses.uid); S.dlg = null; if (!s) return paint(); const t = lastPunch = now(), p = base(s); paint(); push('יציאה', { [p + '/out']: t, [p + '/outSent']: SV, [p + '/brkStart']: null, [p + '/brkMs']: brk(s), ...ev('out', t) }, [p + '/out', t]); toast('נרשמה יציאה ב־' + hm(t)); },
    brk: () => { const s = openOf(ses.uid), t = now(); if (s) push('הפסקה', { [base(s) + '/brkStart']: t }, [base(s) + '/brkStart', t]); },
    brkend: () => { const s = openOf(ses.uid); if (s) { const b = brk(s); push('סיום הפסקה', { [base(s) + '/brkStart']: null, [base(s) + '/brkMs']: b }, [base(s) + '/brkMs', b]); } },
    abs: () => open('abs'), absadd: () => open('abs'), absdel: v => open('absdel', v), absedit: v => open('absedit', v),
    absdelok: v => { S.dlg = null; paint(); const p = `absences/${v.slice(0, 7)}/${ses.uid}/${v}`; push('ביטול דיווח', { [p]: null }, [p, null]); },
    absok: v => { const [u, d] = v.split('|'); return mw({ [`absences/${d.slice(0, 7)}/${u}/${d}/status`]: 'approved' }, 'אושר'); },
    absno: v => { const [u, d] = v.split('|'); return mw({ [`absences/${d.slice(0, 7)}/${u}/${d}`]: null }, 'הוסר'); },
    edit: v => open('edit', v), add: () => open('edit', ''), del: v => open('del', v), delok: v => mw({ [`shifts/${S.month}/${S.emp}/${v}`]: null }, 'המשמרת נמחקה'),
    addemp: () => open('addemp'), empedit: v => open('empedit', v), code: v => open('code', v), remove: v => open('remove', v),
    removeok: v => mw({ [`employees/${v}/active`]: false }, 'העובד הוסר'), restore: v => mw({ [`employees/${v}/active`]: true }, 'העובד הוחזר'),
    share: v => N.share(`היי ${D.emps[v].name}, זה קוד ההצטרפות שלך לאפליקציית שעון הנוכחות: ${D.codes[v]}\nמתקינים את האפליקציה, פותחים אותה ומזינים את הקוד.`),
    day: v => { v = +v; readSet(); const c = S.form; c.days = c.days.includes(v) ? c.days.filter(x => x !== v) : [...c.days, v].sort(); paint(); },
    xls: () => { N.save(`נוכחות ${S.month}.xlsx`, window.makeXlsx(report())); }, testn: () => N.testNotification(ses.role), pin: () => N.pin(),
    logout: () => open('logout'), logoutok: () => logout(),
    forgot: async () => { const e = root.querySelector('[name=email]').value.trim(); if (!e) { root.querySelector('.err').textContent = 'קודם כתבו את האימייל.'; return; } const r = await auth('sendOobCode', { requestType: 'PASSWORD_RESET', email: e }); root.querySelector('.err').textContent = r.s === 200 ? 'אם האימייל רשום, נשלח אליו קישור לאיפוס.' : MSG.net; }
  };
  function readSet() { const f = root.querySelector('[data-f=sett]'); Object.assign(S.form, { morning: f.morning.value, evening: f.evening.value, deduct: f.deduct.value === '1' }); }
  const fe = t => { S.busy = false; S.err = t; paint(); };
  const F = {
    join: async f => { const c = f.code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length !== 12) return fe('בקוד צריכות להיות 12 אותיות וספרות.');
      S.busy = true; f.querySelector('button').disabled = true; const r = await auth('signInWithPassword', { email: c.slice(0, 6).toLowerCase() + '@clock.example.com', password: c, returnSecureToken: true });
      if (r.s !== 200) return fe(r.s ? 'הקוד לא נכון. בדקו מול המנהל.' : MSG.net);
      setSes(r.b); try { S.busy = false; f.code.blur(); await enter(); } catch (e) { ses = null; fe(e.message === 'noemp' ? 'החשבון הזה הושבת. פנו למנהל.' : MSG[e.message] || MSG.srv); } },
    mlog: async (f, b) => { const nw = b === 'new', q = { email: f.email.value.trim(), password: f.pw.value, returnSecureToken: true }; f.querySelectorAll('button').forEach(x => { x.disabled = true; });
      let r = await auth(nw ? 'signUp' : 'signInWithPassword', q); const m = r.b && r.b.error && r.b.error.message || '';
      if (nw && /EMAIL_EXISTS/.test(m)) r = await auth('signInWithPassword', q); // הרשמה שנקטעה באמצע
      const back = t => { const k = f.email.value; fe(t); root.querySelector('[name=email]').value = k; };
      if (r.s !== 200) return back(!r.s ? MSG.net : /OPERATION_NOT_ALLOWED|CONFIGURATION/.test(m) ? 'צריך להפעיל Email/Password ב־Firebase (שלב 1 במדריך).' : /WEAK/.test(m) ? 'הסיסמה קצרה מדי.' : 'האימייל או הסיסמה לא נכונים.');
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
      const v = { in: i, brkMs: b, edited: now() }; if (o) v.out = o; else if (s && s.brkStart) v.brkStart = s.brkStart;
      const n = id || uidKey(), p = { [`shifts/${ym(i)}/${S.emp}/${n}`]: v }; if (s && ym(i) !== S.month) p[`shifts/${S.month}/${S.emp}/${id}`] = null; return mw(p, 'השעות נשמרו'); },
    addemp: async f => { const name = f.name.value.trim(), x = f.querySelector('.err'), b = f.querySelector('.btn'); if (!name) return; b.disabled = true; const c = rnd(12);
      const r = await auth('signUp', { email: c.slice(0, 6).toLowerCase() + '@clock.example.com', password: c, returnSecureToken: true }); if (r.s !== 200) { b.disabled = false; x.textContent = r.s ? MSG.srv : MSG.net; return; }
      const u = r.b.localId; if (await mw({ [`employees/${u}`]: { name, active: true }, [`codes/${u}`]: c.replace(/(.{4})(?=.)/g, '$1-') })) open('code', u); else b.disabled = false; },
    empedit: f => { const n = f.name.value.trim(); if (n) return mw({ [`employees/${f.dataset.v}/name`]: n }, 'נשמר'); },
    sett: async () => { readSet(); const c = S.form, x = { morning: c.morning, evening: c.evening, days: c.days, deduct: c.deduct }; if (!x.days.length) return toast('בחרו לפחות יום עבודה אחד'); document.activeElement.blur(); if (await mw({ settings: x }, 'ההגדרות נשמרו')) S.form = null; }
  };
  function report() {
    const m = S.month, a = [['עובד', 'ימי עבודה', 'סה״כ שעות', 'שעות (עשרוני)', 'הפסקות', 'ימי חופש', 'ימי מחלה', 'הערות']], b = [['עובד', 'תאריך', 'יום', 'כניסה', 'יציאה', 'הפסקה (דקות)', 'סה״כ', 'שעות (עשרוני)', 'הערות']], dec = ms => Math.round(ms / HR * 100) / 100;
    for (const e of inMonth()) { const q = sum(e.u, m); a.push([e.name, q.days, { h: q.ms / HR }, dec(q.ms), { h: q.brk / HR }, q.vac, q.sick, q.miss ? `חסרה יציאה: ${q.miss}` : '']);
      const R = [...shiftsOf(e.u, m).map(s => [ymd(s.in), s]), ...absOf(e.u, m).map(x => [x.d, x])].sort((x, y) => x[0] < y[0] ? -1 : 1);
      for (const [d, s] of R) { const dt = d.split('-').reverse().join('/');
        if (s.type) b.push([e.name, dt, dayName(d), '', '', '', '', '', ABS[s.type] + (s.status === 'pending' ? ' (לא אושר)' : '')]);
        else b.push([e.name, dt, dayName(d), hm(s.in), s.out ? hm(s.out) : '', Math.round((s.brkMs || 0) / MIN), s.out ? { h: net(s) / HR } : '', s.out ? dec(net(s)) : '', [!s.out && (isOpen(s) ? 'משמרת פתוחה' : 'חסרה יציאה'), s.edited && 'תוקן ידנית', late(s) && 'נשלח באיחור'].filter(Boolean).join(', ')]); } }
    return [{ name: 'סיכום ' + m, widths: [20, 11, 12, 15, 11, 11, 11, 20], rows: a }, { name: 'פירוט', widths: [20, 13, 7, 10, 10, 15, 10, 15, 26], rows: b }];
  }
  root.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && root.contains(b) && b.dataset.a) { e.preventDefault(); A[b.dataset.a](b.dataset.v); } else if (e.target.classList.contains('ov')) close(); });
  root.addEventListener('submit', e => { e.preventDefault(); F[e.target.dataset.f](e.target, e.submitter && e.submitter.value); });
  const tick = setInterval(() => { root.querySelectorAll('[data-clock]').forEach(c => { c.textContent = hm(now()); }); }, 1000);
  setInterval(() => { if (S.scr === 'main' && !document.hidden) draw(); }, 30000);
  setInterval(() => { if (S.scr === 'main' && !document.hidden && out.length) refresh(); }, 20000);
  setInterval(() => { if (S.scr === 'main' && !document.hidden) refresh(); }, 180000);

  if (!url || !key) S.scr = 'cfg'; else if (ses && ses.role) { S.scr = 'main'; refresh(); } else S.scr = 'who';
  paint();
  return { cb, refresh, tick, back: () => { if (S.dlg) close(); else if (S.emp) A.back(); else if (S.scr === 'mlog') A.go('who'); else if (S.scr === 'main' && ses.role === 'mgr' && S.tab !== 'today') A.tab('today'); else return false; return true; }, resume: () => { if (S.scr === 'main') refresh(); }, saved: ok => toast(ok ? 'הקובץ נשמר' : 'הקובץ לא נשמר') };
};
