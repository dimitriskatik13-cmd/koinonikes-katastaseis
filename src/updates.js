// Independent from the activity runtime: a failed check never blocks a story.
const current = document.querySelector('meta[name="app-version"]').content;
const notice = document.querySelector('#update-notice');
const status = document.querySelector('#update-status');
const refresh = document.querySelector('#refresh-app');
const apply = document.querySelector('#apply-update');
let latest = current, dismissed = null, lastCheck = 0, checking = false, refreshing = false;
let requestNumber = 0;
const valid = version => typeof version === 'string' && /^\d{8}\.\d{1,4}$/.test(version);
const newer = (a, b) => {
  const [ad, an] = a.split('.').map(Number), [bd, bn] = b.split('.').map(Number);
  return ad > bd || (ad === bd && an > bn);
};
function freshUrl(path) {
  const url = new URL(path, location.href);
  url.searchParams.set('_check', `${Date.now()}-${++requestNumber}`);
  return url;
}
async function request(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {cache:'no-store', credentials:'same-origin', signal:controller.signal});
    if (!response.ok) throw new Error('network');
    return await response.text();
  } finally { clearTimeout(timeout); }
}
const versionOf = html => new DOMParser().parseFromString(html,'text/html').querySelector('meta[name="app-version"]')?.content;
async function getVersion() {
  const data = JSON.parse(await request(freshUrl('version.json')));
  if (!valid(data.version)) throw new Error('version');
  return data.version;
}
function showAvailable(version) {
  if (!newer(version, current)) return;
  latest = version;
  status.textContent = 'Υπάρχει νεότερη έκδοση. Πάτησε «Ανανέωση» όταν είσαι έτοιμος.';
  if (dismissed !== version) notice.hidden = false;
}
async function check(force=false) {
  if (checking || refreshing || document.hidden || (!force && Date.now()-lastCheck < 60000)) return;
  checking = true; lastCheck = Date.now();
  try { showAvailable(await getVersion()); }
  catch { /* Offline/startup failures must not interrupt the activity. */ }
  finally { checking = false; }
}
// Η σελίδα ανοίγει από την αποθήκη του service worker. Πριν φύγουμε από την τωρινή,
// περιμένουμε να αποθηκευτεί ολόκληρη η νέα έκδοση, αλλιώς θα ξανάνοιγε η παλιά.
async function installRelease(wanted) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('network')), 30000); });
  try { await Promise.race([storeRelease(wanted), limit]); }
  finally { clearTimeout(timer); }
}
async function storeRelease(wanted) {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration?.active) return;
  await registration.update();
  // Ο ενεργός μπορεί να είναι ήδη ο νέος, αλλά να μην έχει τελειώσει την ενεργοποίηση.
  const worker = registration.installing || registration.waiting || registration.active;
  await new Promise((resolve, reject) => {
    const settle = () => {
      if (worker.state === 'activated') resolve();
      if (worker.state === 'redundant') reject(new Error('network'));
    };
    worker.addEventListener('statechange', settle);
    settle();
  });
  const stored = await caches.match('index.html');
  if (stored && versionOf(await stored.text()) !== wanted) throw new Error('deploying');
}
async function refreshApp(event) {
  event.preventDefault();
  if (refreshing) return;
  refreshing = true; refresh.setAttribute('aria-disabled','true'); apply.disabled = true;
  status.textContent = 'Ελέγχουμε τη σύνδεση και τη νεότερη έκδοση…';
  notice.querySelector('p').textContent = status.textContent;
  try {
    const remote = await getVersion();
    const wanted = newer(remote, current) ? remote : current;
    const destination = new URL(location.href);
    destination.searchParams.set('v', wanted);
    destination.searchParams.set('_refresh', `${Date.now()}-${++requestNumber}`);
    // Verify that the new document is deployed before leaving a working session.
    const html = await request(destination);
    if (versionOf(html) !== wanted) throw new Error('deploying');
    await installRelease(wanted);
    // Η λήψη μπορεί να αργήσει. Ξανανοίγει η οθόνη που βλέπει τώρα το παιδί, όχι εκείνη του πατήματος.
    destination.hash = location.hash;
    location.replace(destination.href);
  } catch(error) {
    const message = error.message === 'deploying'
      ? 'Η ενημέρωση δεν είναι ακόμη έτοιμη. Δοκίμασε ξανά σε λίγο.'
      : 'Δεν έγινε ανανέωση. Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.';
    status.textContent = message;
    notice.querySelector('p').textContent = message;
    refreshing = false; refresh.removeAttribute('aria-disabled'); apply.disabled = false;
  }
}
refresh.addEventListener('click', refreshApp);
apply.addEventListener('click', refreshApp);
document.querySelector('#dismiss-update').addEventListener('click', () => {
  dismissed = latest; notice.hidden = true;
  // Dismissing a notice must not leave keyboard focus on a hidden button.
  document.querySelector('main').focus({preventScroll:true});
});
// Service worker: offline λειτουργία. Η νέα έκδοση κατεβαίνει στο παρασκήνιο και
// παίρνει τον έλεγχο· τότε ξαναελέγχουμε το version.json ώστε να βγει η ειδοποίηση.
// Το σήμα app-current λέει ότι η σύνδεση απαντά και δεν εκκρεμεί νέα έκδοση. Μόνο τότε κατεβαίνουν εικόνες από πριν:
// ένα αίτημα που κολλά σε κακό Wi-Fi θα κρατούσε ενεργό τον παλιό service worker και θα καθυστερούσε τη νέα έκδοση.
const announceCurrent = () => window.dispatchEvent(new Event('app-current'));
async function whenCurrent(registration) {
  const worker = registration.installing || registration.waiting;
  if (worker) await new Promise(resolve => {
    const settle = () => { if (['activated','redundant'].includes(worker.state)) resolve(); };
    worker.addEventListener('statechange', settle); settle();
  });
  announceCurrent();
}
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
if ('serviceWorker' in navigator && !LOCAL_HOSTS.includes(location.hostname)) {
  navigator.serviceWorker.addEventListener('controllerchange', () => check(true));
  window.addEventListener('load', async () => {
    let registration;
    try { registration = await navigator.serviceWorker.register('sw.js'); } catch { announceCurrent(); return; }
    const update = () => registration.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
    // Χωρίς καθόλου σύνδεση διαβάζονται όσες εικόνες είναι ήδη αποθηκευμένες.
    registration.update().then(() => whenCurrent(registration), () => { if (!navigator.onLine) announceCurrent(); });
  });
} else window.addEventListener('load', announceCurrent);
window.addEventListener('pageshow', event => { if (event.persisted) check(true); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
window.addEventListener('online', () => check(true));
setTimeout(() => check(), 1500);
