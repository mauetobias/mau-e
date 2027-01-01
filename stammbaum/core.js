// Stammbaum: Dokument lesen, Verwandtschaft bestimmen, Plätze berechnen. Ohne Browser testbar (test/stammbaum.js).
export const W = 150, H = 80, GAP = 12, PAIR = 8, FAM = 28, ROW = 146;

/** „## Name“ und „- Feld: Wert“ → Personen in Reihenfolge; die erste ist der Ausgangspunkt. */
export function parse(src) {
  const list = [], by = new Map();
  let p = null;
  for (const raw of String(src || "").split("\n")) {
    const l = raw.trim();
    let m;
    if ((m = l.match(/^##\s+(.+)$/))) { p = { name: m[1].trim(), f: {} }; if (by.has(p.name)) p = by.get(p.name); else { list.push(p); by.set(p.name, p); } }
    else if (p && (m = l.match(/^[-*]\s*([^:]+):\s*(.+)$/))) { const k = m[1].trim().toLowerCase(), v = m[2].trim(); p.f[k] = p.f[k] && (k === "notiz" || k === "unsicher") ? p.f[k] + " " + v : v; }   // mehrere Notizen gehören zusammen
  }
  const ghost = (n) => { if (!by.has(n)) { const g = { name: n, f: {} }; list.push(g); by.set(n, g); } return by.get(n); };
  for (const x of [...list]) {
    x.sex = /^w/i.test(x.f.geschlecht || "") ? "w" : /^m/i.test(x.f.geschlecht || "") ? "m" : "";
    x.dad = x.f.vater ? ghost(x.f.vater) : null;
    x.mom = x.f.mutter ? ghost(x.f.mutter) : null;
    if (x.dad && !x.dad.sex) x.dad.sex = "m";
    if (x.mom && !x.mom.sex) x.mom.sex = "w";
    x.mates = (x.f.partner || "").split(";").map((s) => s.trim()).filter(Boolean).map(ghost);
  }
  for (const x of list) { x.mates = x.mates || []; x.kids = []; x.sex = x.sex || ""; }
  for (const x of list) {
    for (const m of x.mates) if (!m.mates.includes(x)) m.mates.push(x);
    if (x.dad) x.dad.kids.push(x);
    if (x.mom) x.mom.kids.push(x);
    if (x.dad && x.mom && !x.dad.mates.includes(x.mom)) { x.dad.mates.push(x.mom); x.mom.mates.push(x.dad); }
  }
  return { list, by, root: list[0] || null };
}

/** Jahr für Sortierung und Kurzanzeige. */
export const year = (s) => { const m = String(s || "").match(/\b(1[5-9]\d\d|20\d\d)\b/); return m ? +m[1] : 0; };
/** Kurzzeile für die Karte: „* 1899  † 1946“. Ohne Jahr nur ein †. */
export function life(p) {
  const b = p.f.geboren, d = p.f.gestorben, y = (s) => { const n = year(s); return n ? (/^um\b/i.test(s) ? "um " : "") + n : (String(s || "").match(/^\d{1,2}\.\d{1,2}\./) || [""])[0]; };   // ohne Jahr wenigstens Tag und Monat
  return [y(b) && "* " + y(b), d && ("† " + y(d)).trim()].filter(Boolean).join("   ");
}

/** Lebt die Person? "lebt", "tot" oder "offen". Ausdrückliche Angabe („Lebt: ja/nein“) geht vor, sonst zählt das Alter und die Generation. */
export function status(p, now = new Date().getFullYear()) {
  const l = p.f.lebt || "";
  if (p.f.gestorben || /^nein/i.test(l)) return "tot";
  if (/^ja/i.test(l)) return "lebt";
  if (/^unbekannt/i.test(l)) return "offen";
  const y = year(p.f.geboren);
  if (y) return now - y < 100 ? "lebt" : now - y > 115 ? "tot" : "offen";
  return !p.rel ? "offen" : p.gen <= 2 ? "lebt" : p.gen === 3 ? "offen" : "tot";
}
/** Alter heute; ohne Tag und Monat nur ungefähr. */
export function age(p, now = new Date()) {
  const b = p.f.geboren || "", y = year(b);
  if (!y || status(p, now.getFullYear()) !== "lebt") return "";
  const m = b.match(/^(\d{1,2})\.(\d{1,2})\.\d{4}/), n = now.getFullYear() - y;
  if (!m) return "ca. " + n;
  return String(n - (now.getMonth() + 1 < +m[2] || (now.getMonth() + 1 === +m[2] && now.getDate() < +m[1]) ? 1 : 0));
}
/** Name des Bandes je Generation. */
export const genName = (g) => g === 0 ? "Deine Generation" : g === 1 ? "Eltern" : g === 2 ? "Großeltern" : g > NAH + 1 ? g + ". Generation" : g > 2 ? cap(ur(g - 2).toLowerCase() + "großeltern") : g === -1 ? "Kinder" : cap(ur(-g - 2).toLowerCase() + "enkel");

const ur = (n) => n <= 0 ? "" : n === 1 ? "Ur" : "Ur" + "ur".repeat(n - 1);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Verwandtschaft und Generation (0 = ich, 1 = Eltern, −1 = Kinder) aus Sicht der ersten Person. */
export function relate({ list, root }, partner = false) {
  if (!root) return;
  const s = (p, m, w, n) => p.sex === "m" ? m : p.sex === "w" ? w : n;
  const set = (p, gen, rel, side) => { if (!p || p.rel) return false; p.gen = gen; p.rel = rel; p.side = side; return true; };
  set(root, 0, "Ich", "me");
  // Vorfahren
  const anc = [];
  const up = (p, g, side) => {
    for (const q of [p.dad, p.mom]) {
      if (!q) continue;
      const sd = g === 0 ? (q === p.dad ? "v" : "m") : side;
      const rel = g > NAH ? s(q, "Vorfahr", "Vorfahrin", "Vorfahr") + ", " + (g + 1) + ". Generation" : g === 0 ? s(q, "Vater", "Mutter", "Elternteil") : g === 1 ? s(q, "Opa", "Oma", "Großelternteil") : cap(ur(g - 1).toLowerCase() + s(q, "opa", "oma", "großelternteil"));
      if (set(q, g + 1, rel, sd)) { anc.push(q); up(q, g + 1, sd); }
    }
  };
  up(root, 0, "me");
  for (const q of anc) q.direct = true;
  root.direct = true;
  // Nachkommen: a = Abstand des gemeinsamen Vorfahren zu mir, d = Tiefe darunter
  const down = (p, a, d, side) => {
    for (const k of p.kids) {
      let rel;
      if (a === 0) rel = d === 1 ? s(k, "Sohn", "Tochter", "Kind") : cap(ur(d - 2).toLowerCase() + s(k, "enkel", "enkelin", "enkelkind"));
      else if (a === 1) rel = d === 1 ? s(k, "Bruder", "Schwester", "Geschwister") : (d > 2 ? cap("groß".repeat(1) + s(k, "neffe", "nichte", "neffe/nichte")) : s(k, "Neffe", "Nichte", "Neffe/Nichte"));
      else if (d === 1) rel = a === 2 ? s(k, "Onkel", "Tante", "Onkel/Tante") : cap(ur(a - 3).toLowerCase() + "groß" + s(k, "onkel", "tante", "onkel/-tante"));
      else if (a === 2 && d === 2) rel = s(k, "Cousin", "Cousine", "Cousin/Cousine");
      else if (a === d) rel = s(k, "Cousin", "Cousine", "Cousin/Cousine") + " " + (a - 1) + ". Grades";
      else if (a === 3 && d === 2) rel = s(k, "Cousin", "Cousine", "Cousin/Cousine") + " von " + (side === "v" ? "Papa" : "Mama");
      else if (a === 2 && d === 3) rel = s(k, "Sohn", "Tochter", "Kind") + " von " + p.name;
      else rel = "Verwandt über " + p.name;
      if (set(k, a - d, rel, side) && a === 0) k.direct = true;
      if (!anc.includes(k) && k !== root) down(k, a, d + 1, side);
    }
  };
  down(root, 0, 1, "me");
  for (const q of anc) down(q, q.gen, 1, q.side);
  // Auf der Familienseite gehört auch die Seite des Partners dazu: Schwiegereltern, deren Vorfahren, Geschwister mit Kindern
  if (partner) for (const m of root.mates) {
    if (!set(m, 0, s(m, "Partner", "Partnerin", "Partner/in"), "p")) continue;
    m.inlaw = true;
    const von = (p, g) => { for (const q of [p.dad, p.mom]) if (q && set(q, g + 1, g === 0 ? s(q, "Schwiegervater", "Schwiegermutter", "Schwiegerelternteil") : g === 1 ? s(q, "Opa", "Oma", "Großelternteil") + " von " + m.name : s(q, "Vorfahr", "Vorfahrin", "Vorfahr") + " von " + m.name, "p")) { q.schwieger = true; von(q, g + 1); } };
    von(m, 0);
    for (const q of [m.dad, m.mom]) if (q) for (const k of q.kids) if (set(k, 0, s(k, "Schwager", "Schwägerin", "Schwager/Schwägerin"), "p"))
      for (const n of k.kids) set(n, -1, s(n, "Neffe", "Nichte", "Neffe/Nichte"), "p");
  }
  // Angeheiratete
  for (let again = true; again;) {
    again = false;
    for (const p of list) if (p.rel) for (const m of p.mates) if (!m.rel) {
      const rel = p === root ? s(m, "Partner", "Partnerin", "Partner/in") : /^(Bruder|Schwester)$/.test(p.rel) ? s(m, "Schwager", "Schwägerin", "angeheiratet") : s(m, "Partner", "Partnerin", "Partner/in") + " von " + p.name;
      set(m, p.gen, rel, p.side); m.inlaw = true; again = true;
    }
    // Kinder, die Angeheiratete mitbringen (und deren Kinder)
    for (const p of list) if (p.inlaw) for (const k of p.kids) if (set(k, p.gen - 1, s(k, "Sohn", "Tochter", "Kind") + " von " + p.name, p.side)) { k.inlaw = true; again = true; }
  }
}

/** Plätze: je Generation eine Zeile, Paare nebeneinander, Eltern mittig über den Kindern, ohne Überlappung. */
export const NAH = 4;   // so viele Generationen zurück sind immer zu sehen, ältere auf Wunsch
export function layout(tree, nurDirekt = false, zeile = ROW, alle = true, partner = false) {
  const ROW = zeile, TOP = (ROW - H) / 2;
  relate(tree, partner);
  const { list, root } = tree;
  if (!root) return { cards: [], fams: [], w: 0, h: 0, loose: [] };
  const units = [], unitOf = new Map();
  const unit = (ps, key) => { const u = { ps, key, gen: ps[0].gen, w: ps.length * W + (ps.length - 1) * PAIR, x: 0 }; units.push(u); ps.forEach((p) => unitOf.set(p, u)); return u; };
  const free = (p) => p && p.rel && !unitOf.has(p) && (!nurDirekt || p.direct) && (alle || p.gen <= NAH);
  const byAge = (a, b) => (year(a.f.geboren) || 9999) - (year(b.f.geboren) || 9999);
  const kinder = (...ps) => [...new Set(ps.filter(Boolean).flatMap((p) => [p, ...p.mates]).flatMap((p) => p.kids))].sort(byAge);   // auch die, die ein Partner mitbringt
  const spread = (p, dir, key, step) => {   // Geschwister und ihre Nachkommen
    if (!free(p)) return;
    const mates = p.mates.filter(free);
    // Mehrere Partner: die Person steht dazwischen, sonst sähen zwei Partner wie ein Paar aus
    unit(mates.length > 1 ? [mates[0], p, ...mates.slice(1)] : dir < 0 ? [...mates, p] : [p, ...mates], key);
    kinder(p).forEach((k, i) => spread(k, dir, key + step * (i + 1) / 50, step / 50));
  };
  const free2 = (m) => m.rel && !!(m.dad || m.mom);
  const seen = new Set();
  const line = (p, lo, hi) => {             // Vorfahren: Vater links, Mutter rechts
    if (seen.has(p)) return; seen.add(p);   // Kreis im Dokument (Schreibfehler) darf nicht hängen
    const mid = (lo + hi) / 2, d = p.dad, m = p.mom, eps = (hi - lo) / 40;
    if (!d && !m) return;
    const weitere = (q, o) => q ? q.mates.filter((x) => x !== o && free(x)) : [];   // zweite Ehe eines Vorfahren steht außen daneben
    const ps = [...weitere(d, m), d, m, ...weitere(m, d)].filter(free);
    if (ps.length) unit(ps, mid);
    const sib = (q, dir) => { if (!q) return; const s = new Set(kinder(q.dad, q.mom)); s.delete(q); [...s].forEach((x, i) => spread(x, dir, mid + dir * eps * (i + 1), eps / 4)); };
    sib(d, -1); sib(m, 1);
    if (d) line(d, lo, m ? mid : hi);
    if (m) line(m, d ? mid : lo, hi);
  };
  unit([root, ...root.mates.filter(free)], .5);
  kinder(root).forEach((k, i) => spread(k, 1, .5 + i / 1000, 1e-4));
  const sibs = new Set(kinder(root.dad, root.mom)); sibs.delete(root);
  const zwei = partner && root.mates.filter(free2).pop();   // Partner mit eigener Familie: ich links, Partner rechts
  [...sibs].forEach((x, i) => zwei ? spread(x, -1, .5 - (i + 1) / 200, -1e-3) : spread(x, 1, .5 + (i + 1) / 200, 1e-3));
  if (zwei) { const g = new Set(kinder(zwei.dad, zwei.mom)); g.delete(zwei); [...g].forEach((x, i) => spread(x, 1, .5 + (i + 1) / 200, 1e-3)); }
  line(root, 0, zwei ? .5 : 1);
  if (zwei) line(zwei, .5, 1);
  // Familien = gemeinsame Eltern
  const fam = new Map();
  for (const k of list) if (unitOf.has(k)) {
    const ps = [k.dad, k.mom].filter((q) => q && unitOf.has(q));
    if (!ps.length) continue;
    const id = ps.map((q) => list.indexOf(q)).join("+");
    if (!fam.has(id)) fam.set(id, { ps, kids: [] });
    fam.get(id).kids.push(k);
  }
  const fams = [...fam.values()];
  const rows = new Map();
  for (const u of units) { if (!rows.has(u.gen)) rows.set(u.gen, []); rows.get(u.gen).push(u); }
  for (const r of rows.values()) { r.sort((a, b) => a.key - b.key); let x = 0; for (const u of r) { u.x = x; x += u.w + FAM; } }
  const off = (p) => { const u = unitOf.get(p); return u.ps.indexOf(p) * (W + PAIR) + W / 2; };
  const cx = (p) => unitOf.get(p).x + off(p);
  const mid = (ps) => ps.reduce((s, p) => s + cx(p), 0) / ps.length;
  const place = (r, want) => {              // kleinste Verschiebung bei festem Mindestabstand (Reihenfolge bleibt)
    const base = []; let b = 0;
    r.forEach((u, i) => { base.push(b); const n = r[i + 1]; const near = n && fams.some((f) => f.kids.some((k) => u.ps.includes(k)) && f.kids.some((k) => n.ps.includes(k))); b += u.w + (near ? GAP : FAM); });
    const blocks = [];
    r.forEach((u, i) => { let c = { s: want[i] - base[i], n: 1, from: i }; while (blocks.length && blocks[blocks.length - 1].s / blocks[blocks.length - 1].n > c.s / c.n) { const p = blocks.pop(); c = { s: p.s + c.s, n: p.n + c.n, from: p.from }; } blocks.push(c); });
    blocks.forEach((c) => { for (let i = c.from; i < c.from + c.n; i++) r[i].x = c.s / c.n + base[i]; });
  };
  const gens = [...rows.keys()].sort((a, b) => b - a);
  const nah = gens.filter((g) => g <= NAH);
  for (let it = 0; it < 80; it++) for (const g of it % 2 ? nah : [...nah].reverse()) {
    const r = rows.get(g);
    place(r, r.map((u) => {
      const w = [];
      for (const f of fams) {
        if (f.kids[0].gen <= NAH && f.ps[0].gen <= NAH && f.ps.some((p) => u.ps.includes(p))) w.push(u.x + (f.kids.reduce((s, k) => s + cx(k), 0) / f.kids.length - mid(f.ps)));
        if (f.ps[0].gen > NAH) continue;
        const own = f.kids.filter((k) => u.ps.includes(k));
        if (own.length) w.push(u.x + (mid(f.ps) - f.kids.reduce((s, k) => s + cx(k), 0) / f.kids.length));
      }
      return w.length ? w.reduce((a, b) => a + b, 0) / w.length : u.x;
    }));
  }
  // Ältere Vorfahren schieben den nahen Baum nicht auseinander: Zeile für Zeile über ihre Kinder setzen, ohne links hinauszuragen
  const links = Math.min(...units.filter((u) => u.gen <= NAH).map((u) => u.x));
  for (const g of gens.filter((g) => g > NAH).reverse()) {
    const r = rows.get(g);
    // Paare der direkten Linie über ihre Kinder, Geschwister ohne eigene Nachkommen im Baum direkt daneben
    const ziel = new Map();
    for (const u of r) {
      const f = fams.find((f) => f.ps.some((p) => u.ps.includes(p)) && f.kids.some((k) => k.direct)) || fams.find((f) => f.ps.some((p) => u.ps.includes(p)));
      if (!f) continue;
      const ks = f.kids.filter((k) => k.direct), kk = ks.length ? ks : f.kids;
      ziel.set(u, u.x + kk.reduce((s, k) => s + cx(k), 0) / kk.length - mid(f.ps));
    }
    place(r, r.map((u) => {
      if (ziel.has(u)) return ziel.get(u);
      const f = fams.find((f) => f.kids.some((k) => u.ps.includes(k))), d = f && f.kids.find((k) => k.direct), v = d && unitOf.get(d);
      return v && ziel.has(v) ? ziel.get(v) + u.x - v.x : u.x;
    }));
    const raus = links - Math.min(...r.map((u) => u.x));
    if (raus > 0) r.forEach((u) => { u.x += raus; });
  }
  const minX = Math.min(...units.map((u) => u.x)), top = gens[0];
  units.forEach((u) => { u.x -= minX; });
  const y = (g) => (top - g) * ROW + TOP;
  const cards = [];
  for (const u of units) u.ps.forEach((p) => cards.push({ p, x: cx(p) - W / 2, y: y(p.gen) }));
  const lines = fams.map((f, i) => ({ x: mid(f.ps), y: y(f.ps[0].gen) + (f.ps.length > 1 ? H / 2 : H), pair: f.ps.length > 1, bar: y(f.ps[0].gen) + H + (ROW - H) / 2, side: f.kids[0].side, kids: f.kids.map((k) => ({ x: cx(k), y: y(k.gen) })) }));
  // Querlinien, die sich in derselben Lücke überdecken würden, bekommen eigene Höhen
  const spuren = new Map();
  for (const l of [...lines].sort((a, b) => a.bar - b.bar || Math.min(a.x, ...a.kids.map((k) => k.x)) - Math.min(b.x, ...b.kids.map((k) => k.x)))) {
    const xs = [l.x, ...l.kids.map((k) => k.x)], a = Math.min(...xs), b = Math.max(...xs), r = spuren.get(l.bar) || spuren.set(l.bar, []).get(l.bar);
    let n = r.findIndex((ende) => ende < a - 4); if (n < 0) n = r.length;
    r[n] = b; l.spur = n;
  }
  for (const l of lines) { const n = spuren.get(l.bar).length; l.bar -= (l.spur - (n - 1) / 2) * Math.min(9, (ROW - H - 6) / n); }
  const pairs = units.flatMap((u) => u.ps.slice(1).map((p) => ({ x: cx(p) - W / 2 - PAIR, y: y(p.gen) + H / 2, side: p.side })));
  return { cards, lines, pairs, gens: gens.map((g) => ({ g, y: y(g) - TOP, n: rows.get(g).reduce((s, u) => s + u.ps.length, 0) })), w: Math.max(...units.map((u) => u.x + u.w)), h: gens.length * ROW, row: ROW, loose: list.filter((p) => !p.rel), fern: list.filter((p) => p.rel && p.gen > NAH).length };
}

/** Was in der direkten Linie noch fehlt (nächste Generation zuerst). */
export function gaps({ list, root }) {
  const out = [];
  const de = (p) => p === root ? "dir" : p.name;
  for (const p of list.filter((x) => x.rel && !x.inlaw && x.gen >= 0 && x.gen <= NAH && (x === root || !/Onkel|Tante|onkel|tante|Bruder|Schwester|Cousin|Verwandt/.test(x.rel))).sort((a, b) => a.gen - b.gen)) {
    const miss = [];
    if (!p.dad && !p.mom) miss.push("Eltern"); else if (!p.dad) miss.push("Vater"); else if (!p.mom) miss.push("Mutter");
    if (!year(p.f.geboren)) miss.push(/\d\./.test(p.f.geboren || "") ? "Geburtsjahr" : "Geburtsdatum");
    if (p.sex === "w" && !p.f.geburtsname && p !== root) miss.push("Geburtsname");
    if (miss.length) out.push({ p, wer: de(p), miss });
  }
  return out;
}

/**
 * Was eine Person auf der Familienseite sehen darf: ihr direktes Umfeld und sonst niemanden.
 * Eigene Vorfahren, Geschwister, Nichten und Neffen, Onkel und Tanten, Cousins, Nachkommen, dazu jeweils deren Partner.
 * Vom eigenen Partner: dessen Kinder, Vorfahren und Geschwister mit Kindern. Nicht: Großonkel, Großtanten oder die Familie von Schwiegerkindern.
 */
export function umfeld(ich) {
  const S = new Set([ich]);
  const hoch = (p) => { for (const q of [p.dad, p.mom]) if (q && !S.has(q)) { S.add(q); hoch(q); } };
  const runter = (p, tiefe) => { if (tiefe > 0) for (const k of p.kids) if (!S.has(k)) { S.add(k); runter(k, tiefe - 1); } };
  const geschwister = (p) => [p.dad, p.mom].filter(Boolean).flatMap((q) => q.kids).filter((k) => k !== p);
  hoch(ich); runter(ich, 9);
  for (const g of geschwister(ich)) { S.add(g); runter(g, 9); }
  for (const e of [ich.dad, ich.mom]) if (e) for (const o of geschwister(e)) { S.add(o); for (const c of o.kids) S.add(c); }
  for (const p of [...S]) for (const m of p.mates) S.add(m);
  for (const m of ich.mates) {
    hoch(m); runter(m, 9);
    for (const e of [m.dad, m.mom]) if (e) for (const x of e.mates) S.add(x);   // auch wenn jemand nicht als Elternteil eingetragen ist
    for (const g of geschwister(m)) { S.add(g); for (const x of g.mates) S.add(x); for (const k of g.kids) S.add(k); }
  }
  return S;
}

/**
 * Verwandtschaftsgrad aus Sicht von `ich`, gezählt wie üblich: Eltern und Kinder 1, Geschwister und Großeltern 2, Onkel, Tanten, Nichten und Neffen 3, Cousins 4.
 * Der eigene Partner zählt als 1, Angeheiratete wie die Person, zu der sie gehören. Gilt in beide Richtungen gleich.
 */
export function grade(ich) {
  const blut = (p) => {
    const m = new Map(), hoch = new Map([[p, 0]]), q = [p];
    while (q.length) { const x = q.shift(); for (const e of [x.dad, x.mom]) if (e && !hoch.has(e)) { hoch.set(e, hoch.get(x) + 1); q.push(e); } }
    for (const [v, n] of hoch) { const r = [[v, n]], da = new Set([v]); while (r.length) { const [x, d] = r.shift(); if (!(m.get(x) <= d)) m.set(x, d); for (const k of x.kids) if (!da.has(k)) { da.add(k); r.push([k, d + 1]); } } }
    return m;
  };
  const G = new Map(), setz = (p, d) => { if (!(G.get(p) <= d)) G.set(p, d); };
  for (const [p, d] of blut(ich)) { setz(p, d); for (const m of p.mates) setz(m, Math.max(1, d)); }
  for (const m of ich.mates) for (const [p, d] of blut(m)) { setz(p, Math.max(1, d)); for (const x of p.mates) setz(x, Math.max(1, d)); }
  G.set(ich, 0); return G;
}
