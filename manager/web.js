// שליטת מנהל ממכשיר נוסף. הכניסה באימייל ובסיסמה של המנהל, ושום פרט כניסה לא נמצא בקישור
{
  const K = 'nochehut.mgr.', root = document.getElementById('app'), hint = document.getElementById('hint');
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('manager/sw.js').catch(() => { });
  if (ios && !installed) {
    // באייפון הכניסה נשמרת רק באפליקציה שבמסך הבית, ולכן קודם מוסיפים
    root.innerHTML = `<main class="nar"><div style="height:4vh"></div><img src="icon-180.png" alt="" width="84" height="84" style="border-radius:19px"><h1 style="font-size:28px;margin:12px 0">כניסת מנהל באייפון</h1>
      <div class="card"><p>1. בספארי לוחצים על כפתור השיתוף (ריבוע עם חץ למעלה), בוחרים ״הוספה למסך הבית״ ומאשרים.</p><p style="margin:0">2. פותחים את הסמל ״ניהול א.פ״ במסך הבית ונכנסים עם האימייל והסיסמה של המנהל.</p></div></main>`;
  } else {
    window.Native = {
      web: true, get: k => { try { return localStorage.getItem(K + k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { localStorage.setItem(K + k, v); } catch (e) { } },
      http: async (id, m, u, b) => {
        const c = new AbortController(), t = setTimeout(() => c.abort(), 15000); let s = 0, x = '';
        try { const r = await fetch(u, { method: m, body: b || undefined, headers: b ? { 'Content-Type': 'application/json' } : {}, signal: c.signal, cache: 'no-store' }); x = await r.text(); s = r.status; } catch (e) { s = 0; }
        clearTimeout(t); window._app.cb(id, s, x);
      },
      reminders() { }, manager() { }, signedOut() { }, askPermissions() { }, testNotification() { },
      wa: t => { location.href = 'whatsapp://send?text=' + encodeURIComponent(t); },
      share: t => { if (navigator.share) navigator.share({ text: t }).catch(() => { }); },
      save: (n, b) => {
        const f = new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f] }).then(() => window._app.saved(true), () => window._app.saved(false)); else window._app.saved(false);
      }
    };
    window._app = App(root, window.Native, Object.assign({}, window.CONFIG, { mode: 'mgr' }));
    if (!installed) {
      const apk = '<p style="margin:0 0 8px"><b>באנדרואיד מומלץ להתקין את האפליקציה.</b> רק היא שולחת התראה כשעובד נכנס או יוצא.</p><a class="lnk" href="shaon-nochehut.apk?v=15" download style="background:var(--ink);color:#fff;border-radius:10px;text-decoration:none">הורדת האפליקציה</a><p class="mut" style="margin:8px 0 0">אחרי ההתקנה פותחים אותה ולוחצים למטה ״אני המנהל״.</p>';
      const show = (h, f) => { hint.innerHTML = `<div class="app" style="min-height:0"><main class="nar" style="padding-bottom:0"><div class="card">${apk}<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">${h}</div></main></div>`; if (f) hint.querySelector('button').onclick = f; };
      show('<p class="mut" style="margin:0">בלי התקנה: בתפריט של הדפדפן (שלוש נקודות) בוחרים ״הוספה למסך הבית״.</p>');
      addEventListener('beforeinstallprompt', e => { e.preventDefault(); show('<button type="button" class="sec full">בלי התקנה: הוספה למסך הבית</button>', () => { e.prompt(); }); });
      addEventListener('appinstalled', () => { hint.innerHTML = ''; });
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) window._app.resume(); });
    addEventListener('online', () => window._app.resume());
  }
}
