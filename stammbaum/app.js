// Familienseite Maué: zeichnet den Stammbaum und sammelt Hinweise der Familie ein.
// Layout und Verwandtschaft kommen aus core.js, derselben Engine wie in der Zentrale.
import { parse, layout, life, gaps, status, age, genName, W, H, PAIR, ROW } from "./core.js";

const FORM = "https://formspree.io/f/maeeokzq";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const PAD = 24;
const view = $("#view"), canvas = $("#canvas"), size = $("#size"), state = $("#state"), info = $("#info");

let src = "", tree = null, L = null, z = 1, nurLinie = false, alle = true, nur = "", zeile = ROW;
let ich = null, name = "";
try { name = localStorage.getItem("stammbaum_ich") || ""; } catch {}

/* ---------- Bühne, Zoom, Bänder: aus der Zentrale übernommen ---------- */
const rand = () => view.clientWidth >= 900 && L.gens.length > 8 ? 142 : 0;
const links = () => Math.max(PAD, rand() / z, (view.clientWidth / z - L.w) / 2);
function bands() {
  const top = view.scrollTop;
  $("#gens").innerHTML = L.gens.map((g) => { const y = g.y * z - top; return y > -20 && y < view.clientHeight
    ? `<span style="top:${y + 4}px">${esc(genName(g.g))}<small>${g.n}</small></span>` : ""; }).join("");
}
function zoom(n, cx = view.clientWidth / 2, cy = view.clientHeight / 2) {
  const fx = (view.scrollLeft + cx) / z, fy = (view.scrollTop + cy) / z;
  z = Math.max(.2, Math.min(1.8, n));
  const l = links();
  canvas.classList.toggle("fern", z < .68);
  canvas.style.transform = `scale(${z})`; canvas.style.left = l * z + "px";
  size.style.width = (L.w + l + Math.min(l, Math.max(PAD, (view.clientWidth / z - L.w) / 2))) * z + "px";
  size.style.height = Math.max((canvas.offsetHeight || L.h) * z, view.clientHeight) + "px";
  $("#bands").innerHTML = L.gens.map((g) => `<div class="${g.g === 0 ? "mine" : ""}" style="top:${g.y * z}px;height:${L.row * z}px"></div>`).join("");
  view.scrollLeft = fx * z - cx; view.scrollTop = fy * z - cy; bands();
}
const card = (p) => L.cards.find((c) => c.p === p);
function center(p) {
  const c = card(p); if (!c) return;
  const w = view.clientWidth - (info.hidden || view.clientWidth < 900 ? 0 : 390);
  view.scrollLeft = (c.x + links() + W / 2) * z - w / 2;
  view.scrollTop = (c.y + H / 2) * z - view.clientHeight / 2;
}
const breit = () => (view.clientWidth - rand()) / (L.w + (rand() ? 1 : 2) * PAD);
const fit = () => {
  const br = Math.min(1.25, breit());
  const row = Math.round(Math.min(250, Math.max(alle && L.gens.length > 8 ? 104 : ROW, view.clientHeight / L.gens.length / br)));
  if (row !== L.row) { zeile = row; paint(true); }
  zoom(Math.min(1.25, breit(), view.clientHeight / L.h)); view.scrollLeft = view.scrollTop = 0; bands();
};

/* ---------- Wie viel fehlt bei einer Person ---------- */
const GAPX = 16, KOPF = 86;
const at = (p) => tree.list.indexOf(p);

// Block der noch nicht eingeordneten Personen, als Raster unter dem Baum
function loseBlock(lose, spalten) {
  const y0 = L.h + KOPF;
  const kopf = `<div class="loskopf" style="left:0;top:${L.h + 18}px;width:${L.w}px">`
    + `<b>Wen kennst du? (${lose.length})</b>`
    + `<span>Diese Leute stehen in alten Kirchenbüchern, Adressbüchern und Zeitungen. `
    + `Wir wissen noch nicht, wo sie in den Baum gehören. Tipp einen Namen an, wenn er dir bekannt vorkommt.</span></div>`;
  return kopf + lose.map((p, i) => {
    const x = (i % spalten) * (W + GAPX), y = y0 + Math.floor(i / spalten) * (H + GAPX);
    const l = [life(p), p.f.wohnort].filter(Boolean).join(" · ");
    return `<button type="button" class="sb-c frage" data-i="${at(p)}" style="left:${x}px;top:${y}px"`
      + ` aria-label="${esc(p.name + ", noch nicht eingeordnet")}">`
      + `<span class="qm">?</span><b>${esc(p.name)}</b>`
      + (l ? `<small>${esc(l)}</small>` : `<small>Daten offen</small>`) + `</button>`;
  }).join("");
}
const ST = { lebt: "lebt", tot: "verstorben", offen: "unbekannt" };
function fehlend(p) {
  const f = p.f, m = [];
  if (!p.dad) m.push("Vater");
  if (!p.mom) m.push("Mutter");
  if (!f.geboren) m.push("Geburtsjahr");
  if (!f.geschlecht) m.push("Geschlecht");
  if (p.sex === "w" && !f.geburtsname && p !== tree.root) m.push("Geburtsname");
  if (status(p) === "offen") m.push("lebt noch?");
  return m;
}

/* ---------- Tafel rechts ---------- */
function auf(html) {
  info.innerHTML = `<button class="link x" type="button" aria-label="Schließen">✕</button>` + html;
  info.hidden = false; info.scrollTop = 0;
  info.querySelector(".x").onclick = zu;
  info.querySelectorAll("[data-p]").forEach((b) => b.onclick = () => { const q = tree.list[+b.dataset.p]; zeig(q); center(q); });
}
function mark(p) {
  canvas.querySelectorAll(".sb-c.on").forEach((e) => e.classList.remove("on"));
  const c = p && canvas.querySelector(`[data-i="${at(p)}"]`); if (c) c.classList.add("on");
}
function zu() { info.hidden = true; mark(null); }

const wer = (q) => `<button class="link" type="button" data-p="${at(q)}">${esc(q.name)}</button>`;
const reihe = (k, v, cls = "") => v ? `<dt>${k}</dt><dd class="${cls}">${v}</dd>` : "";

function zeig(p) {
  mark(p);
  const f = p.f, a = age(p), st = status(p), fehlt = fehlend(p);
  let h = `<h2>${esc(p.name)}</h2><p class="rel">${esc(p.rel || "Noch nicht verbunden")} · ${ST[st] === "unbekannt" ? "lebt? unbekannt" : ST[st]}</p><dl>`
    + reihe("Geburtsname", esc(f.geburtsname))
    + reihe("Geboren", esc(f.geboren) + (a ? ` (${a} Jahre)` : ""))
    + reihe("Gestorben", f.gestorben ? esc(/^ja$/i.test(f.gestorben) ? "Datum offen" : f.gestorben) : "")
    + reihe("Eltern", [p.dad, p.mom].filter(Boolean).map(wer).join("<br>"))
    + reihe("Partner", p.mates.map(wer).join("<br>"))
    + reihe("Geheiratet", esc(f.geheiratet || (p.mates.find((m) => m.f.geheiratet) || { f: {} }).f.geheiratet))
    + reihe("Kinder", p.kids.map(wer).join("<br>"))
    + reihe("Geschwister", [...new Set([...(p.dad ? p.dad.kids : []), ...(p.mom ? p.mom.kids : [])])].filter((x) => x !== p).map(wer).join("<br>"))
    + reihe("Wohnort", esc(f.wohnort)) + "</dl>";

  if (f.notiz) h += `<div class="bt">Was wir wissen</div><div class="notiz">${esc(f.notiz)}</div>`;
  if (f.unsicher) h += `<div class="unsicher"><b>Noch nicht belegt:</b> ${esc(f.unsicher)}</div>`;
  if (fehlt.length) h += `<div class="unsicher"><b>Hier fehlt noch:</b> ${esc(fehlt.join(", "))}</div>`;

  const frei = (L.loose || []).includes(p);   // steht noch neben dem Baum, nicht darin
  h += `<div class="bt">${frei ? "Kennst du die Person?" : "Weißt du etwas dazu?"}</div>`
    + `<div class="hint">${frei
      ? "Wir haben den Namen in alten Unterlagen gefunden, wissen aber nicht, zu wem er gehört. Schon \"das war ein Bruder von …\" bringt uns weiter."
      : "Jede Kleinigkeit hilft. Auch ein kurzes \"ja, das stimmt\" oder \"nein, die hieß anders\"."}</div>`
    + `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:9px 0 4px">`
    + (frei
      ? `<button class="chip" type="button" data-schnell="Den Namen habe ich schon gehört, er gehört zu: ">Name sagt mir was</button>`
        + `<button class="chip" type="button" data-schnell="Ich bin nicht sicher, aber ich vermute, die Person gehört zu: ">Ich vermute …</button>`
        + `<button class="chip" type="button" data-schnell="Diese Person sagt mir nichts.">Sagt mir nichts</button>`
      : `<button class="chip" type="button" data-schnell="Ja, die Person kenne ich, die Angaben stimmen.">Kenne ich, stimmt</button>`
        + `<button class="chip" type="button" data-schnell="Die Person kenne ich, aber etwas stimmt nicht: ">Kenne ich, aber …</button>`
        + `<button class="chip" type="button" data-schnell="Diese Person sagt mir nichts.">Sagt mir nichts</button>`) + `</div>`
    + `<input class="feld" id="vonwem" placeholder="Dein Name" value="${esc(name)}" autocomplete="name">`
    + `<textarea class="feld" id="text" placeholder="Zum Beispiel: Sie hieß eigentlich anders. Oder: Er hatte noch einen Bruder. Oder: Davon habe ich ein Foto."></textarea>`
    + `<div style="margin-top:9px"><button class="btn" id="send" type="button">Abschicken</button><span class="ok" id="sagt"></span></div>`;

  auf(h);
  info.querySelectorAll("[data-schnell]").forEach((b) => b.onclick = () => {
    const t = $("#text"); t.value = b.dataset.schnell + (t.value ? "\n" + t.value : ""); t.focus();
  });
  $("#send").onclick = () => senden(p.name, $("#send"));
}

async function senden(person, btn) {
  const t = $("#text"), n = $("#vonwem"), o = $("#sagt");
  const text = t.value.trim();
  if (!text) { o.textContent = "Da steht noch nichts."; setTimeout(() => o.textContent = "", 2500); return; }
  btn.disabled = true; o.textContent = "Wird gesendet …";
  try {
    const r = await fetch(FORM, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ _subject: "Stammbaum: Hinweis zu " + person, Person: person, Von: (n.value.trim() || "ohne Namen"), Hinweis: text }) });
    if (!r.ok) throw new Error("abgelehnt");
    o.textContent = "Danke, ist angekommen."; t.value = "";
    try { if (n.value.trim()) localStorage.setItem("stammbaum_name", n.value.trim()); } catch {}
  } catch {
    o.textContent = "Senden ging nicht. Bitte den Text kopieren und Tobias schicken.";
  }
  btn.disabled = false;
}

/* ---------- Was noch offen ist ---------- */
function offen() {
  mark(null);
  const l = gaps(tree);
  const lose = L.loose || [];
  const zeileFür = (p, was) => `<button class="treffer" type="button" data-p="${at(p)}"><b>${esc(p.name)}</b>`
    + `<small>${esc([life(p), p.f.wohnort, was].filter(Boolean).join(" · "))}</small></button>`;
  let h = `<h2>Hier kommen wir nicht weiter</h2>`
    + `<div class="hint">Diese Leute haben wir in Kirchenbüchern, Adressbüchern und alten Zeitungen gefunden, `
    + `aber noch nicht sicher einordnen können. Wenn dir ein Name bekannt vorkommt, tipp ihn an und schreib kurz, was du weißt. `
    + `Oft reicht schon "das war die Schwester von …".</div>`;
  if (lose.length) h += `<div class="bt">Noch mit niemandem verbunden (${lose.length})</div>`
    + lose.map((p) => zeileFür(p, p.f.unsicher ? "offen: " + p.f.unsicher.slice(0, 70) : "Eltern oder Partner fehlen")).join("");
  if (l.length) h += `<div class="bt">Angaben fehlen (${l.length})</div>`
    + l.slice(0, 80).map((x) => zeileFür(x.p, "fehlt: " + x.miss.join(", "))).join("");
  if (!lose.length && !l.length) h += `<p class="hint">Gerade ist nichts offen.</p>`;
  auf(h);
}

/* ---------- Zeichnen ---------- */
function legende() {
  const n = { lebt: 0, tot: 0, offen: 0 };
  L.cards.forEach((c) => n[status(c.p)]++);
  const b = (k, t) => n[k] ? `<button type="button" data-st="${k}" aria-pressed="${nur === k}">${t}</button>` : "";
  const g = gaps(tree).length + (L.loose || []).length;
  $("#keyrow").innerHTML = b("lebt", `<span class="dotk"></span>${n.lebt} leben`)
    + b("tot", `<b>†</b> ${n.tot} verstorben`) + b("offen", `<b>?</b> ${n.offen} unbekannt`)
    + (g ? `<button type="button" id="offenbtn" style="color:var(--warn)">? ${g} offene Fragen</button>` : "")
    + '<span class="seite"><i style="background:var(--moss)"></i>Vaters Seite</span>'
    + '<span class="seite"><i style="background:var(--brass)"></i>Mutters Seite</span>';
  $("#keyrow").querySelectorAll("[data-st]").forEach((x) => x.onclick = () => {
    nur = nur === x.dataset.st ? "" : x.dataset.st; dim(); legende();
  });
  const ob = $("#offenbtn"); if (ob) ob.onclick = offen;
}
function dim() {
  canvas.querySelectorAll(".sb-c").forEach((e) => e.classList.toggle("dim", !!nur && status(tree.list[+e.dataset.i]) !== nur));
}

function paint(bleib = false) {
  L = layout(tree, nurLinie, zeile, alle);
  if (!tree.root) { state.hidden = false; state.textContent = "Noch leer."; return; }
  state.hidden = true; $("#stage").hidden = false; $("#tools").hidden = false; $("#keyrow").hidden = false;
  const path = (d, s) => `<path class="sb-l ${s}" d="${d}"/>`;
  const svg = L.pairs.map((p) => path(`M${p.x} ${p.y}h${PAIR}`, p.side)).join("") + L.lines.map((l) => {
    const xs = [l.x, ...l.kids.map((k) => k.x)], a = Math.min(...xs), b = Math.max(...xs);
    return path(`M${l.x} ${l.y}V${l.bar}` + (b - a > 1 ? `M${a} ${l.bar}H${b}` : "") + l.kids.map((k) => `M${k.x} ${l.bar}V${k.y}`).join(""), l.side);
  }).join("");
  // Noch nicht eingeordnete Personen: eigener Block unter dem Baum, mit grossem Fragezeichen
  const lose = (L.loose || []);
  const spalten = Math.max(1, Math.min(lose.length, Math.floor(L.w / (W + GAPX)) || 1));
  const loseH = lose.length ? KOPF + Math.ceil(lose.length / spalten) * (H + GAPX) + 30 : 0;
  const gesamtH = L.h + loseH;
  canvas.style.width = L.w + "px"; canvas.style.height = gesamtH + "px";
  canvas.innerHTML = `<svg width="${L.w}" height="${gesamtH}">${svg}</svg>` + L.cards.map(({ p, x, y }) => {
    const sub = p.rel === "Ich" ? "Du" : p.rel.startsWith("Partner") ? "" : p.rel;
    const st = status(p), a = age(p), l = life(p) + (a ? ` · ${a}` : "");
    const f = fehlend(p), luecke = f.length >= 2;
    return `<button type="button" class="sb-c ${p.side} ${st}${luecke ? " luecke" : ""}" data-i="${at(p)}" style="left:${x}px;top:${y}px"`
      + ` aria-label="${esc(`${p.name}, ${p.rel}, ${ST[st]}${f.length ? ", es fehlt " + f.join(", ") : ""}`)}">`
      + `<span class="st">${st === "tot" ? "†" : st === "offen" ? "?" : ""}</span><b>${esc(p.name)}</b>`
      + (sub || p.f.geburtsname ? `<small>${esc([sub, p.f.geburtsname && "geb. " + p.f.geburtsname].filter(Boolean).join(" · "))}</small>` : "")
      + (l ? `<small>${esc(l)}</small>` : "")
      + (luecke ? `<span class="fehlt">? ${f.length}</span>` : "") + `</button>`;
  }).join("") + (lose.length ? loseBlock(lose, spalten) : "");
  canvas.querySelectorAll(".sb-c").forEach((b) => b.onclick = () => { if (!moved) zeig(tree.list[+b.dataset.i]); });
  $("#alt").hidden = !L.fern; $("#alt").textContent = `Ältere Vorfahren (${L.fern})`;
  $("#wer").textContent = ich ? ich.name : "Wer bin ich?";
  legende(); dim();
  if (bleib) { zoom(z); return; }
  z = 1; fit();
  if (z < .4) { zeile = ROW; paint(true); zoom(.8); center(tree.root); }
}

/* ---------- Ziehen und Zoomen ---------- */
let moved = false, d = null;
view.addEventListener("pointerdown", (e) => { moved = false; if (e.pointerType === "mouse" && e.button === 0) d = { x: e.clientX, y: e.clientY, l: view.scrollLeft, t: view.scrollTop }; });
addEventListener("pointermove", (e) => { if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y;
  if (Math.abs(dx) + Math.abs(dy) > 5) { moved = true; view.classList.add("drag"); } view.scrollLeft = d.l - dx; view.scrollTop = d.t - dy; });
addEventListener("pointerup", () => { d = null; view.classList.remove("drag"); });
view.addEventListener("wheel", (e) => { if (!e.ctrlKey) return; e.preventDefault();
  const r = view.getBoundingClientRect(); zoom(z * Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
let pin = null;
const two = (e) => { const [a, b] = e.touches, r = view.getBoundingClientRect();
  return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top }; };
view.addEventListener("touchstart", (e) => { if (e.touches.length === 2) pin = { ...two(e), z }; }, { passive: true });
view.addEventListener("touchmove", (e) => { if (!pin || e.touches.length !== 2) return; e.preventDefault();
  const t = two(e); zoom(pin.z * t.d / pin.d, t.x, t.y); }, { passive: false });
view.addEventListener("touchend", () => { pin = null; });
view.addEventListener("scroll", bands, { passive: true });
addEventListener("resize", () => { if (L) zoom(z); });

/* ---------- Knöpfe ---------- */
$("#zumir").onclick = () => { if (z < .7) { zeile = ROW; paint(true); zoom(.9); } center(tree.root); };
$("#ganz").onclick = () => { zeile = ROW; paint(); };
$("#plus").onclick = () => zoom(z * 1.25);
$("#minus").onclick = () => zoom(z / 1.25);
$("#linie").onclick = (e) => { nurLinie = !nurLinie; e.currentTarget.setAttribute("aria-pressed", nurLinie); zu(); zeile = ROW; paint(); };
$("#alt").onclick = (e) => { alle = !alle; e.currentTarget.setAttribute("aria-pressed", alle); zu(); zeile = ROW; paint(); };
$("#wer").onclick = werFrage;

/* ---------- Wer bin ich ---------- */
function werFrage() {
  const box = document.createElement("div");
  box.className = "wer";
  box.innerHTML = `<div class="werbox"><h2>Wer bist du?</h2>`
    + `<div class="hint">Such dich in der Liste und tipp dich an. Danach steht der Baum um dich herum, `
    + `und bei jeder Person siehst du, wie sie mit dir verwandt ist. Das merkt sich nur dein eigenes Gerät.</div>`
    + `<input class="feld" id="suche" placeholder="Deinen Namen eintippen" autocomplete="off">`
    + `<div id="treffer"></div>`
    + `<div style="margin-top:14px;display:flex;gap:8px">`
    + (ich ? `<button class="chip" id="aufheben" type="button">Aufheben</button>` : "")
    + `<button class="chip" id="abbrechen" type="button">Abbrechen</button></div></div>`;
  document.body.appendChild(box);
  const weg = () => box.remove();
  box.onclick = (e) => { if (e.target === box) weg(); };
  box.querySelector("#abbrechen").onclick = weg;
  const auf2 = box.querySelector("#aufheben");
  if (auf2) auf2.onclick = () => { setIch(""); weg(); };
  const inp = box.querySelector("#suche"), tr = box.querySelector("#treffer");
  inp.oninput = () => {
    const q = inp.value.trim().toLowerCase();
    if (!q) { tr.innerHTML = ""; return; }
    let l = tree.list.filter((p) => (p.name + " " + (p.f.geburtsname || "")).toLowerCase().includes(q));
    l.sort((a, b) => (status(a) === "lebt" ? 0 : 1) - (status(b) === "lebt" ? 0 : 1));
    const mehr = l.length > 10; l = l.slice(0, 10);
    tr.innerHTML = l.length ? l.map((p) => {
      const t = [life(p)];
      const el = [p.dad, p.mom].filter(Boolean).map((x) => x.name);
      if (el.length) t.push("Kind von " + el.join(" und "));
      else if (p.mates.length) t.push("verheiratet mit " + p.mates[0].name);
      if (p.f.wohnort) t.push(p.f.wohnort);
      return `<button class="treffer" type="button" data-n="${esc(p.name)}"><b>${esc(p.name)}</b><small>${esc(t.filter(Boolean).join(" · ") || "Daten noch offen")}</small></button>`;
    }).join("") + (mehr ? `<div class="hint">Es gibt noch mehr. Tipp mehr Buchstaben ein.</div>` : "")
      : `<div class="hint">Niemanden gefunden. Wenn du noch nicht im Baum stehst, tipp eine Person an, die du kennst, und schreib es Tobias ins Feld unten.</div>`;
    tr.querySelectorAll("[data-n]").forEach((b) => b.onclick = () => { setIch(b.dataset.n); weg(); });
  };
  inp.focus();
}
function setIch(n) {
  try { n ? localStorage.setItem("stammbaum_ich", n) : localStorage.removeItem("stammbaum_ich"); } catch {}
  ich = n ? tree.by.get(n) : null;
  tree.root = ich || tree.list[0];
  zu(); zeile = ROW; paint();
  if (ich) center(tree.root);
}

/* ---------- Start ---------- */
fetch("daten.md").then((r) => r.text()).then((t) => {
  src = t; tree = parse(src);
  if (name && tree.by.has(name)) { ich = tree.by.get(name); tree.root = ich; }
  try { const n = localStorage.getItem("stammbaum_name"); if (n) name = n; } catch {}
  paint();
  $("#fuss").innerHTML = `Stand ${esc(window.STAND || "")}. Zusammengetragen aus Kirchenbüchern, Standesamtsregistern, `
    + `historischen Adressbüchern, Zeitungsarchiven und den Erinnerungen der Familie. `
    + `Bei lebenden Personen steht bewusst nur das Geburtsjahr und kein Wohnort, bei Kindern gar kein Datum. `
    + `Private Familienseite, nicht für Suchmaschinen freigegeben. `
    + `<a href="/impressum.html">Impressum</a> · <a href="/datenschutz.html">Datenschutz</a>`;
  if (!ich) setTimeout(werFrage, 600);
}).catch(() => { state.textContent = "Die Daten konnten nicht geladen werden."; });
