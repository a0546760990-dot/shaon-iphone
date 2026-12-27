// דף המשימות של מנהל עבודה בפרויקט. הקוד מגיע בקישור, אחרי הסולמית, ולכן לא נשלח לשרת האתר
{
  const K = 'nochehut.proj.', ls = { get: k => { try { return localStorage.getItem(K + k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { localStorage.setItem(K + k, v); } catch (e) { } } };
  const root = document.getElementById('app'), hint = document.getElementById('hint');
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('project/sw.js').catch(() => { });
  // באייפון בלי manifest הסמל נשמר עם הכתובת המלאה, כולל הקוד
  if (!ios) { const l = document.createElement('link'); l.rel = 'manifest'; l.href = 'project/manifest.json'; document.head.appendChild(l); }
  let code = location.hash.slice(1); try { code = decodeURIComponent(code); } catch (e) { } code = code.replace(/[^A-Za-z0-9א-ת -]/g, '').trim();
  if (code && code !== ls.get('code')) { ['ses', 'cache', 'out'].forEach(k => ls.set(k, '')); ls.set('code', code); } // קישור של פרויקט אחר
  window.Native = {
    web: true, get: ls.get, set: ls.set,
    http: async (id, m, u, b) => {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 15000); let s = 0, x = '';
      try { const r = await fetch(u, { method: m, body: b || undefined, headers: b ? { 'Content-Type': 'application/json' } : {}, signal: c.signal, cache: 'no-store' }); x = await r.text(); s = r.status; } catch (e) { s = 0; }
      clearTimeout(t); window._app.cb(id, s, x);
    },
    reminders() { }, manager() { }, signedOut() { }, askPermissions() { }, testNotification() { }, share() { }, save() { }
  };
  window._app = App(root, window.Native, Object.assign({}, window.CONFIG, { mode: 'proj', code: code || ls.get('code') }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) window._app.resume(); });
  addEventListener('online', () => window._app.resume());
  addEventListener('hashchange', () => location.reload());
  if (!installed) {
    const show = (h, f) => { hint.innerHTML = `<div class="app" style="min-height:0"><main class="nar" style="padding-bottom:0"><div class="card">${h}</div></main></div>`; if (f) hint.querySelector('button').onclick = f; };
    const manual = ios ? '<b>להוספה למסך הבית</b><p class="mut" style="margin:6px 0 0">פותחים בספארי, לוחצים על כפתור השיתוף (ריבוע עם חץ למעלה) ובוחרים ״הוספה למסך הבית״.</p>' : '<b>להוספה למסך הבית</b><p class="mut" style="margin:6px 0 0">פותחים את התפריט של הדפדפן (שלוש נקודות) ובוחרים ״הוספה למסך הבית״.</p>';
    show(manual);
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); show('<button type="button" class="btn full">הוספה למסך הבית</button>', () => { e.prompt(); }); });
    addEventListener('appinstalled', () => { hint.innerHTML = ''; });
  }
}
