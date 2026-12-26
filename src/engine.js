// Pure functions, shared by the UI and tests. Display numbers never encode rank.
export function shuffleChoices(choices, previous = [], random = Math.random) {
  const result = [...choices];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  const same = (ids) => result.every((c, i) => c.id === ids[i]);
  // Never start with rank order, and never repeat the immediately previous layout.
  const sorted = choices.map(c => c.id);
  for (let i = 0; i < result.length && (same(sorted) || same(previous)); i++) {
    result.push(result.shift());
  }
  return result;
}

export function findChoice(scene, id) {
  const choice = scene.choices.find(c => c.id === id);
  if (!choice) throw new Error(`Unknown choice ${id} in ${scene.id}`);
  return choice;
}

// Κάθε ιστορία του χώρου έρχεται μία φορά πριν ξαναρχίσει ο κύκλος. Στο `seen` μπαίνει
// και όποια άνοιξε ο θεραπευτής από τη λίστα. Ποτέ δεν επιστρέφει την ίδια που φαίνεται τώρα.
export function nextScene(scenes, currentId, seen = new Set(), random = Math.random) {
  const others = scenes.filter(s => s.id !== currentId);
  let pool = others.filter(s => !seen.has(s.id));
  if (!pool.length) {
    scenes.forEach(s => seen.delete(s.id));
    if (currentId) seen.add(currentId);
    pool = others;
  }
  return pool[Math.floor(random() * pool.length)] || scenes[0];
}

// Οι σημειώσεις λένε «η πρώτη» και «η δεύτερη» για τις βαθμίδες 1 και 2, αλλά στην οθόνη οι
// επιλογές ανακατεύονται. Εδώ γράφεται ο αριθμός που βλέπει ο θεραπευτής.
export function noteForLayout(note, layout) {
  const number = rank => layout.findIndex(c => c.rank === rank) + 1;
  const both = [number(1), number(2)].sort((a, b) => a - b).join(' και ');
  return note
    .replace(/(?:Και οι|Οι) (?:δύο πρώτες|πρώτες δύο)(?: λύσεις| επιλογές| απαντήσεις)?/g, `Οι επιλογές ${both}`)
    .replace(/(Η|η|της) (πρώτη|δεύτερη)ς?(?: λύση| επιλογή)?(?=[\s,.·])/g, (_, article, which) =>
      `${article} ${article === 'της' ? 'επιλογής' : 'επιλογή'} ${number(which === 'πρώτη' ? 1 : 2)}`);
}
