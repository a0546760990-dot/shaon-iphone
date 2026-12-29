// מחליף באייפון את החלק של אנדרואיד
{
  const root = document.getElementById('app');
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  // בטלפון שחוסם התקנה אפשר לעבוד מהדפדפן: ?web=1. הבחירה נשמרת בטלפון
  let inWeb = /[?&]web=1/.test(location.search); try { if (inWeb) localStorage.setItem('nochehut.inweb', '1'); else inWeb = !ios && localStorage.getItem('nochehut.inweb') === '1'; } catch (e) { }
  if (!installed && !inWeb && !ios) {
    // באנדרואיד מתקינים את האפליקציה עצמה
    root.innerHTML = `<main class="nar"><div style="height:4vh"></div><img src="icon-180.png" alt="" width="84" height="84" style="border-radius:19px"><h1 style="font-size:28px;margin:12px 0">שעון נוכחות לאנדרואיד</h1>
      <div class="card"><p>מורידים את הקובץ, פותחים אותו ומאשרים התקנה. אחר כך כותבים את מספר הטלפון שלכם.</p><a class="lnk" href="shaon-nochehut.apk?v=16" download style="background:var(--ink);color:#fff;border-radius:10px;text-decoration:none">הורדת האפליקציה</a></div>
      <div class="card" style="margin-top:12px"><b>ההתקנה נחסמת?</b><p style="margin:6px 0 12px">אפשר לעבוד בלי להתקין. זו אותה אפליקציה, עם סמל על מסך הבית.</p><a class="lnk" href="?web=1" style="border:1px solid var(--ink);border-radius:10px;text-decoration:none">המשך בלי התקנה</a></div></main>`;
  } else if (!installed && !inWeb) {
    // הקוד נשמר רק באפליקציה שבמסך הבית, ולכן קודם מתקינים
    root.innerHTML = `<main class="nar"><div style="height:4vh"></div><img src="icon-180.png" alt="" width="84" height="84" style="border-radius:19px"><h1 style="font-size:28px;margin:12px 0">התקנה באייפון</h1>
      <div class="card" style="margin-bottom:12px"><b>1. אפליקציה במסך הבית</b><p style="margin:6px 0 0">בספארי לוחצים על כפתור השיתוף (ריבוע עם חץ למעלה), בוחרים ״הוספה למסך הבית״ ומאשרים.</p><p style="margin:6px 0 0">יוצאים למסך הבית, פותחים מהסמל החדש וכותבים את מספר הטלפון, או את הסיסמה שקיבלתם.</p></div>
      <div class="card"><b>2. תזכורות</b><p class="mut">כניסה ב־8:40 ויציאה ב־17:00, בימים א עד ה. בחלון שנפתח בוחרים להוסיף ליומן.</p><a class="lnk" href="reminders.ics" style="background:var(--ink);color:#fff;border-radius:10px;text-decoration:none">הוספת התזכורות ליומן</a></div></main>`;
  } else {
    const K = 'nochehut.';
    window.Native = {
      web: true,
      get: k => localStorage.getItem(K + k) || '',
      set: (k, v) => localStorage.setItem(K + k, v),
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
    window._app = App(root, window.Native, window.CONFIG);
    if (!installed) {
      const h = document.createElement('div'); document.body.insertBefore(h, root);
      const show = (t, f) => { h.innerHTML = `<div class="app" style="min-height:0"><main class="nar" style="padding-bottom:0"><div class="card">${t}</div></main></div>`; if (f) h.querySelector('button').onclick = f; };
      show('<b>להוספה למסך הבית</b><p class="mut" style="margin:6px 0 0">פותחים את התפריט של הדפדפן (שלוש נקודות) ובוחרים ״הוספה למסך הבית״.</p>');
      addEventListener('beforeinstallprompt', e => { e.preventDefault(); show('<button type="button" class="btn full">הוספה למסך הבית</button>', () => { e.prompt(); }); });
      addEventListener('appinstalled', () => { h.innerHTML = ''; });
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) window._app.resume(); });
    addEventListener('online', () => window._app.resume());
  }
}
