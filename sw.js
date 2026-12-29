/* ─────────────────────────────────────────────────────────────────────────────
   Service worker — offline λειτουργία και ενημερώσεις για το «Κοινωνικές καταστάσεις».
   Στην εγκατάσταση αποθηκεύει τη σελίδα, τον κώδικα, τα κείμενα, τις
   γραμματοσειρές και τις εικόνες των κατηγοριών. Οι εικόνες των ιστοριών
   (δεκάδες MB) αποθηκεύονται όταν ανοίγει η κάθε ιστορία, οπότε offline
   ανοίγουν οι ιστορίες που έχουν ήδη προβληθεί. Η σελίδα ανοίγει από την
   αποθήκη, χωρίς αναμονή δικτύου· η νέα έκδοση κατεβαίνει ολόκληρη στο παρασκήνιο.
   Κάθε εικόνα ιστορίας έχει στη διεύθυνση το αποτύπωμά της (?h=, scripts/build_content.py),
   ώστε μια διορθωμένη εικόνα να αντικαθιστά την παλιά και οι υπόλοιπες να μένουν.
   Το VERSION και τις εκδόσεις της λίστας τα γράφει το scripts/set_release_version.py
   σε κάθε δημοσίευση, μαζί με το version.json της ειδοποίησης.
   ───────────────────────────────────────────────────────────────────────────── */
const VERSION = 'koinonikes-20261229.1';
const CACHE = `synoida-koinonikes-${VERSION}`;
const RUNTIME = 'synoida-koinonikes-runtime';
const HOME = new URL('./', self.location.href).pathname;
const PAGES = [HOME, `${HOME}index.html`];

const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'apple-touch-icon-v2.png',
  'assets/icons/synoida-32-v2.png',
  'assets/icons/synoida-192-v2.png',
  'assets/icons/synoida-512-v2.png',
  'styles/app.css?v=20261229.1',
  'styles/shared-ui.css?v=20261229.1',
  'styles/cards-3d.css?v=20261229.1',
  'src/app.js?v=20261229.1',
  'src/engine.js?v=20261229.1',
  'src/preload.js?v=20261229.1',
  'src/updates.js?v=20261229.1',
  'data/scenarios.json?v=20261229.1',
  'assets/logo-apps.webp',
  'assets/fonts/Comfortaa.woff2',
  'assets/fonts/Inter.woff2',
  'assets/categories/small/place-home.webp',
  'assets/categories/small/place-park.webp',
  'assets/categories/small/place-school.webp',
];

// Ολόκληρη η έκδοση ή τίποτα. Αν ο server δίνει ακόμη την παλιά σελίδα, η εγκατάσταση
// αποτυγχάνει, μένει η προηγούμενη έκδοση και ξαναδοκιμάζεται στο επόμενο άνοιγμα.
async function fill() {
  const cache = await caches.open(CACHE);
  // cache:'no-cache' → πάντα επαλήθευση με τον server, όχι από την HTTP cache.
  await cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'no-cache' })));
  for (const page of ['index.html', './']) {
    const html = await (await cache.match(page)).text();
    if (!html.includes(`name="app-version" content="${VERSION.replace('koinonikes-', '')}"`)) throw new Error('old page');
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(fill().then(() => self.skipWaiting()));
});

// Πρώτα αποθηκεύεται η νέα εικόνα και μετά φεύγουν οι προηγούμενες εκδοχές της, και μόνο αν
// είναι αυτή που ζητά η τωρινή έκδοση: μια παλιά ανοιχτή καρτέλα δεν σβήνει τη διορθωμένη.
async function keep(req, res) {
  const runtime = await caches.open(RUNTIME);
  await runtime.put(req, res);
  const url = new URL(req.url);
  if (!url.searchParams.has('h')) return;
  const bank = await caches.open(CACHE).then((c) => c.match(ASSETS.find((a) => a.startsWith('data/scenarios.json'))));
  if (!bank || !(await bank.clone().text()).includes(`"${url.pathname.replace(HOME, '')}${url.search}"`)) return;
  for (const old of await runtime.keys()) {
    if (old.url !== req.url && new URL(old.url).pathname === url.pathname) await runtime.delete(old);
  }
}

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('synoida-koinonikes-') && k !== CACHE && k !== RUNTIME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.cache === 'no-store' || req.cache === 'reload') return;
  if (req.mode === 'navigate') {
    // Η σελίδα και ο κώδικάς της έρχονται πάντα από την ίδια έκδοση: ανοίγει αμέσως από την
    // αποθήκη. Άλλες σελίδες της ίδιας διεύθυνσης (π.χ. λίστες ελέγχου) δεν τις αγγίζουμε.
    if (!PAGES.includes(new URL(req.url).pathname)) return;
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const page = await cache.match('index.html') || await cache.match('./');
      if (page) return page;
      // Η συσκευή έσβησε την αποθήκη: ξαναγεμίζει στο παρασκήνιο.
      e.waitUntil(fill().catch(() => {}));
      return fetch(req);
    })());
    return;
  }
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.status === 200 && res.type === 'basic') {
        const copy = res.clone();
        e.waitUntil(keep(req, copy).catch(() => {}));
      }
      return res;
    }).catch(async (error) => {
      // Χωρίς σύνδεση, καλύτερα η προηγούμενη εκδοχή μιας εικόνας παρά κενό.
      const older = req.url.includes('/assets/') && await caches.match(req, { ignoreSearch: true });
      if (older) return older;
      throw error;
    }))
  );
});
