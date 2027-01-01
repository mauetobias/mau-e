// Familienseite Maué: Wer reinkommt, sagt einmal, wer er ist, und sieht nur sein direktes Umfeld.
// „Meine Familie“ zeigt die Verwandten als Jahresringe (jeder Ring ein Grad), „Stammbaum“ den gezeichneten Baum.
// Fotos: wer sie sehen darf, entscheidet der Server (sicht und darfSehen in functions/api/familie.js). Hier wird nur angezeigt, was er schickt.
// Die Daten kommen vom Server der Zentrale (functions/api/familie.js), hier liegen keine Personendaten.
// Layout und Verwandtschaft kommen aus core.js, einer Kopie von stammbaum-core.js aus der Zentrale.
import { parse, layout, life, gaps, status, age, year, genName, W, H, PAIR, ROW } from "./core.js?v=8";

const API = /^(localhost|127\.)/.test(location.hostname) ? "http://localhost:8788/api/familie" : "https://zentrale-c52.pages.dev/api/familie";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const PAD = 24;
const view = $("#view"), canvas = $("#canvas"), size = $("#size"), state = $("#state"), info = $("#info");

let tree = null, D = {}, neuHier = false, L = null, z = 1, nurLinie = false, alle = true, nur = "", zeile = ROW;
// Gemerkt wird je Gerät nur der eigene Zugang (oder die laufende Anfrage)
const merk = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ""; v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} return ""; };
let ich = null, zugang = merk("stammbaum_zugang");
async function api(body) {
  const r = await fetch(API, { method: body ? "POST" : "GET", headers: { ...(body ? { "content-type": "application/json" } : {}), ...(zugang ? { authorization: "Bearer " + zugang } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || "Das ging gerade nicht."), j);
  return j;
}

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
  if ($("#baum").hidden || !L) return;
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
const at = (p) => tree.list.indexOf(p);

const ST = { lebt: "lebt", tot: "verstorben", offen: "unbekannt" };
const verdeckt = (p, x) => (p.f.verdeckt || "").split(", ").includes(x);   // bekannt, gehört aber nicht zum eigenen Umfeld
function fehlend(p) {
  const f = p.f, m = [];
  if (!p.dad) m.push("Vater");
  if (!p.mom) m.push("Mutter");
  if (!f.geboren) m.push("Geburtsjahr");
  if (!f.geschlecht) m.push("Geschlecht");
  if (p.sex === "w" && !f.geburtsname && p !== tree.root) m.push("Geburtsname");
  if (status(p) === "offen") m.push("lebt noch?");
  return m.filter((x) => !verdeckt(p, x));
}

/* ---------- Tafel rechts ---------- */
function auf(html) {
  info.innerHTML = `<button class="link x" type="button" aria-label="Schließen">✕</button>` + html;
  info.hidden = false; $("#schleier").hidden = false; info.scrollTop = 0;
  info.querySelector(".x").onclick = zu;
  info.querySelectorAll("[data-p]").forEach((b) => b.onclick = () => { const q = tree.list[+b.dataset.p]; zeig(q); center(q); });
  info.querySelectorAll("[data-foto]").forEach((b) => b.onclick = () => fotoTafel(tree.by.get(b.dataset.foto)));
  info.querySelectorAll("[data-ein]").forEach((b) => b.onclick = () => einladen(tree.by.get(b.dataset.ein), b));
}
function mark(p) {
  canvas.querySelectorAll(".sb-c.on").forEach((e) => e.classList.remove("on"));
  const c = p && canvas.querySelector(`[data-i="${at(p)}"]`); if (c) c.classList.add("on");
}
function zu() { info.hidden = true; $("#schleier").hidden = true; mark(null); }
$("#schleier").onclick = zu;
addEventListener("keydown", (e) => { if (e.key === "Escape" && !info.hidden) zu(); });

const wer = (q) => `<button class="link" type="button" data-p="${at(q)}">${esc(q.name)}</button>`;
const reihe = (k, v, cls = "") => v ? `<dt>${k}</dt><dd class="${cls}">${v}</dd>` : "";

function zeig(p) {
  mark(p);
  const f = p.f, a = age(p), st = status(p), fehlt = fehlend(p);
  const foto = D.fotos[p.name], meins = D.meine[p.name], darf = D.darfFoto.includes(p.name), da = D.dabei.includes(p.name);
  let h = `<div class="portrait">${foto ? `<button class="bild" type="button" id="gross" aria-label="Foto groß ansehen">${kopf(p)}</button>` : `<span class="bild">${kopf(p)}</span>`}<div><h2>${esc(p.name)}</h2><p class="rel">${esc(p === ich ? "Das bist du" : p.rel || "Noch nicht verbunden")}${st === "tot" ? " · verstorben" : st === "offen" ? " · lebt? unbekannt" : ""}</p>${da && p !== ich ? `<span class="da">Ist auch hier dabei</span>` : ""}</div></div><div id="vollbild"></div>`
    + (meins ? `<p class="hint">${esc(werSieht(meins))}</p>` : "")
    + (darf || D.einladbar.includes(p.name) || (foto && p === ich) ? `<div class="reihe">${darf && (meins || !foto || p === ich) ? `<button class="${foto ? "chip" : "btn"}" type="button" data-foto="${esc(p.name)}">${meins ? "Foto und Sichtbarkeit" : "Foto hochladen"}</button>` : ""}${foto && p === ich && !meins ? `<button class="chip" type="button" id="wegfoto">Foto entfernen</button>` : ""}${D.einladbar.includes(p.name) ? `<button class="chip" type="button" data-ein="${esc(p.name)}">Einladen</button>` : ""}</div>` : "") + `<dl>`
    + reihe("Offiziell", esc(f.offiziell))
    + reihe("Geburtsname", esc(f.geburtsname))
    + reihe("Geboren", esc(f.geboren) + (a ? ` (${a} Jahre)` : ""))
    + reihe("Gestorben", f.gestorben ? esc(/^ja$/i.test(f.gestorben) ? "Datum offen" : f.gestorben) : "")
    + reihe("Eltern", [p.dad, p.mom].filter(Boolean).map(wer).join("<br>"))
    + reihe("Partner", p.mates.map(wer).join("<br>"))
    + reihe("Geheiratet", esc(f.geheiratet || (p.mates.find((m) => m.f.geheiratet) || { f: {} }).f.geheiratet))
    + reihe("Kinder", p.kids.map(wer).join("<br>"))
    + reihe("Geschwister", [...new Set([...(p.dad ? p.dad.kids : []), ...(p.mom ? p.mom.kids : [])])].filter((x) => x !== p).map(wer).join("<br>"))
    + reihe("Wohnort", esc(f.wohnort)) + "</dl>";

  if (fehlt.length) h += `<div class="unsicher"><b>Hier fehlt noch:</b> ${esc(fehlt.join(", "))}</div>`;
  const plus = [!p.dad && !verdeckt(p, "Vater") && ["vater", "Vater"], !p.mom && !verdeckt(p, "Mutter") && ["mutter", "Mutter"], ["partner", "Partner"], ["kind", "Kind"], (p.dad || p.mom) && ["geschwister", "Geschwister"]].filter(Boolean);
  h += `<div class="bt">Mitmachen</div><div class="hint">Jede Kleinigkeit hilft und steht sofort im Stammbaum.</div>`
    + `<div class="reihe"><button class="btn" type="button" id="stimmt">Angaben ergänzen</button><button class="chip" type="button" id="hinweis">Etwas schreiben</button></div>`
    + (baender(p).length || D.eigene?.includes(p.name) ? `<div class="hint">Falsch eingetragen?</div><div class="reihe">${baender(p).length ? `<button class="chip" type="button" id="umh">Falsch zugeordnet</button>` : ""}${D.eigene?.includes(p.name) ? `<button class="chip" type="button" id="loesch">Person löschen</button>` : ""}</div>` : "")
    + `<div class="hint">Jemand fehlt?</div><div class="reihe">` + plus.map(([k, t]) => `<button class="chip" type="button" data-als="${k}">＋ ${t}</button>`).join("") + `</div>`;
  auf(h);
  const g = $("#gross"); if (g) g.onclick = async () => { const v = $("#vollbild"); if (v.innerHTML) { v.innerHTML = ""; return; } try { v.innerHTML = `<img class="voll" src="${(await api({ art: "fotogross", name: p.name })).bild}" alt="Foto von ${esc(p.name)}">`; } catch {} };
  const wf = $("#wegfoto"); if (wf) wf.onclick = async () => { wf.disabled = true; try { await api({ art: "fotoweg", name: p.name }); await frisch(); zeig(tree.by.get(p.name)); } catch (e) { wf.textContent = e.message; } };
  $("#stimmt").onclick = () => formular(p, "aendern");
  $("#hinweis").onclick = () => formular(p, "hinweis");
  const um = $("#umh"), lo = $("#loesch"); if (um) um.onclick = () => zuordnung(p); if (lo) lo.onclick = () => loeschen(p);
  info.querySelectorAll("[data-als]").forEach((b) => b.onclick = () => formular(p, "neu", b.dataset.als));
}

function melden(t) { const m = document.createElement("p"); m.className = "gut"; m.setAttribute("role", "status"); m.textContent = t; (info.querySelector(".portrait") || info.querySelector("h2")).before(m); }
/* ---------- Falsch zugeordnet: Verbindungen lösen und umhängen, selbst Angelegte löschen ---------- */
const rolle = (q, als) => als === "vater" ? "Vater" : als === "mutter" ? "Mutter" : als === "kind" ? (q.sex === "w" ? "Tochter" : q.sex === "m" ? "Sohn" : "Kind") : als === "geschwister" ? (q.sex === "w" ? "Schwester" : q.sex === "m" ? "Bruder" : "Geschwister") : q.sex === "w" ? "Partnerin" : "Partner";
const baender = (p) => [...(p.dad ? [["vater", p.dad]] : []), ...(p.mom ? [["mutter", p.mom]] : []), ...p.mates.map((m) => ["partner", m]), ...p.kids.map((k) => ["kind", k])];
function zuordnung(p) {
  const l = baender(p);
  auf(`<h2>Wer ist falsch zugeordnet?</h2><p class="rel">bei ${esc(p.name)}</p>` + l.map(([als, q], i) => `<button class="treffer" type="button" data-b="${i}"><b>${esc(q.name)}</b><small>steht hier als ${rolle(q, als)}</small></button>`).join("")
    + `<p class="hint">Geschwister ergeben sich aus den Eltern.</p><div class="reihe"><button class="chip" type="button" id="zurueck">Zurück</button></div>`);
  info.querySelectorAll("[data-b]").forEach((b) => b.onclick = () => umhaengen(p, ...l[+b.dataset.b])); $("#zurueck").onclick = () => zeig(p);
}
async function sende(body, btn, gut) {   // schickt eine Änderung, zeigt das Ergebnis
  btn.disabled = true;
  try {
    const a = await api({ art: "vorschlag", ...body });
    if (a.drin || a.weg) { await frisch(); gut(); return; }
    auf(`<h2>Danke!</h2><p class="hint">Ist notiert. Das hat jemand anderes eingetragen, deshalb schaut Tobias kurz drauf.</p><div class="reihe"><button class="btn" type="button" id="weiter">Weiter</button></div>`);
    $("#weiter").onclick = () => zeig(tree.by.get(body.person));
  } catch (er) { if (er.neu) { raus(); return; } info.querySelector(".fehler").textContent = er.message; btn.disabled = false; }
}
function umhaengen(p, als, q) {
  const leute = tree.list.filter((x) => x !== q).sort((a, b) => a.name.localeCompare(b.name, "de")), tipp = (als === "vater" || als === "mutter") && p.mates.find((m) => !(als === "vater" ? m.dad : m.mom) && !verdeckt(m, als === "vater" ? "Vater" : "Mutter"));   // meistens war der Partner gemeint
  const rollen = ["vater", "mutter", "kind", "geschwister", "partner"].filter((a) => !(a === "vater" && q.sex === "w") && !(a === "mutter" && q.sex === "m"));
  const von = (x) => `<option value="${esc(x.name)}"${x === tipp ? " selected" : ""}>${esc(x.name)}</option>`;
  auf(`<h2>Wo gehört ${esc(q.name)} hin?</h2><p class="rel">Bisher ${rolle(q, als)} von ${esc(p.name)}</p><form id="um"><label>${esc(q.name)} ist<select class="feld" name="zielAls">${rollen.map((a) => `<option value="${a}"${a === als ? " selected" : ""}>${rolle(q, a)}</option>`).join("")}</select></label>
    <label>von<select class="feld" name="ziel"><option value="">Bitte wählen</option>${leute.map(von).join("")}</select></label>
    <p class="fehler" role="alert"></p><div class="reihe"><button class="btn" type="submit">Umhängen</button><button class="chip" type="button" id="nurweg">Nur hier entfernen</button><button class="chip" type="button" id="zurueck">Zurück</button></div></form>`);
  const fo = $("#um"), fertig = () => { const x = tree.by.get(q.name); zeig(x); center(x); melden("Danke! Ist geändert."); };
  fo.onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(fo)); if (!v.ziel) { fo.querySelector(".fehler").textContent = "Zu wem gehört die Person? Sonst tipp auf „Nur hier entfernen“."; return; } if (v.ziel === p.name && v.zielAls === als) { fo.querySelector(".fehler").textContent = "So steht es schon da."; return; } sende({ was: "verbindung", person: p.name, als, zu: q.name, ziel: v.ziel, zielAls: v.zielAls }, fo.querySelector("[type=submit]"), fertig); };
  $("#nurweg").onclick = (e) => sende({ was: "verbindung", person: p.name, als, zu: q.name }, e.currentTarget, () => { zeig(tree.by.get(p.name)); melden(`${q.name} steht hier nicht mehr. Die Person selbst bleibt erhalten.`); });
  $("#zurueck").onclick = () => zuordnung(p);
}
function loeschen(p) {
  auf(`<h2>${esc(p.name)} löschen?</h2><p class="hint">Die Person verschwindet für alle aus dem Stammbaum. Steht sie nur an der falschen Stelle, häng sie lieber um.</p><p class="fehler" role="alert"></p><div class="reihe"><button class="btn" type="button" id="ja">Löschen</button>${baender(p).length ? `<button class="chip" type="button" id="um2">Umhängen</button>` : ""}<button class="chip" type="button" id="zurueck">Zurück</button></div>`);
  $("#ja").onclick = (e) => sende({ was: "weg", person: p.name }, e.currentTarget, () => { auf(`<h2>Gelöscht</h2><p class="hint">${esc(p.name)} steht nicht mehr im Stammbaum.</p>`); });
  const u = $("#um2"); if (u) u.onclick = () => zuordnung(p); $("#zurueck").onclick = () => zeig(p);
}

const ALS = { vater: "Vater", mutter: "Mutter", partner: "Partner oder Partnerin", kind: "Kind", geschwister: "Bruder oder Schwester" };
function formular(p, was, als) {
  const neu = was === "neu", f = neu ? {} : p.f, w = (k) => esc(f[k] === "ja" && k === "gestorben" ? "" : f[k]);
  const feld = (l, n, v = "", ph = "") => `<label>${l}<input class="feld" name="${n}" value="${v}" placeholder="${ph}" autocomplete="off" maxlength="80"></label>`;
  const st = neu ? "" : status(p);
  const wahl = (l, n, o, v) => `<label>${l}<select class="feld" name="${n}">${o.map(([k, t]) => `<option value="${k}"${k === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
  auf(`<h2>${was === "hinweis" ? "Etwas schreiben" : neu ? ALS[als] : "Angaben ergänzen"}</h2><p class="rel">${neu ? "von" : "zu"} ${esc(p.name)}</p><form id="mit">`
    + (was === "hinweis" ? "" : feld("Name", "name", neu ? "" : esc(p.name), "Vorname Nachname, wie ihn alle kennen")
      + feld("Offizieller Name", "Offiziell", w("offiziell"), "falls anders, z. B. Johann statt Hans")
      + (neu && !/kind|partner|geschwister/.test(als) ? "" : wahl("Geschlecht", "Geschlecht", [["", "keine Angabe"], ["w", "weiblich"], ["m", "männlich"]], p && !neu ? p.sex : ""))
      + feld("Geburtsname", "Geburtsname", w("geburtsname"), "falls anders") + feld("Geboren", "Geboren", w("geboren"), "TT.MM.JJJJ oder nur das Jahr") + `<div class="hint">Mit dem ganzen Datum kann sich die Person hier auch selbst anmelden.</div>`
      + wahl("Lebt noch?", "st", [["", "weiß ich nicht"], ["lebt", "ja"], ["tot", "nein, verstorben"]], st === "offen" ? "" : st) + `<div id="totfeld">` + feld("Gestorben", "Gestorben", w("gestorben"), "Datum oder Jahr") + `</div>`)
    + `<label>${was === "hinweis" ? "Was weißt du?" : "Noch etwas dazu? (freiwillig)"}<textarea class="feld" name="text" maxlength="2000" placeholder="Zum Beispiel: Er hatte noch einen Bruder. Oder: Davon habe ich ein Foto."></textarea></label>`
    + `<p class="fehler" role="alert"></p><div class="reihe"><button class="btn" type="submit">Abschicken</button><button class="chip" type="button" id="zurueck">Zurück</button></div></form>`);
  const fo = $("#mit"), msg = fo.querySelector(".fehler"), tot = () => { if (fo.elements.st) $("#totfeld").hidden = fo.elements.st.value !== "tot"; };
  tot(); fo.addEventListener("input", tot); $("#zurueck").onclick = () => zeig(p);
  fo.onsubmit = async (e) => {
    e.preventDefault(); msg.textContent = "";
    const v = Object.fromEntries(new FormData(fo)), alt = { Geschlecht: neu ? "" : p.sex, Offiziell: f.offiziell || "", Geburtsname: f.geburtsname || "", Geboren: f.geboren || "", Gestorben: f.gestorben || "" }, felder = {};
    for (const k of ["Geschlecht", "Offiziell", "Geburtsname", "Geboren"]) if ((v[k] || "").trim() && v[k].trim() !== alt[k]) felder[k] = v[k].trim();
    if (v.st === "tot" && (neu || st !== "tot" || (v.Gestorben.trim() && v.Gestorben.trim() !== alt.Gestorben))) felder.Gestorben = v.Gestorben.trim() || "ja";
    if (v.st === "lebt" && (neu || st !== "lebt")) felder.Lebt = "ja";
    if (neu && !v.name.trim()) { msg.textContent = "Der Name fehlt noch. Ein Vorname reicht auch."; return; }
    const nurText = was === "aendern" && !Object.keys(felder).length && v.name.trim() === p.name;
    if ((nurText || was === "hinweis") && !v.text.trim()) { msg.textContent = "Da steht noch nichts Neues."; return; }
    const btn = fo.querySelector("[type=submit]"), schick = async (meinst) => {
      const a = await api({ art: "vorschlag", was: nurText ? "hinweis" : was, person: p.name, als, name: v.name, felder, text: v.text, meinst });
      if (a.meinst) {   // anders geschrieben, aber bekannt
        auf(`<h2>Meintest du ${esc(a.meinst)}?</h2><p class="hint">${a.meinst === v.name.trim() ? "" : `Du hast „${esc(v.name.trim())}“ geschrieben. `}${esc(a.meinst)} steht schon im Stammbaum und wird dann nur verbunden.</p><p class="fehler" role="alert"></p><div class="reihe"><button class="btn" type="button" id="ja">Ja, genau</button><button class="chip" type="button" id="nein">Nein, jemand anderes</button></div>`);
        const klick = (id, m) => $(id).onclick = async () => { $("#ja").disabled = $("#nein").disabled = true; try { await schick(m); } catch (er) { info.querySelector(".fehler").textContent = er.message; $("#ja").disabled = $("#nein").disabled = false; } };
        klick("#ja", a.meinst); klick("#nein", "nein"); return;
      }
      if (a.schon || a.verbunden || a.drin) {
        const n = a.schon || a.verbunden || a.drin; if (!a.schon) await frisch();
        const q = tree.by.get(n); if (q) { zeig(q); center(q); } melden(a.schon ? `${n} steht schon drin.` : !a.verbunden ? "Danke! Ist eingetragen." : `${n} war schon bekannt und ist jetzt mit dir verbunden.`); return;
      }
      auf(`<h2>Danke!</h2><p class="hint">Ist notiert. Bisher steht dort etwas anderes, deshalb schaut Tobias kurz drauf. Weiß es noch jemand aus der Familie genauso, wird es auch ohne ihn übernommen.</p><div class="reihe"><button class="btn" type="button" id="weiter">Weiter</button></div>`);
      $("#weiter").onclick = () => zeig(p);
    };
    btn.disabled = true;
    try { await schick(); } catch (er) { if (er.neu) { raus(); return; } msg.textContent = er.message; btn.disabled = false; }
  };
}

/* ---------- Was noch offen ist ---------- */
const luecken = () => gaps(tree).map((g) => ({ ...g, miss: g.miss.flatMap((x) => x === "Eltern" ? ["Vater", "Mutter"] : x === "Geburtsdatum" ? ["Geburtsjahr"] : [x]).filter((x) => !verdeckt(g.p, x)) })).filter((g) => g.miss.length);
function offen() {
  mark(null);
  const l = luecken();
  auf(`<h2>Das wissen wir noch nicht</h2><div class="hint">Tipp jemanden an, wenn du helfen kannst.</div>`
    + l.slice(0, 80).map(({ p, miss }) => `<button class="treffer" type="button" data-p="${at(p)}"><b>${esc(p.name)}</b><small>${esc([life(p), "fehlt: " + miss.join(", ")].filter(Boolean).join(" · "))}</small></button>`).join(""));
}

/* ---------- Zeichnen ---------- */
function legende() {
  const n = { lebt: 0, tot: 0, offen: 0 };
  L.cards.forEach((c) => n[status(c.p)]++);
  const b = (k, t) => n[k] ? `<button type="button" data-st="${k}" aria-pressed="${nur === k}">${t}</button>` : "";
  const g = luecken().length;
  $("#keyrow").innerHTML = b("lebt", `<span class="dotk"></span>${n.lebt} leben`)
    + b("tot", `<b>†</b> ${n.tot} verstorben`) + b("offen", `<b>?</b> ${n.offen} unbekannt`)
    + (g ? `<button type="button" id="offenbtn" style="color:var(--warn)">? ${g} offene Fragen</button>` : "")
    + '<span class="seite"><i style="background:var(--moss)"></i>Vaters Seite</span>'
    + '<span class="seite"><i style="background:var(--brass)"></i>Mutters Seite</span>'
    + (L.cards.some((c) => c.p.side === "p") ? `<span class="seite"><i style="background:var(--partner)"></i>Familie von ${esc(ich.mates.map((m) => m.name.split(" ")[0]).join(" und "))}</span>` : "");
  $("#keyrow").querySelectorAll("[data-st]").forEach((x) => x.onclick = () => {
    nur = nur === x.dataset.st ? "" : x.dataset.st; dim(); legende();
  });
  const ob = $("#offenbtn"); if (ob) ob.onclick = offen;
}
function dim() {
  canvas.querySelectorAll(".sb-c").forEach((e) => e.classList.toggle("dim", !!nur && status(tree.list[+e.dataset.i]) !== nur));
}

function paint(bleib = false) {
  L = layout(tree, nurLinie, zeile, alle, true);
  if (!tree.root) { state.hidden = false; state.textContent = "Noch leer."; return; }
  state.hidden = true;
  const path = (d, s) => `<path class="sb-l ${s}" d="${d}"/>`;
  const svg = L.pairs.map((p) => path(`M${p.x} ${p.y}h${PAIR}`, p.side)).join("") + L.lines.map((l) => {
    const xs = [l.x, ...l.kids.map((k) => k.x)], a = Math.min(...xs), b = Math.max(...xs);
    return path(`M${l.x} ${l.y}V${l.bar}` + (b - a > 1 ? `M${a} ${l.bar}H${b}` : "") + l.kids.map((k) => `M${k.x} ${l.bar}V${k.y}`).join(""), l.side);
  }).join("");
  canvas.style.width = L.w + "px"; canvas.style.height = L.h + "px";
  canvas.innerHTML = `<svg width="${L.w}" height="${L.h}">${svg}</svg>` + L.cards.map(({ p, x, y }) => {
    const sub = p.rel === "Ich" ? "Du" : p.rel.startsWith("Partner") ? "" : p.rel;
    const st = status(p), a = age(p), l = life(p) + (a ? ` · ${a}` : "");
    const f = fehlend(p), luecke = f.length >= 2;
    return `<button type="button" class="sb-c ${p.side} ${st}${luecke ? " luecke" : ""}${D.fotos[p.name] ? " mitfoto" : ""}" data-i="${at(p)}" style="left:${x}px;top:${y}px"`
      + ` aria-label="${esc(`${p.name}, ${p.rel}, ${ST[st]}${f.length ? ", es fehlt " + f.join(", ") : ""}`)}">`
      + (D.fotos[p.name] ? `<img class="f" src="${D.fotos[p.name]}" alt="">` : "") + `<span class="st">${st === "tot" ? "†" : st === "offen" ? "?" : ""}</span><b>${esc(p.name)}</b>`
      + (sub || p.f.geburtsname ? `<small>${esc([sub, p.f.geburtsname && "geb. " + p.f.geburtsname].filter(Boolean).join(" · "))}</small>` : "")
      + (l ? `<small>${esc(l)}</small>` : "")
      + (luecke ? `<span class="fehlt">? ${f.length}</span>` : "") + `</button>`;
  }).join("");
  canvas.querySelectorAll(".sb-c").forEach((b) => b.onclick = () => { if (!moved) zeig(tree.list[+b.dataset.i]); });
  $("#alt").hidden = !L.fern; $("#alt").textContent = `Ältere Vorfahren (${L.fern})`;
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
addEventListener("resize", () => { if (L && !$("#baum").hidden) zoom(z); });

/* ---------- Knöpfe ---------- */
$("#zumir").onclick = () => { if (z < .7) { zeile = ROW; paint(true); zoom(.9); } center(tree.root); };
$("#ganz").onclick = () => { zeile = ROW; paint(); };
$("#plus").onclick = () => zoom(z * 1.25);
$("#minus").onclick = () => zoom(z / 1.25);
$("#linie").onclick = (e) => { nurLinie = !nurLinie; e.currentTarget.setAttribute("aria-pressed", nurLinie); zu(); zeile = ROW; paint(); };
$("#alt").onclick = (e) => { alle = !alle; e.currentTarget.setAttribute("aria-pressed", alle); zu(); zeile = ROW; paint(); };

/* ---------- Gesichter und Ringe ---------- */
const vorname = (p) => p.name.split(" ")[0];
const kuerzel = (n) => { const w = n.replace(/\(.*?\)/g, "").trim().split(/[\s-]+/); return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase(); };
const kopf = (p) => `<span class="kopf ${p === ich ? "me selbst" : p.side || ""} ${status(p) === "tot" ? "tot" : ""} ${D.fotos[p.name] ? "hatfoto" : ""}">${D.fotos[p.name] ? `<img src="${D.fotos[p.name]}" alt="">` : esc(kuerzel(p.name))}</span>`;
const ringVon = (p) => { const g = D.grade[p.name]; return p === ich ? 0 : p.gen > 3 || !g || g > 4 ? 5 : g; };
const mini = (n) => `<svg class="mini" viewBox="0 0 100 100" aria-hidden="true"><circle class="kern" cx="50" cy="50" r="9"/>${[20, 31, 42].map((r, i) => `<circle class="${n > i ? "an" : ""}" cx="50" cy="50" r="${r}"/>`).join("")}${n === 9 ? `<circle class="an" cx="50" cy="50" r="48" style="stroke-width:3"/>` : ""}</svg>`;
const RINGE = { 1: ["Ganz nah", "Partner, Eltern, Kinder und Schwiegereltern"], 2: ["Zweiter Ring", "Geschwister, Großeltern und Enkel"], 3: ["Dritter Ring", "Tanten, Onkel, Nichten, Neffen und Urgroßeltern"], 4: ["Vierter Ring", "Cousins, Cousinen und weitere Verwandte"], 5: ["Die Wurzeln", "Vorfahren und alle, die noch dazugehören"] };
const STUFE = [[1, "Ganz nah", "Partner, Eltern, Kinder, Schwiegereltern"], [2, "Bis zum 2. Grad", "dazu Geschwister, Großeltern, Enkel"], [3, "Bis zum 3. Grad", "dazu Tanten, Onkel, Nichten, Neffen"], [9, "Alle aus meinem Umfeld", "dazu Cousins und Cousinen"], [0, "Nur ich", "Noch niemand sonst, du kannst es später freigeben"]];
const zeugen = (stufe, aus = []) => Object.entries(D.sicht).filter(([n, g]) => (stufe === 9 || g <= stufe) && !aus.includes(n)).map(([n]) => n);
const werSieht = (m) => { const n = zeugen(m.stufe, m.aus).length; return m.stufe === 0 || !n ? "Dieses Foto siehst nur du. Und Tobias, der die Seite verwaltet." : `Dieses Foto ist für ${n} ${n === 1 ? "Person" : "Personen"} aus deiner Familie freigegeben.`; };

/** Reihenfolge auf dem Ring: unten die Jüngeren, links Vaters Seite, rechts Mutters Seite, oben die Älteren. */
function ringe() {
  const R = [0, 18, 29.5, 39, 46.4], GR = [17, 11.5, 9.6, 7.8, 6.2], ort = (p) => p.gen < 0 ? 0 : p.side === "v" ? 1 + p.gen / 10 : p.side === "m" ? 3 - p.gen / 10 : p.side === "p" ? 4 : 3.5;
  const knopf = (p, x, y, g, r) => `<button type="button" class="${p === ich ? "ich" : ""}" data-p="${at(p)}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;width:${g.toFixed(2)}%;font-size:${(g * .36).toFixed(2)}cqw;--r:${r}" aria-label="${esc(p.name + (p === ich ? ", das bist du" : ", " + p.rel))}" title="${esc(p.name)}">${kopf(p)}</button>`;
  let h = `<svg viewBox="0 0 100 100" aria-hidden="true">${[3, 2, 1, 0].map((i) => `<circle class="r${i}" cx="50" cy="50" r="${R[i + 1]}"/>`).join("")}</svg>`;
  for (let r = 4; r > 0; r--) {
    const l = tree.list.filter((p) => ringVon(p) === r).sort((a, b) => ort(a) - ort(b)); if (!l.length) continue;
    const g = Math.min(GR[r], 2 * Math.PI * R[r] / l.length * .9), start = Math.PI / 2 + (r % 2 ? 0 : Math.PI / l.length);
    l.forEach((p, i) => { const w = start + 2 * Math.PI * i / l.length; h += knopf(p, 50 + R[r] * Math.cos(w), 50 + R[r] * Math.sin(w), g, r); });
  }
  return h + knopf(ich, 50, 50, GR[0], 0);
}
function heim() {
  const foto = D.fotos[ich.name], fragen = luecken().length, offen = D.einladbar.length;
  const gen = new Set(tree.list.filter((p) => p.rel).map((p) => p.gen)).size, tu = (id, erst, bild, t, x) => `<button type="button" id="${id}" class="${erst ? "erst" : ""}"><span class="bildchen">${bild}</span><span><b>${t}</b><small>${x}</small></span><span class="pf" aria-hidden="true">›</span></button>`;
  const ic = (d) => `<svg viewBox="0 0 52 52" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const gesicht = ic('<circle cx="26" cy="21" r="8"/><path d="M11 43c2-9 8-13 15-13s13 4 15 13"/>'), weiter = ic('<circle cx="14" cy="26" r="5"/><circle cx="38" cy="13" r="5"/><circle cx="38" cy="39" r="5"/><path d="M18.5 23.5 33.5 15.5M18.5 28.5l15 8"/>'), frage = ic('<path d="M19 19c0-5 3.500-8 7.500-8s7.500 3 7.500 7c0 6-7.500 6.500-7.500 13"/><circle cx="26.500" cy="39" r=".8" fill="currentColor"/>');
  const meins = D.meine[ich.name], kann = D.darfFoto.includes(ich.name);
  const gruppe = (r) => {
    const l = tree.list.filter((p) => ringVon(p) === r && p !== ich).sort((a, b) => a.gen - b.gen || ((year(a.f.geboren) || 9999) - (year(b.f.geboren) || 9999))); if (!l.length) return "";
    const karte = (p) => `<button type="button" data-p="${at(p)}"><span class="bild">${kopf(p)}</span><b>${esc(p.name)}</b><small>${esc(p.rel || "")}</small>${life(p) ? `<small>${esc(life(p))}</small>` : ""}</button>`, n = r === 5 ? 9 : 99;
    return `<section class="ringgruppe"><h3>${r < 5 ? mini(r === 4 ? 9 : r) : ""}${RINGE[r][0]}</h3><p>${RINGE[r][1]}</p><div class="leute">${l.slice(0, n).map(karte).join("")}</div>${l.length > n ? `<button class="chip mehr" type="button">Alle ${l.length} zeigen</button><div class="leute" hidden style="margin-top:16px">${l.slice(n).map(karte).join("")}</div>` : ""}</section>`;
  };
  $("#heim").innerHTML = `<div class="heimbox"><div class="links"><div class="gruss"><h2>Hallo ${esc(vorname(ich))}${neuHier ? ", schön, dass du da bist" : ""}!</h2><p>${tree.list.length - 1} Menschen aus ${gen} Generationen gehören zu dir. Je näher am Kern, desto enger seid ihr verwandt.</p></div>
    <div><div class="ringe${$("#heim").innerHTML ? "" : " neu"}">${ringe()}</div><p class="ringtext">Tipp ein Gesicht an. Links deines Vaters Seite, rechts deiner Mutter.</p></div></div>
    <div class="rechts"><div class="tu">${!kann ? "" : foto ? tu("t-foto", false, kopf(ich), "Dein Foto", meins ? esc(werSieht(meins)).replace("Dieses Foto ist", "Ist").replace(" aus deiner Familie", "") : "Ansehen oder entfernen") : tu("t-foto", true, gesicht, "Zeig dein Gesicht", "Lade ein Foto von dir hoch. Du bestimmst, wer es sieht.")}
      ${offen ? tu("t-ein", !!foto || !kann, weiter, "Hol die anderen dazu", `${D.dabei.filter((n) => n !== ich.name).length} von ${D.dabei.filter((n) => n !== ich.name).length + offen} sind schon dabei. Jeder Link geht direkt an eine Person.`) : ""}
      ${fragen ? tu("t-frag", false, frage, fragen === 1 ? "Eine Frage ist offen" : fragen + " Fragen sind offen", "Vielleicht weißt du, was uns noch fehlt.") : ""}</div>
    ${[1, 2, 3, 4, 5].map(gruppe).join("")}
    <p class="seitenfuss">Private Familienseite. Jeder sieht nur seine direkte Familie, bei Lebenden nur das Geburtsjahr, bei Kindern gar kein Datum. Fotos sieht nur, wer vom Hochladenden dafür freigegeben ist, und Tobias als Verwalter.<br><a href="/impressum.html">Impressum</a> · <a href="/stammbaum/datenschutz.html">Datenschutz</a></p></div></div>`;
  const h = $("#heim"); h.querySelectorAll("[data-p]").forEach((b) => b.onclick = () => zeig(tree.list[+b.dataset.p]));
  h.querySelectorAll(".mehr").forEach((b) => b.onclick = () => { b.nextElementSibling.hidden = false; b.remove(); });
  const k = (id, f) => { const b = $(id); if (b) b.onclick = f; }; k("#t-foto", () => foto && !meins ? zeig(ich) : fotoTafel(ich)); k("#t-ein", () => weitersagen()); k("#t-frag", offeneFragen);
  $("#wer").innerHTML = kopf(ich); $("#wer").hidden = false;
  const w = ich.name.replace(/\(.*?\)/g, "").trim().split(/\s+/), nach = w.length > 1 ? w[w.length - 1] : "";   // oben steht der eigene Nachname: Jana liest „Familie Keller“
  $("#titel").innerHTML = nach ? `Familie <span class="ak">${esc(nach)}</span>` : 'Deine <span class="ak">Familie</span>'; document.title = nach ? "Familie " + nach : "Deine Familie";
}
const offeneFragen = () => offen();
let gezeichnet = false;
function tab(t) {
  for (const x of ["heim", "baum"]) { $("#" + x).hidden = x !== t; $(`[data-tab="${x}"]`).setAttribute("aria-pressed", x === t); }
  if (t === "baum" && !gezeichnet) { gezeichnet = true; paint(); center(tree.root); }
}
document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { zu(); tab(b.dataset.tab); });
/** Alles neu holen und da bleiben, wo man ist. */
async function frisch() {
  D = await api(); tree = parse(D.inhalt); ich = tree.root; L = layout(tree, nurLinie, zeile, alle, true);   // layout bestimmt auch die Verwandtschaft
  const o = $("#heim").scrollTop; heim(); $("#heim").scrollTop = o;
  if (!$("#baum").hidden) paint(true); else gezeichnet = false;
}

/* ---------- Foto hochladen und freigeben ---------- */
function fotoTafel(p, datei) {
  const meins = D.meine[p.name], selbst = p === ich, tot = status(p) === "tot"; let bild = null, aus = [...(meins?.aus || [])], stufe = meins ? meins.stufe : 2, zx = 0, zy = 0, zz = 1;
  auf(`<h2>${selbst ? "Dein Foto" : "Foto von " + esc(p.name)}</h2><form id="fo"><input type="file" accept="image/*" hidden>
    <div class="schnitt" hidden><canvas width="440" height="440" role="img" aria-label="Ausschnitt, zum Verschieben ziehen"></canvas><input type="range" min="1" max="3.5" step=".01" value="1" aria-label="Näher heran"><span class="hint">Zieh das Bild zurecht, der Regler holt es näher.</span></div>
    ${meins ? `<div class="schnitt" id="jetzt"><span class="bild" style="width:150px;font-size:44px">${kopf(p)}</span></div>` : ""}
    <div class="reihe" style="justify-content:center"><button class="${meins ? "chip" : "btn"}" type="button" id="wahl">${meins ? "Anderes Foto wählen" : "Foto auswählen"}</button></div>
    <div class="bt">Wer darf es sehen?</div><div class="stufen" role="radiogroup" aria-label="Wer darf es sehen?">${STUFE.map(([n, t, x]) => `<label class="stufe"><input type="radio" name="stufe" value="${n}"${n === stufe ? " checked" : ""}>${mini(n)}<span><b>${t}</b><small>${x}</small></span></label>`).join("")}</div>
    <div class="zeugen"></div><p class="hint">${tot ? "Die Grade zählen von dir aus. " : ""}Tobias verwaltet die Seite und sieht jedes Foto. Du kannst alles jederzeit ändern oder löschen.</p>
    <p class="fehler" role="alert"></p><div class="reihe"><button class="btn breit" type="submit">${meins ? "Speichern" : "Foto hochladen"}</button>${meins ? `<button class="chip" type="button" id="loesch">Foto löschen</button>` : ""}</div></form>`);
  const fo = $("#fo"), inp = fo.querySelector("[type=file]"), cv = fo.querySelector("canvas"), box = fo.querySelector(".schnitt"), zr = fo.querySelector("[type=range]"), msg = fo.querySelector(".fehler"), x = cv.getContext("2d");
  const liste = () => {
    const l = Object.keys(D.sicht).filter((n) => stufe === 9 || D.sicht[n] <= stufe), n = l.filter((y) => !aus.includes(y)).length;
    fo.querySelector(".zeugen").innerHTML = !l.length ? `<b>${stufe === 0 ? "Niemand außer dir" : "In diesem Kreis ist gerade niemand"}</b>` : `<b>${n === 1 ? "Diese Person kann" : `Diese ${n} können`} es sehen</b><p>Tipp einen Namen an, wenn jemand es nicht sehen soll.</p><div class="namen">${l.map((y) => `<button type="button" aria-pressed="${!aus.includes(y)}" data-n="${esc(y)}">${esc(y)}</button>`).join("")}</div>`;
    fo.querySelectorAll("[data-n]").forEach((b) => b.onclick = () => { const y = b.dataset.n; aus = aus.includes(y) ? aus.filter((q) => q !== y) : [...aus, y]; liste(); });
  };
  liste(); fo.querySelectorAll("[name=stufe]").forEach((i) => i.onchange = () => { stufe = +i.value; liste(); });
  const mal = (c, k, s) => {   // Ausschnitt: Mitte (zx, zy) in Bildpunkten, zz = Vergrößerung
    const e = Math.min(bild.width, bild.height) / zz, h = e / 2; zx = Math.max(h, Math.min(bild.width - h, zx)); zy = Math.max(h, Math.min(bild.height - h, zy));
    c.fillStyle = "#fff"; c.fillRect(0, 0, s, s); c.drawImage(bild, zx - h, zy - h, e, e, 0, 0, s, s);
  };
  const nimm = async (f) => {
    if (!f) return; msg.textContent = "";
    try { bild = await createImageBitmap(f, { imageOrientation: "from-image" }); } catch { msg.textContent = "Dieses Bild lässt sich nicht öffnen. Bitte ein JPG oder PNG nehmen."; return; }
    zx = bild.width / 2; zy = bild.height > bild.width ? bild.height * .4 : bild.height / 2; zz = 1; zr.value = 1; box.hidden = false; $("#jetzt")?.remove(); $("#wahl").textContent = "Anderes Foto wählen"; $("#wahl").className = "chip"; mal(x, cv, 440); box.scrollIntoView({ block: "nearest" });
  };
  $("#wahl").onclick = () => inp.click(); inp.onchange = () => nimm(inp.files[0]); zr.oninput = () => { zz = +zr.value; mal(x, cv, 440); };
  let zug = null; cv.onpointerdown = (e) => { zug = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); }; cv.onpointerup = cv.onpointercancel = () => { zug = null; };
  cv.onpointermove = (e) => { if (!zug) return; const k = Math.min(bild.width, bild.height) / zz / cv.clientWidth; zx -= (e.clientX - zug[0]) * k; zy -= (e.clientY - zug[1]) * k; zug = [e.clientX, e.clientY]; mal(x, cv, 440); };
  const lade = $("#loesch"); if (lade) lade.onclick = async () => { if (lade.dataset.ja) { lade.disabled = true; try { await api({ art: "fotoweg", name: p.name }); await frisch(); zeig(tree.by.get(p.name)); melden("Das Foto ist gelöscht."); } catch (e) { msg.textContent = e.message; lade.disabled = false; } } else { lade.dataset.ja = 1; lade.textContent = "Wirklich löschen?"; } };
  fo.onsubmit = async (e) => {
    e.preventDefault(); if (!bild && !meins) { msg.textContent = "Wähl zuerst ein Foto aus."; return; }
    const b = fo.querySelector("[type=submit]"), t = b.textContent; b.disabled = true; b.textContent = "Wird gespeichert …"; msg.textContent = "";
    try {
      if (bild) {   // im Browser verkleinert und neu gespeichert: Aufnahmeort und andere Bilddaten bleiben auf dem Gerät
        const c = document.createElement("canvas"), y = c.getContext("2d"); let max = 900, q = .85, gross;
        do { const f = Math.min(1, max / Math.max(bild.width, bild.height)); c.width = Math.round(bild.width * f); c.height = Math.round(bild.height * f); y.fillStyle = "#fff"; y.fillRect(0, 0, c.width, c.height); y.drawImage(bild, 0, 0, c.width, c.height); gross = c.toDataURL("image/jpeg", q); max -= 120; q -= .05; } while (gross.length > 690000 && max > 300);
        let klein, k = 176; do { c.width = c.height = k; mal(y, c, k); klein = c.toDataURL("image/jpeg", .82); k -= 24; } while (klein.length > 39000 && k > 60);
        await api({ art: "foto", name: p.name, bild: gross, klein, stufe, aus });
      } else await api({ art: "sicht", name: p.name, stufe, aus });
      await frisch(); const q = tree.by.get(p.name); zeig(q); melden(bild ? "Gespeichert, dein Foto ist drin." : "Gespeichert."); 
    } catch (er) { if (er.neu) { raus(); return; } msg.textContent = er.name === "TypeError" ? "Keine Verbindung. Bitte gleich nochmal." : er.message; b.disabled = false; b.textContent = t; }
  };
  if (datei) nimm(datei);
}

/* ---------- Weitersagen ---------- */
function weitersagen() {
  mark(null); const da = D.dabei.filter((n) => n !== ich.name), l = D.einladbar.map((n) => tree.by.get(n)).filter(Boolean).sort((a, b) => (D.grade[a.name] ?? 99) - (D.grade[b.name] ?? 99)), n = da.length + l.length;
  auf(`<h2>Hol die anderen dazu</h2><p class="rel">Je mehr mitmachen, desto mehr Gesichter und Geschichten kommen zusammen.</p><div class="balken"><i style="width:${n ? Math.round(da.length / n * 100) : 0}%"></i></div><p class="hint">${da.length} von ${n} aus deinem Umfeld sind dabei.</p>
    ${l.map((p) => `<div class="zeile"><span class="bild">${kopf(p)}</span><span><b>${esc(p.name)}</b><small>${esc(p.rel || "")}</small></span><button class="chip" type="button" data-ein="${esc(p.name)}">Einladen</button></div>`).join("")}
    ${da.length ? `<div class="bt">Schon dabei</div>${da.map((x) => tree.by.get(x)).filter(Boolean).map((p) => `<div class="zeile"><span class="bild">${kopf(p)}</span><span><b>${esc(p.name)}</b><small>${esc(p.rel || "")}</small></span><span></span></div>`).join("")}` : ""}`);
}
async function einladen(p, b) {
  b.disabled = true; const alt = b.textContent; b.textContent = "Moment …";
  let c; try { c = (await api({ art: "einladen", name: p.name })).code; } catch (e) { b.textContent = alt; b.disabled = false; let m = info.querySelector(".fehler"); if (!m) { m = document.createElement("p"); m.className = "fehler"; m.setAttribute("role", "alert"); info.append(m); } m.textContent = e.message; m.scrollIntoView({ block: "nearest" }); return; }
  const link = "https://mau-e.com/stammbaum/#e=" + c, text = `Hey ${vorname(p)}, schau mal, unsere Familie als Stammbaum. Du kannst ein Foto von dir hochladen und selbst bestimmen, wer es sieht. Dein Link: ${link}`;
  auf(`<h2>Einladung für ${esc(vorname(p))}</h2><p class="rel">Der Link ist nur für ${esc(p.name)} und gilt 30 Tage.</p><div class="brief">${esc(text)}</div><div class="reihe">${navigator.share ? `<button class="btn" type="button" id="teil">Verschicken</button>` : ""}<a class="${navigator.share ? "chip" : "btn"}" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">WhatsApp</a><button class="chip" type="button" id="kop">Kopieren</button></div><p class="hint">Beim ersten Öffnen fragt die Seite nach dem Geburtsdatum. So kommt niemand anderes mit dem Link rein.</p><div class="reihe"><button class="link" type="button" id="noch">Noch jemanden einladen</button></div>`);
  const t = $("#teil"); if (t) t.onclick = () => navigator.share({ text }).catch(() => {});
  $("#kop").onclick = async (e) => { const k = e.currentTarget; try { await navigator.clipboard.writeText(text); k.textContent = "Kopiert"; } catch { const s = getSelection(), r = document.createRange(); r.selectNodeContents(info.querySelector(".brief")); s.removeAllRanges(); s.addRange(r); k.textContent = "Markiert, jetzt kopieren"; } };
  $("#noch").onclick = weitersagen;
}

/* ---------- Wer bist du? ---------- */
$("#wer").onclick = () => {
  mark(null);
  auf(`<div class="portrait"><span class="bild">${kopf(ich)}</span><div><h2>${esc(ich.name)}</h2><p class="rel">Das bist du</p></div></div><div class="reihe">${D.darfFoto.includes(ich.name) && (D.meine[ich.name] || !D.fotos[ich.name]) ? `<button class="btn" type="button" data-foto="${esc(ich.name)}">${D.meine[ich.name] ? "Foto und Sichtbarkeit" : "Foto hochladen"}</button>` : ""}<button class="chip" type="button" id="angaben">Meine Angaben</button></div>
    <div class="bt">Angemeldet</div><p class="hint">${D.geraete > 1 ? `Du bist auf ${D.geraete} Geräten angemeldet. Kennst du eins davon nicht, melde die anderen ab.` : "Du bist nur auf diesem Gerät angemeldet."}</p><div class="reihe">${D.geraete > 1 ? `<button class="chip" type="button" id="andere">Andere Geräte abmelden</button>` : ""}<button class="chip" type="button" id="ab">Hier abmelden</button></div>`);
  $("#angaben").onclick = () => zeig(ich);
  const an = $("#andere"); if (an) an.onclick = async () => { an.disabled = true; try { await api({ art: "geraeteweg" }); await frisch(); $("#wer").click(); } catch (e) { an.textContent = e.message; } };
  $("#ab").onclick = async () => { try { await api({ art: "abmelden" }); } catch {} raus(); };
};
function raus() { merk("stammbaum_zugang", ""); location.reload(); }
function tor(html) {
  document.querySelector(".wer")?.remove(); state.hidden = true;
  const box = document.createElement("div"); box.className = "wer"; box.innerHTML = `<div class="werbox">${html}<p class="seitenfuss"><a href="/stammbaum/datenschutz.html">Datenschutz</a> · <a href="/impressum.html">Impressum</a></p></div>`; document.body.appendChild(box); return box;
}
const datum = (n) => `<label>Dein Geburtsdatum${n}<input class="feld" name="geboren" inputmode="numeric" autocomplete="bday" placeholder="TT.MM.JJJJ" maxlength="10"></label>`;
const zahl = (s) => { const m = String(s).trim().match(/^(\d{1,2})[.\/ -]+(\d{1,2})[.\/ -]+(\d{4})$/) || String(s).trim().match(/^(\d{2})(\d{2})(\d{4})$/); return m ? `${m[1].padStart(2, "0")}.${m[2].padStart(2, "0")}.${m[3]}` : ""; };
function anmelden(vor = {}, vorab = "") {
  const box = tor(`<h2>Schön, dass du da bist! Wer bist du?</h2>${vorab ? `<p class="gut">${vorab}</p>` : ""}<div class="hint">Jeder sieht hier nur seine eigene Familie. Sag deshalb einmal kurz, wer du bist. Dieses Gerät merkt es sich.</div>
    <form><label>Dein Name<input class="feld" name="name" autocomplete="name" placeholder="Vorname Nachname" maxlength="80" value="${esc(vor.name)}"></label>${datum("")}
    <p class="fehler" role="alert"></p><div class="reihe"><button class="btn" type="submit">Zum Stammbaum</button></div></form>`);
  const fo = box.querySelector("form"), msg = fo.querySelector(".fehler"), btn = fo.querySelector("button");
  fo.onsubmit = async (e) => {
    e.preventDefault(); const name = fo.elements.name.value.trim(), geboren = zahl(fo.elements.geboren.value);
    if (!/\S\s+\S/.test(name)) { msg.textContent = "Bitte Vorname und Nachname eintragen."; return; }
    if (!geboren) { msg.textContent = "Bitte das Geburtsdatum so eintragen: 24.12.1980"; return; }
    btn.disabled = true; msg.textContent = "";
    try { zugang = ""; zugang = (await api({ art: "anmelden", name, geboren })).zugang; merk("stammbaum_zugang", zugang); await laden(true); }
    catch (er) { if (er.unbekannt) anfragen(name, geboren); else { msg.textContent = er.name === "TypeError" ? "Keine Verbindung. Bitte gleich nochmal." : er.message; btn.disabled = false; } }
  };
}
function anfragen(name, geboren) {
  const box = tor(`<h2>So finde ich dich noch nicht</h2><div class="hint">Vielleicht fehlt dein Geburtsdatum noch im Stammbaum oder es hat sich ein Tippfehler eingeschlichen. Tobias kann dich freischalten.</div>
    <form><label>Zu wem gehörst du? (freiwillig)<textarea class="feld" name="text" maxlength="500" placeholder="Zum Beispiel: Ich bin die Mama von …"></textarea></label>
    <p class="fehler" role="alert"></p><div class="reihe"><button class="btn" type="submit">Tobias fragen</button><button class="chip" type="button">Nochmal eintippen</button></div></form>`);
  const fo = box.querySelector("form"), btn = fo.querySelector(".btn"); fo.querySelector(".chip").onclick = () => anmelden({ name });
  fo.onsubmit = async (e) => { e.preventDefault(); btn.disabled = true;
    try { merk("stammbaum_anfrage", (await api({ art: "anfrage", name, geboren, text: fo.elements.text.value })).anfrage); warten(); }
    catch (er) { fo.querySelector(".fehler").textContent = er.name === "TypeError" ? "Keine Verbindung. Bitte gleich nochmal." : er.message; btn.disabled = false; } };
}
function warten() {
  const box = tor(`<h2>Tobias weiß Bescheid</h2><div class="hint">Sobald er dich freigeschaltet hat, kommst du mit demselben Link auf diesem Gerät direkt rein.</div><p class="fehler" role="status"></p><div class="reihe"><button class="btn" type="button">Nachsehen</button><button class="chip" type="button">Nochmal eintippen</button></div>`);
  box.querySelector(".btn").onclick = async () => { if (!(await stand())) box.querySelector(".fehler").textContent = "Noch nicht freigeschaltet."; };
  box.querySelector(".chip").onclick = () => anmelden();
}
/** Läuft eine Anfrage? true = drin oder neu gefragt. */
async function stand() {
  const a = await api({ art: "stand", anfrage: merk("stammbaum_anfrage") });
  if (a.wartet) return false;
  merk("stammbaum_anfrage", "");
  if (a.zugang) { zugang = a.zugang; merk("stammbaum_zugang", zugang); await laden(); } else anmelden();
  return true;
}

/* ---------- Start ---------- */
async function laden(neu = false) {
  neuHier = neu; await frisch(); document.querySelector(".wer")?.remove(); state.hidden = true;
  $("#tabs").hidden = false; tab("heim");
}
/** Persönlicher Link …/#e=Code: Name steht fest, nur das Geburtsdatum fehlt noch. */
async function einladung(c) {
  let e; try { e = await api({ art: "einladung", code: c }); } catch (er) { if (!er.vorbei) throw er; anmelden({}, "Dieser Link wurde schon benutzt oder ist abgelaufen. Melde dich einfach mit Namen und Geburtsdatum an."); return; }
  const box = tor(`<h2>Hallo ${esc(e.name.split(" ")[0])}!</h2><div class="hint">${esc(e.von)} hat dich auf unsere Familienseite eingeladen. Sag nur noch kurz dein Geburtsdatum, damit hier wirklich du reinkommst. Andere sehen später nur das Jahr.</div>
    <form>${datum("")}<p class="fehler" role="alert"></p><div class="reihe"><button class="btn breit" type="submit">Meine Familie ansehen</button><button class="link" type="button">Ich bin nicht ${esc(e.name)}</button></div></form>`);
  const fo = box.querySelector("form"), msg = fo.querySelector(".fehler"), btn = fo.querySelector(".btn"); fo.querySelector(".link").onclick = () => anmelden();
  fo.onsubmit = async (ev) => {
    ev.preventDefault(); const geboren = zahl(fo.elements.geboren.value); if (!geboren) { msg.textContent = "Bitte das Geburtsdatum so eintragen: 24.12.1980"; return; }
    btn.disabled = true; msg.textContent = "";
    try { zugang = ""; zugang = (await api({ art: "anmelden", code: c, geboren })).zugang; merk("stammbaum_zugang", zugang); await laden(true); } catch (er) { msg.textContent = er.name === "TypeError" ? "Keine Verbindung. Bitte gleich nochmal." : er.message; btn.disabled = false; }
  };
}
for (const k of ["stammbaum_ich", "stammbaum_gast", "stammbaum_name"]) merk(k, "");   // Reste der ersten Fassung
(async () => {
  const c = (location.hash.match(/^#e=([0-9a-f]{48})$/) || [])[1]; if (c) history.replaceState(null, "", location.pathname);   // Code nicht in der Adresse stehen lassen
  try {
    if (zugang) try { await laden(); return; } catch (e) { if (!e.neu) throw e; zugang = ""; merk("stammbaum_zugang", ""); }
    if (c) { await einladung(c); return; }
    if (merk("stammbaum_anfrage")) { if (!(await stand())) warten(); return; }
    anmelden();
  } catch { state.hidden = false; state.textContent = "Der Stammbaum ist gerade nicht erreichbar. Bitte später nochmal öffnen."; }
})();
