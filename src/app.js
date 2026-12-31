import { shuffleChoices, findChoice, nextScene, noteForLayout } from './engine.js?v=20261231.1';
import { createScenePreloader, createTilePreloader, savingData } from './preload.js?v=20261231.1';

const main = document.querySelector('main');
const settings = document.querySelector('#settings');
const e = value => String(value).replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const paths = {
  home:'M3 11 12 3l9 8M5 10v10h5v-6h4v6h5V10',
  school:'M3 21V9l9-6 9 6v12H3ZM9 21v-6h6v6M7 10h.01M17 10h.01M12 8h.01',
  outside:'M12 3 5 12h4l-5 6h7v4h2v-4h7l-5-6h4L12 3Z',
  settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
  refresh:'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
  next:'M4 12h16m-6-6 6 6-6 6',
  back:'M20 12H4m6-6-6 6 6 6',
  picture:'M4 4h16v16H4V4Zm0 12 5-5 4 4 3-3 4 4M15 8h.01',
  review:'M6 3h12v18H6V3Zm3 5h6M9 12h6M9 16h4',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${name==='settings'?'<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="15" cy="7" r="2.5"/><circle cx="9" cy="17" r="2.5"/>':`<path d="${paths[name] || paths.picture}"/>`}</svg>`;
const theme = {home:['#8dc63f','#f3f8e9','#547f1a'],school:['#00aeef','#edf9fe','#08779f'],outside:['#f7941d','#fff4e7','#986011']};
const color = category => {const t=theme[category];return `--accent:${t[0]};--soft:${t[1]};--accent-dark:${t[2]}`;};
const button = (action, label, cls='', symbol='', extra='') => `<button class="btn ${cls}" data-action="${action}" ${extra}>${symbol?icon(symbol):''}<span class="btn-label">${e(label)}</span></button>`;
const media = (text, kind='scene', src=null, large=null) => src
  ? `<div class="media-container" data-kind="${kind}"><button type="button" class="scene-media with-art" data-media="${kind}" data-action="zoom" data-src="${e(large||src)}" data-caption="${e(text)}" aria-label="Μεγέθυνση: ${e(text)}"><img src="${e(src)}" data-source="${e(src)}" alt="${e(text)}" decoding="async" width="480" height="480"><span class="zoom-hint" aria-hidden="true">⤢</span></button><div class="media-recovery" role="status" hidden><p>Δεν φορτώθηκε η εικόνα.</p><button class="btn neutral" type="button" data-action="retry-image">Δοκίμασε ξανά</button></div></div>`
  : `<div class="scene-media" data-media="${kind}" role="img" aria-label="${e(text)}. Η εικόνα δεν έχει δημιουργηθεί ακόμη."><div class="media-mark">${icon('picture')}</div><span>Η εικόνα θα προστεθεί</span></div>`;
const editorialMode = ['127.0.0.1','localhost','[::1]'].includes(location.hostname);
const categoryImages = {home:'place-home',school:'place-school',outside:'place-park'};
let bank, scene, layout = [], selected = null, route = 'home', category = null;
const previousLayouts = new Map();
const seenScenes = new Set();
const DEFAULT_PREFERENCES = {feedback:false, notes:false, large:false, captions:true};
const PREFERENCES_KEY = 'synoida-koinonikes-settings';
const PREFERENCE_SWITCHES = [['show-feedback','feedback'],['show-notes','notes'],['large-text','large'],['show-captions','captions']];
const preferences = {...DEFAULT_PREFERENCES};
// Οι ρυθμίσεις μένουν στη συσκευή. Άγνωστες ή χαλασμένες τιμές αγνοούνται.
try {
  const saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY)) || {};
  for (const key of Object.keys(preferences)) if (typeof saved[key] === 'boolean') preferences[key] = saved[key];
} catch {}
function applyPreferences() {
  for (const [id,key] of PREFERENCE_SWITCHES) document.getElementById(id).checked = preferences[key];
  document.body.classList.toggle('large-text',preferences.large);
  document.body.classList.toggle('hide-captions',!preferences.captions);
  document.querySelector('#reset-settings').disabled = Object.keys(preferences).every(key => preferences[key] === DEFAULT_PREFERENCES[key]);
}
function changePreferences(change) {
  Object.assign(preferences, change);
  try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences)); } catch {}
  applyPreferences();
  if (route === 'scene' && scene) { const top=main.closest('.screen').scrollTop; showScene(); freshScreen(top); }
}
const scenePreloader = createScenePreloader();
const tilePreloader = createTilePreloader();
// Όσες κάρτες φαίνονται μαζί στην πρώτη οθόνη μιας κατηγορίας, και με το iPad όρθιο.
const FIRST_TILES = 12;
let current = false;
window.addEventListener('app-current',()=>{current=true;if(bank&&route==='home')preloadTiles();});
function preloadTiles() {
  if (!current) return;
  const lists = bank.categories.map(c=>bank.scenes.filter(s=>s.category===c.id&&s.sceneImage).map(s=>s.sceneImage));
  // Εναλλάξ από κάθε κατηγορία: όποια κι αν ανοίξει πρώτη, έχει ήδη τις επάνω σειρές.
  tilePreloader.start(Array.from({length:FIRST_TILES},(_,i)=>lists.map(list=>list[i])).flat().filter(Boolean));
}

const picture = document.querySelector('#picture-large');
const pictureRecovery = document.querySelector('#picture-recovery');
const pictureLoading = document.querySelector('#picture-loading');
let pictureTimer;
const cardTimers = new Map();
const cardFocus = new WeakSet();
function clearCardTimers() {
  for (const timer of cardTimers.values()) clearTimeout(timer);
  cardTimers.clear();
}
function watchCard(img) {
  clearTimeout(cardTimers.get(img));
  if (img.complete && img.naturalWidth > 0) return;
  cardTimers.set(img,setTimeout(()=>cardFailed(img),12000));
}
function retryUrl(source) {
  const url = new URL(source, location.href);
  url.searchParams.set('retry', Date.now());
  return url.href;
}
function cardFailed(img) {
  clearTimeout(cardTimers.get(img));
  cardTimers.delete(img);
  const container = img.closest('.media-container');
  if (!container || !img.isConnected) return;
  container.querySelector('.scene-media').hidden = true;
  const recovery = container.querySelector('.media-recovery');
  recovery.hidden = false;
  recovery.querySelector('p').textContent = 'Δεν φορτώθηκε η εικόνα. Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.';
  recovery.querySelector('button').disabled = false;
  if (cardFocus.has(img)) {
    cardFocus.delete(img);
    recovery.querySelector('button').focus({preventScroll:true});
  }
}
function pictureFailed() {
  if (!picture.dataset.source) return;
  clearTimeout(pictureTimer);
  picture.hidden = true;
  pictureLoading.hidden = true;
  pictureRecovery.hidden = false;
}
function loadPicture(source, retry=false) {
  clearTimeout(pictureTimer);
  if (document.activeElement.id === 'retry-picture') document.querySelector('#close-picture').focus({preventScroll:true});
  picture.dataset.source = source;
  picture.hidden = true;
  pictureRecovery.hidden = true;
  pictureLoading.hidden = false;
  pictureTimer = setTimeout(pictureFailed, 12000);
  picture.src = retry ? retryUrl(source) : source;
}
// Image errors do not bubble, so capture them before a broken image is left on screen.
main.addEventListener('error', event => {
  if (event.target.matches('.scene-media img')) cardFailed(event.target);
  else if (event.target.matches('.category-image,.tile-image')) event.target.hidden = true;
}, true);
main.addEventListener('load', event => {
  const img = event.target;
  if (img.matches('.tile-image')) { img.decode().catch(()=>{}).then(()=>img.parentElement?.classList.remove('is-loading')); return; }
  if (!img.matches('.scene-media img')) return;
  clearTimeout(cardTimers.get(img));
  cardTimers.delete(img);
  const container = img.closest('.media-container');
  const retry = container.querySelector('[data-action="retry-image"]');
  const restoreFocus = document.activeElement === retry || cardFocus.has(img);
  cardFocus.delete(img);
  container.querySelector('.scene-media').hidden = false;
  container.querySelector('.media-recovery').hidden = true;
  if (restoreFocus) container.querySelector('.scene-media').focus({preventScroll:true});
}, true);
picture.addEventListener('error', () => {
  if (picture.complete && !picture.naturalWidth) pictureFailed();
});
picture.addEventListener('load', () => {
  if (!picture.dataset.source || !picture.naturalWidth || picture.currentSrc !== picture.src) return;
  clearTimeout(pictureTimer);
  const restoreFocus = document.activeElement.id === 'retry-picture';
  picture.hidden = false;
  pictureLoading.hidden = true;
  pictureRecovery.hidden = true;
  if (restoreFocus) document.querySelector('#close-picture').focus({preventScroll:true});
});
document.querySelector('#retry-picture').onclick = () => {
  if (picture.dataset.source) loadPicture(picture.dataset.source, true);
};
// Keep keyboard traversal inside the active modal, including the last control.
for (const dialog of [settings, document.querySelector('#picture-dialog')]) {
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const controls = [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]')]
      .filter(node => node.getClientRects().length > 0);
    const first = controls[0], last = controls.at(-1);
    if (!first) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  });
}

function categoryLabel(id) { return bank.categories.find(c=>c.id===id)?.label || ''; }
function toolbar(extra='') {
  return `<nav class="toolbar" aria-label="Χειρισμοί"><div class="toolbar-start">${button('home','Αρχική','neutral home-btn','home','id="home"')}${button('settings','Ρυθμίσεις','neutral settings-btn','settings')}</div><img class="bar-logo" src="assets/logo-apps.webp" alt="ΣΥΝΟΙΔΑ apps"><div class="toolbar-end">${extra}</div></nav>`;
}
function go(hash) {
  
  if(location.hash===`#${hash}`) loadRoute();
  else location.hash=hash;
}
// Το Safari δείχνει το πάτημα (:active) μόνο όταν υπάρχει ακροατής αφής.
document.addEventListener('touchstart',()=>{},{passive:true});
// Στο iPad ένα άγγιγμα που κρατά λίγο παραπάνω «σηκώνει» την εικόνα σαν αρχείο. Βλ. και styles/app.css.
document.addEventListener('dragstart',event=>event.preventDefault());
// Δύο δάχτυλα μεγέθυναν ολόκληρη τη σελίδα και άφηναν κουμπιά έξω από την οθόνη. Βλ. και touch-action στο styles/app.css.
document.addEventListener('gesturestart',event=>event.preventDefault());
function showHome() {
  main.innerHTML=`<section class="home"><h1>Τι μπορώ να κάνω;</h1><p class="home-sub">Μικρές ιστορίες. Διαφορετικές επιλογές.</p><p class="section-label">Πού θα πάμε σήμερα;</p><div class="categories">${bank.categories.map(c=>`<button class="category" data-action="category" data-category="${c.id}"><img class="category-image" src="assets/categories/small/${categoryImages[c.id]}.webp" alt="" width="320" height="320"><strong>${e(c.label)}</strong><small>${bank.scenes.filter(s=>s.category===c.id).length} καταστάσεις</small></button>`).join('')}</div><div class="home-bottom">${button('settings','Ρυθμίσεις','neutral','settings')}</div></section>`;
}
function tile(s, i) {
  const ready=tilePreloader.has(s.sceneImage);
  const art=s.sceneImage?`<img class="tile-image" src="${e(s.sceneImage)}" alt="" loading="${savingData()?'lazy':'eager'}" fetchpriority="${i<FIRST_TILES?'high':'low'}" decoding="${ready?'sync':'async'}" width="480" height="480">`:'';
  return `<button class="story-tile" style="${color(s.category)}" data-action="scene" data-id="${s.id}"><span class="tile-art${ready?'':' is-loading'}">${art}</span><span class="tile-title"><span class="tile-number">${i+1}</span><strong>${e(s.title)}</strong></span></button>`;
}
function renderCategoryTiles() {
  const scenes=bank.scenes.filter(s=>s.category===category);
  document.querySelector('#story-grid').innerHTML=scenes.map((s,i)=>tile(s,i)).join('');
}
function showCategory() {
  main.innerHTML=toolbar(button('random','Τυχαία κατάσταση','new','refresh'))+`<h1 class="page-title">${e(categoryLabel(category))}</h1><p class="eyebrow">Διάλεξε μια ιστορία για να ξεκινήσουμε.</p><div id="story-grid" class="story-grid"></div>`;
  renderCategoryTiles();
}
function notes(s) {
  return `<aside class="notes"><h2>Για τον θεραπευτή</h2><p><strong>Στόχος:</strong> ${e(s.goal)}</p><p>${e(noteForLayout(s.teacherNote,layout))}</p>${s.rankReview?'<p class="review-flag">Η διαβάθμιση των δύο αποδεκτών λύσεων χρειάζεται ειδική συζήτηση πριν οριστικοποιηθεί.</p>':''}${s.safetyNote?`<p>${e(s.safetyNote)}</p>`:''}<p><strong>Συζήτηση:</strong> ${e(s.discussionPrompt)}</p><p>Αρχές: ${s.sourcePrinciples.join(', ')}. Πρωτότυπο προσχέδιο προς επιβεβαίωση.</p></aside>`;
}
// Στο iPad, όταν η σελίδα είχε κυλήσει και άλλαζε το περιεχόμενο, η οθόνη έμενε κατεβασμένη ενώ ο browser
// νόμιζε ότι είναι στην κορυφή, και τα πατήματα έπεφταν πιο κάτω από το κουμπί. Κάθε οθόνη παίρνει
// καινούργια περιοχή κύλισης, οπότε δεν υπάρχει παλιά θέση για να μείνει.
function freshScreen(top=0) {
  const old=main.closest('.screen'),screen=old.cloneNode(false);
  screen.append(...old.childNodes);old.replaceWith(screen);screen.scrollTop=top;
}
function showScene() {
  clearCardTimers();
  const items=bank.scenes.filter(s=>s.category===category);
  main.innerHTML=toolbar(button('category','Καταστάσεις','neutral','back',`data-category="${category}"`)+button('next','Νέα κατάσταση','new','refresh'))+
    `<h1 class="page-title">${e(scene.title)}</h1><p class="eyebrow">${e(categoryLabel(category))} · ${items.indexOf(scene)+1} / ${items.length}</p>`+
    (selected?outcomeMarkup():`<div class="scene-layout"><section>${media(scene.context,'scene',scene.sceneImage,scene.sceneLargeImage)}<p class="scene-context">${e(scene.context)}</p></section><section aria-labelledby="question"><h2 class="question" id="question">Τι μπορώ να κάνω;</h2><div class="choices">${layout.map((c,i)=>`<button class="choice" data-action="choose" data-choice="${c.id}"><span class="choice-num">${i+1}.</span><span>${e(c.text)}</span></button>`).join('')}</div></section></div>`)+
    (preferences.notes?notes(scene):'');
  main.querySelectorAll('.scene-media img').forEach(watchCard);
  if (!selected) scenePreloader.start(scene, main.querySelector('[data-media="scene"] img'));
}
function outcomeMarkup() {
  const choice=findChoice(scene,selected);
  const feedback={1:'Αυτή η επιλογή βοηθά να βρούμε μια λύση.',2:'Αυτή είναι επίσης μια καλή επιλογή. Μπορεί να χρειαστεί κι ένα βήμα ακόμη.',3:'Έτσι μπορεί να γίνει πιο δύσκολο να τα βρούμε.',4:'Έτσι μπορεί κάποιος να πληγωθεί ή το πρόβλημα να μεγαλώσει.'};
  return `<div class="selected-answer"><small>Διάλεξα…</small><span>${layout.indexOf(choice)+1}. ${e(choice.text)}</span></div><h2 class="outcome-title" tabindex="-1">Τι μπορεί να συμβεί;</h2><p class="outcome-sub">Δύο διαφορετικές συνέχειες. Μπορεί να γίνει κι αλλιώς.</p><div class="outcomes">${choice.outcomes.map((o,i)=>`<article class="outcome" data-outcome="${o.id}"><h3>${i===0?'Ένα ενδεχόμενο':'Ένα άλλο ενδεχόμενο'}</h3>${media(o.text,'outcome',o.image,o.largeImage)}<p>${e(o.text)}</p></article>`).join('')}</div>${preferences.feedback?`<p class="feedback">${e(scene.rankReview&&choice.rank<=2?'Αυτή είναι μια αποδεκτή επιλογή. Ας συζητήσουμε πότε βοηθά.':feedback[choice.rank])}</p>`:''}${choice.rank===4 && scene.safetyNote?'<p class="safety-line">Αν κινδυνεύει κάποιος, ζητάμε βοήθεια από έναν έμπιστο ενήλικα.</p>':''}<div class="outcome-actions">${button('retry','Δοκίμασε άλλη επιλογή','neutral','back')}${button('next','Επόμενη κατάσταση','new','next')}</div>`;
}
function renderReviewList() {
  const filter=document.querySelector('#review-category').value;
  const filtered=bank.scenes.filter(s=>!filter||s.category===filter);
  document.querySelector('#review-count').textContent=`${filtered.length} καταστάσεις · ${filtered.length*4} επιλογές · ${filtered.length*8} εκβάσεις`;
  document.querySelector('#review-list').innerHTML=filtered.map(s=>`<details class="review-item" data-review-id="${s.id}"><summary>${e(s.id)} · ${e(s.title)}</summary><div class="review-body"><p>${e(s.context)}</p><p class="review-goal"><strong>Στόχος:</strong> ${e(s.goal)}</p>${s.choices.map(c=>`<section class="review-choice"><strong>Βαθμίδα ${c.rank} · ${e(c.text)}</strong><ul>${c.outcomes.map(o=>`<li>${e(o.text)}</li>`).join('')}</ul></section>`).join('')}<p class="review-goal">${e(s.teacherNote)}</p>${s.rankReview?'<p class="review-flag">Ειδικός έλεγχος της διαβάθμισης των δύο αποδεκτών λύσεων.</p>':''}${button('scene','Δοκίμασε την κατάσταση','neutral','next',`data-id="${s.id}"`)}</div></details>`).join('')||'<p class="empty">Δεν βρέθηκε κάποια ιστορία.</p>';
}
function showReview() {
  main.innerHTML=toolbar(`<a class="btn neutral" href="docs/CONTENT-REVIEW.md" download>Λήψη κειμένων</a>`)+`<h1 class="page-title">Έλεγχος περιεχομένου</h1><div class="draft-note">Τοπικός χώρος επιμέλειας. Δεν εμφανίζεται στην τελική εφαρμογή. Ελέγχουμε τις καταστάσεις, τις επιλογές, τις εκβάσεις και τις αντίστοιχες εικόνες. Η κατάταξη εδώ φαίνεται για επιμέλεια· στο παιχνίδι οι απαντήσεις ανακατεύονται.</div><div class="filter-row"><label for="review-category">Κατηγορία</label><select id="review-category"><option value="">Όλες οι κατηγορίες</option>${bank.categories.map(c=>`<option value="${c.id}">${e(c.label)}</option>`).join('')}</select></div><p id="review-count" class="review-count" role="status"></p><div id="review-list"></div>`;
  renderReviewList();
}
// Η επιστροφή από ιστορία στη λίστα της βρίσκει τη λίστα εκεί που ήταν.
let listTop = {category:null, top:0};
function loadRoute() {
  const cameFrom=route;let top=0;
  if(route==='category') listTop={category,top:main.closest('.screen').scrollTop};
  scenePreloader.clear();tilePreloader.pause();
  clearCardTimers();
  if (settings.open) settings.close();
  if (document.querySelector('#picture-dialog').open) document.querySelector('#picture-dialog').close();
  selected=null;
  const parts=location.hash.slice(1).split('/');
  route=parts[0]||'home';
  if(route==='category'&&bank.categories.some(c=>c.id===parts[1])) {
    category=parts[1];showCategory();
    if(cameFrom!=='home'&&listTop.category===category) top=listTop.top;
  }
  else if(route==='scene'&&(scene=bank.scenes.find(s=>s.id===parts[1]))) {
    category=scene.category;seenScenes.add(scene.id);layout=shuffleChoices(scene.choices,previousLayouts.get(scene.id));
    previousLayouts.set(scene.id,layout.map(c=>c.id));showScene();
  } else if(route==='review' && editorialMode) showReview();
  else {route='home';showHome();preloadTiles();}
  document.body.dataset.route=route;
  freshScreen(top);main.focus({preventScroll:true});
}
// Δεύτερο πάτημα στο ίδιο σημείο μέσα σε 0,45 δευτ. από αλλαγή οθόνης είναι το ίδιο άγγιγμα:
// δεν απαντά στην οθόνη που μόλις άνοιξε κάτω από το δάχτυλο. Το πληκτρολόγιο (detail 0) δεν επηρεάζεται.
// Το ίδιο ισχύει για το άνοιγμα και το κλείσιμο των ρυθμίσεων και της μεγάλης εικόνας.
const SCREEN_ACTIONS=new Set(['home','category','scene','random','next','choose','retry','settings','zoom']);
const lastTap={time:-Infinity,x:0,y:0,action:''};
function rememberTap(event, action='') {
  if (event.detail) Object.assign(lastTap,{time:event.timeStamp,x:event.clientX,y:event.clientY,action});
}
function strayTap(event, action) {
  if (!event.detail||action==='retry-image') return false;
  const since=event.timeStamp-lastTap.time;
  // Όποιος ξαναπατά σκόπιμα το ίδιο κουμπί («Νέα κατάσταση») δεν χάνει πάτημα· μόνο το πολύ γρήγορο διπλό μετρά για ένα.
  const limit=action&&action===lastTap.action?300:450;
  const stray=since>=0&&since<limit&&Math.hypot(event.clientX-lastTap.x,event.clientY-lastTap.y)<48;
  // Μόνο η αλλαγή οθόνης ξεκινά τον χρόνο. Αν τον ανανέωνε και το πάτημα που αγνοείται,
  // όποιος πατά γρήγορα το ίδιο κουμπί θα έμενε κλειδωμένος.
  // Ένα κανονικό πάτημα αλλού σημαίνει ότι το προηγούμενο άγγιγμα τελείωσε.
  if (!stray) {lastTap.time=-Infinity;if (SCREEN_ACTIONS.has(action)) rememberTap(event,action);}
  return stray;
}
main.addEventListener('click',event=>{
  const target=event.target.closest('[data-action]');if(!target)return;
  const action=target.dataset.action;if(strayTap(event,action))return;
  if(action==='retry-image'){
    const container=target.closest('.media-container');
    const img=container.querySelector('img');
    if (document.activeElement === target) cardFocus.add(img);
    target.disabled=true;
    container.querySelector('.media-recovery p').textContent='Φορτώνουμε την εικόνα…';
    img.src=retryUrl(img.dataset.source);
    watchCard(img);
  }
  else if(action==='zoom'){
    picture.alt=target.dataset.caption;
    document.querySelector('#picture-caption').textContent=target.dataset.caption;
    loadPicture(target.dataset.src);
    document.querySelector('#picture-dialog').showModal();
  }
  else if(action==='home')go('home');
  else if(action==='settings'){document.body.classList.add('drawer-open');settings.showModal();}
  else if(action==='category')go(`category/${target.dataset.category}`);
  else if(action==='scene')go(`scene/${target.dataset.id}`);
  else if(action==='review')go('review');
  else if(action==='random'||action==='next'){
    const s=nextScene(bank.scenes.filter(s=>s.category===category),action==='next'?scene.id:null,seenScenes);go(`scene/${s.id}`);
  } else if(action==='choose'){
    scenePreloader.pause();
    selected=target.dataset.choice;findChoice(scene,selected);showScene();
    freshScreen();document.querySelector('.outcome-title').focus({preventScroll:true});
  } else if(action==='retry'){
    const prior=selected;selected=null;showScene();freshScreen();document.querySelector(`[data-choice="${prior}"]`).focus({preventScroll:true});
  }
});
main.addEventListener('change',event=>{if(event.target.id==='review-category')renderReviewList();});
for (const dialog of [settings, document.querySelector('#picture-dialog')]) {
  dialog.addEventListener('click',event=>{if(strayTap(event)){event.preventDefault();event.stopPropagation();}},true);
}
function closeByTap(dialog, event) {dialog.close();rememberTap(event);}
document.querySelector('#close-settings').onclick=event=>closeByTap(settings,event);
document.querySelector('#close-picture').onclick=event=>closeByTap(document.querySelector('#picture-dialog'),event);
document.querySelector('#picture-dialog').addEventListener('click',event=>{
  if (event.target!==event.currentTarget) return;
  const box=event.currentTarget.getBoundingClientRect();
  if (event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom) closeByTap(event.currentTarget,event);
});
document.querySelector('#picture-dialog').addEventListener('close',()=>{
  // A queued close event from an earlier opening must not clear a newly opened image.
  if (document.querySelector('#picture-dialog').open) return;
  clearTimeout(pictureTimer);
  delete picture.dataset.source;
  picture.removeAttribute('src');picture.alt='';picture.hidden=true;
  pictureRecovery.hidden=true;pictureLoading.hidden=true;
  document.querySelector('#picture-caption').textContent='';
});
document.querySelector('#close-settings-x').onclick=event=>closeByTap(settings,event);
settings.addEventListener('close',()=>{
  if (settings.open) return;
  document.body.classList.remove('drawer-open');
  (main.querySelector('[data-action="settings"]') || main).focus({preventScroll:true});
});
document.querySelector('.skip').onclick=event=>{event.preventDefault();main.focus();};
settings.addEventListener('click',event=>{if(event.target===settings&&event.clientX<settings.getBoundingClientRect().left)closeByTap(settings,event);});
for(const [id,key] of PREFERENCE_SWITCHES)document.getElementById(id).addEventListener('change',event=>changePreferences({[key]:event.target.checked}));
document.querySelector('#reset-settings').onclick=()=>{changePreferences(DEFAULT_PREFERENCES);document.querySelector('#close-settings').focus({preventScroll:true});};
applyPreferences();
window.addEventListener('hashchange',()=>{if(bank)loadRoute();});
// Οι χρόνοι αναμονής των εικόνων μένουν: αν η σελίδα ξανανοίξει με «πίσω», συνεχίζουν και βγαίνει το «Δοκίμασε ξανά».
window.addEventListener('pagehide',()=>{scenePreloader.clear();tilePreloader.stop();});
try {
  const response=await fetch('data/scenarios.json?v=20261231.1');if(!response.ok)throw new Error('Δεν βρέθηκαν τα κείμενα.');
  bank=await response.json();if(!Array.isArray(bank.scenes)||!bank.categories.every(c=>bank.scenes.filter(s=>s.category===c.id).length===c.count))throw new Error('Η τράπεζα περιεχομένου είναι ελλιπής.');
  loadRoute();
} catch(error) {
  main.innerHTML=`<section class="error" role="alert"><h1>Δεν άνοιξαν οι ιστορίες</h1><p>Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.</p><p>${e(error.message)}</p>${button('reload','Δοκίμασε ξανά','neutral')}</section>`;
}
