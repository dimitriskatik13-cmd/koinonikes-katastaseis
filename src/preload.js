export function savingData() {
  const connection = navigator.connection;
  return Boolean(connection?.saveData || ['slow-2g','2g'].includes(connection?.effectiveType));
}

// Keep only the current story's decoded display images; never preload zoom assets.
export function createScenePreloader() {
  let sceneId = null, ready = new Map(), cancel = () => {};
  function pause() { cancel(); cancel = () => {}; }
  function clear() { pause(); ready.clear(); sceneId = null; }
  function start(scene, visibleImage) {
    pause();
    if (sceneId !== scene.id) { ready.clear(); sceneId = scene.id; }
    if (!visibleImage || savingData()) return;
    const queue = [...new Set(scene.choices.flatMap(c => c.outcomes.map(o => o.image)))]
      .filter(src => src && !ready.has(src));
    let cancelled = false, timer, active = new Set();
    function pump() {
      if (cancelled) return;
      while (active.size < 2 && queue.length) {
        const src = queue.shift(), img = new Image();
        img.decoding = 'async';
        img.fetchPriority = 'low';
        let settled = false, timeout;
        const job = { abort() { finish(false); img.removeAttribute('src'); } };
        function finish(ok) {
          if (settled) return;
          settled = true; clearTimeout(timeout);
          img.onload = img.onerror = null; active.delete(job);
          if (ok && !cancelled) ready.set(src, img);
          if (!cancelled) pump();
        }
        img.onload = async () => {
          try { await img.decode(); } catch { /* The visible image can retry normally. */ }
          finish(img.naturalWidth > 0);
        };
        img.onerror = () => finish(false);
        active.add(job);
        timeout = setTimeout(() => job.abort(), 12000);
        img.src = src;
      }
    }
    function begin() {
      visibleImage.removeEventListener('load', begin);
      // Yield so the current image is painted before background work begins.
      if (!cancelled && visibleImage.naturalWidth) timer = setTimeout(pump, 100);
    }
    cancel = () => {
      cancelled = true; clearTimeout(timer); queue.length = 0;
      visibleImage.removeEventListener('load', begin);
      for (const job of [...active]) job.abort();
    };
    if (visibleImage.complete && visibleImage.naturalWidth) begin();
    else visibleImage.addEventListener('load', begin, {once:true});
  }
  return {start, pause, clear};
}

// Οι εικόνες στις λίστες των κατηγοριών κατεβαίνουν ήσυχα όσο φαίνεται η αρχική, ώστε η λίστα να ανοίγει γεμάτη.
// Σταματά μόλις ανοίξει άλλη οθόνη, για να μη μοιράζεται τη σύνδεση, και συνεχίζει από εκεί που έμεινε.
export function createTilePreloader() {
  const ready = new Map(), active = new Map();
  let queue = [];
  function pump() {
    while (active.size < 3 && queue.length) {
      const src = queue.shift(), img = new Image();
      if (ready.has(src) || active.has(src)) continue;
      let timeout;
      const finish = ok => {
        if (!active.delete(src)) return;
        clearTimeout(timeout); img.onload = img.onerror = null;
        if (ok) ready.set(src, img); else img.removeAttribute('src');
        pump();
      };
      active.set(src, () => finish(false));
      timeout = setTimeout(() => finish(false), 12000);
      img.decoding = 'async';
      img.fetchPriority = 'low';
      img.onload = () => img.decode().catch(() => {}).then(() => finish(img.naturalWidth > 0));
      img.onerror = () => finish(false);
      img.src = src;
    }
  }
  return {
    start(sources) { if (!savingData()) { queue = sources.filter(src => !ready.has(src)); pump(); } },
    pause() { queue = []; },
    stop() { queue = []; for (const cancel of [...active.values()]) cancel(); },
    has: src => ready.has(src),
  };
}
