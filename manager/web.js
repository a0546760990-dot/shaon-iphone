// שליטת מנהל ממכשיר נוסף. הכניסה באימייל ובסיסמה של המנהל, ושום פרט כניסה לא נמצא בקישור
{
  const K = 'nochehut.mgr.', root = document.getElementById('app'), hint = document.getElementById('hint');
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const desk = !ios && !/Android/i.test(navigator.userAgent); // מחשב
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
      reminders() { }, manager() { }, signedOut() { },
      askPermissions: () => { if (desk && window.Notification && Notification.permission === 'default') Notification.requestPermission(); },
      testNotification: async () => { if (!desk || !window.Notification) return; if (await Notification.requestPermission() === 'granted') new Notification('התראת בדיקה', { body: 'ככה תיראה הודעה חדשה במחשב.', icon: 'icon-192.png' }); else window._app.toast('ההתראות חסומות בדפדפן. מאשרים אותן ליד הכתובת.'); },
      note: j => { if (!desk || !document.hidden || !window.Notification || Notification.permission !== 'granted') return false; const x = JSON.parse(j), n = new Notification(x.title, { body: x.text, icon: 'icon-192.png' }); n.onclick = () => { window.focus(); n.close(); }; return true; },
      bg: desk,
      wa: t => { if (desk) window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank'); else location.href = 'whatsapp://send?text=' + encodeURIComponent(t); },
      oneShare: !desk,
      // בטלפון נפתחת רשימת האפליקציות עם הקובץ. במחשב הקובץ יורד, ונפתח וואטסאפ או מייל
      sendFile: (to, name, mime, b, title, text, mail) => {
        const u = Uint8Array.from(atob(b), c => c.charCodeAt(0)), f = new File([u], name, { type: mime });
        if (!desk && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title }).catch(() => { }); return; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        if (to === 'wa') window.open('https://web.whatsapp.com/', '_blank'); else if (to === 'mail') location.href = `mailto:${encodeURIComponent(mail)}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`;
        window._app.toast(to === 'any' ? 'הקובץ ירד לתיקיית ההורדות.' : 'הקובץ ירד. גוררים אותו מההורדות אל ההודעה.');
      },
      share: t => { if (navigator.share && !desk) navigator.share({ text: t }).catch(() => { }); else navigator.clipboard.writeText(t).then(() => window._app.toast('הועתק. מדביקים בהודעה.'), () => window._app.toast('ההעתקה נחסמה בדפדפן.')); },
      save: (n, b) => {
        if (desk) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = n; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); window._app.saved(true); return; }
        const f = new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f] }).then(() => window._app.saved(true), () => window._app.saved(false)); else window._app.saved(false);
      }
    };
    window._app = App(root, window.Native, Object.assign({}, window.CONFIG, { mode: 'mgr' }));
    if (!installed && desk) {
      const bar = (h, f) => { hint.innerHTML = `<div class="app inst"><p>${h}</p>${f ? '<button type="button" class="btn">התקנה על המחשב</button>' : ''}</div>`; if (f) hint.querySelector('button').onclick = f; };
      bar('<b>אפשר להתקין את התוכנה על המחשב.</b> פותחים את הדף בכרום או באדג׳, ולוחצים על סמל ההתקנה בקצה שורת הכתובת.');
      addEventListener('beforeinstallprompt', e => { e.preventDefault(); bar('<b>התוכנה מוכנה להתקנה.</b> היא תופיע כסמל בשולחן העבודה ותיפתח בחלון משלה.', () => { e.prompt(); }); });
      addEventListener('appinstalled', () => { hint.innerHTML = ''; });
    } else if (!installed) {
      const apk = '<p style="margin:0 0 8px"><b>באנדרואיד מומלץ להתקין את האפליקציה.</b> רק היא שולחת התראה כשעובד נכנס או יוצא.</p><a class="lnk" href="shaon-nochehut.apk?v=24" download style="background:var(--ink);color:#fff;border-radius:10px;text-decoration:none">הורדת האפליקציה</a><p class="mut" style="margin:8px 0 0">אחרי ההתקנה פותחים אותה ולוחצים למטה ״אני המנהל״.</p>';
      const show = (h, f) => { hint.innerHTML = `<div class="app" style="min-height:0"><main class="nar" style="padding-bottom:0"><div class="card">${apk}<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">${h}</div></main></div>`; if (f) hint.querySelector('button').onclick = f; };
      show('<p class="mut" style="margin:0">בלי התקנה: בתפריט של הדפדפן (שלוש נקודות) בוחרים ״הוספה למסך הבית״.</p>');
      addEventListener('beforeinstallprompt', e => { e.preventDefault(); show('<button type="button" class="sec full">בלי התקנה: הוספה למסך הבית</button>', () => { e.prompt(); }); });
      addEventListener('appinstalled', () => { hint.innerHTML = ''; });
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) window._app.resume(); });
    addEventListener('online', () => window._app.resume());
  }
}
