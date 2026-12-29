// Familienseite Maué: Wer reinkommt, sagt einmal, wer er ist, und sieht nur sein direktes Umfeld.
// Die Daten kommen vom Server der Zentrale (functions/api/familie.js), hier liegen keine Personendaten.
// Layout und Verwandtschaft kommen aus core.js, einer Kopie von stammbaum-core.js aus der Zentrale.
import { parse, layout, life, gaps, status, age, genName, W, H, PAIR, ROW } from "./core.js";

const API = /^(localhost|127\.)/.test(location.hostname) ? "http://localhost:8788/api/familie" : "https://zentrale-c52.pages.dev/api/familie";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const PAD = 24;
const view = $("#view"), canvas = $("#canvas"), size = $("#size"), state = $("#state"), info = $("#info");

let src = "", tree = null, L = null, z = 1, nurLinie = false, alle = true, nur = "", zeile = ROW;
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

  if (fehlt.length) h += `<div class="unsicher"><b>Hier fehlt noch:</b> ${esc(fehlt.join(", "))}</div>`;
  const plus = [!p.dad && !verdeckt(p, "Vater") && ["vater", "Vater"], !p.mom && !verdeckt(p, "Mutter") && ["mutter", "Mutter"], ["partner", "Partner"], ["kind", "Kind"], (p.dad || p.mom) && ["geschwister", "Geschwister"]].filter(Boolean);
  h += `<div class="bt">Mitmachen</div><div class="hint">Jede Kleinigkeit hilft und steht sofort im Stammbaum.</div>`
    + `<div class="reihe"><button class="btn" type="button" id="stimmt">Angaben ergänzen</button><button class="chip" type="button" id="hinweis">Etwas schreiben</button></div>`
    + `<div class="hint">Jemand fehlt?</div><div class="reihe">` + plus.map(([k, t]) => `<button class="chip" type="button" data-als="${k}">＋ ${t}</button>`).join("") + `</div>`;
  auf(h);
  $("#stimmt").onclick = () => formular(p, "aendern");
  $("#hinweis").onclick = () => formular(p, "hinweis");
  info.querySelectorAll("[data-als]").forEach((b) => b.onclick = () => formular(p, "neu", b.dataset.als));
}

function melden(t) { const m = document.createElement("p"); m.className = "gut"; m.setAttribute("role", "status"); m.textContent = t; info.querySelector("h2").before(m); }
const ALS = { vater: "Vater", mutter: "Mutter", partner: "Partner oder Partnerin", kind: "Kind", geschwister: "Bruder oder Schwester" };
function formular(p, was, als) {
  const neu = was === "neu", f = neu ? {} : p.f, w = (k) => esc(f[k] === "ja" && k === "gestorben" ? "" : f[k]);
  const feld = (l, n, v = "", ph = "") => `<label>${l}<input class="feld" name="${n}" value="${v}" placeholder="${ph}" autocomplete="off" maxlength="80"></label>`;
  const st = neu ? "" : status(p);
  const wahl = (l, n, o, v) => `<label>${l}<select class="feld" name="${n}">${o.map(([k, t]) => `<option value="${k}"${k === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
  auf(`<h2>${was === "hinweis" ? "Etwas schreiben" : neu ? ALS[als] : "Angaben ergänzen"}</h2><p class="rel">${neu ? "von" : "zu"} ${esc(p.name)}</p><form id="mit">`
    + (was === "hinweis" ? "" : feld("Name", "name", neu ? "" : esc(p.name), "Vorname Nachname")
      + (neu && !/kind|partner|geschwister/.test(als) ? "" : wahl("Geschlecht", "Geschlecht", [["", "keine Angabe"], ["w", "weiblich"], ["m", "männlich"]], p && !neu ? p.sex : ""))
      + feld("Geburtsname", "Geburtsname", w("geburtsname"), "falls anders") + feld("Geboren", "Geboren", w("geboren"), "TT.MM.JJJJ oder nur das Jahr") + `<div class="hint">Mit dem ganzen Datum kann sich die Person hier auch selbst anmelden.</div>`
      + wahl("Lebt noch?", "st", [["", "weiß ich nicht"], ["lebt", "ja"], ["tot", "nein, verstorben"]], st === "offen" ? "" : st) + `<div id="totfeld">` + feld("Gestorben", "Gestorben", w("gestorben"), "Datum oder Jahr") + `</div>`)
    + `<label>${was === "hinweis" ? "Was weißt du?" : "Noch etwas dazu? (freiwillig)"}<textarea class="feld" name="text" maxlength="2000" placeholder="Zum Beispiel: Er hatte noch einen Bruder. Oder: Davon habe ich ein Foto."></textarea></label>`
    + `<p class="fehler" role="alert"></p><div class="reihe"><button class="btn" type="submit">Abschicken</button><button class="chip" type="button" id="zurueck">Zurück</button></div></form>`);
  const fo = $("#mit"), msg = fo.querySelector(".fehler"), tot = () => { if (fo.elements.st) $("#totfeld").hidden = fo.elements.st.value !== "tot"; };
  tot(); fo.addEventListener("input", tot); $("#zurueck").onclick = () => zeig(p);
  fo.onsubmit = async (e) => {
    e.preventDefault(); msg.textContent = "";
    const v = Object.fromEntries(new FormData(fo)), alt = { Geschlecht: neu ? "" : p.sex, Geburtsname: f.geburtsname || "", Geboren: f.geboren || "", Gestorben: f.gestorben || "" }, felder = {};
    for (const k of ["Geschlecht", "Geburtsname", "Geboren"]) if ((v[k] || "").trim() && v[k].trim() !== alt[k]) felder[k] = v[k].trim();
    if (v.st === "tot" && (neu || st !== "tot" || (v.Gestorben.trim() && v.Gestorben.trim() !== alt.Gestorben))) felder.Gestorben = v.Gestorben.trim() || "ja";
    if (v.st === "lebt" && (neu || st !== "lebt")) felder.Lebt = "ja";
    if (neu && !v.name.trim()) { msg.textContent = "Der Name fehlt noch. Ein Vorname reicht auch."; return; }
    const nurText = was === "aendern" && !Object.keys(felder).length && v.name.trim() === p.name;
    if ((nurText || was === "hinweis") && !v.text.trim()) { msg.textContent = "Da steht noch nichts Neues."; return; }
    const btn = fo.querySelector("[type=submit]"), schick = async (meinst) => {
      const a = await api({ art: "vorschlag", was: nurText ? "hinweis" : was, person: p.name, als, name: v.name, felder, text: v.text, meinst });
      if (a.meinst) {   // anders geschrieben, aber bekannt
        auf(`<h2>Meintest du ${esc(a.meinst)}?</h2><p class="hint">Du hast „${esc(v.name.trim())}“ geschrieben. ${esc(a.meinst)} steht schon im Stammbaum.</p><p class="fehler" role="alert"></p><div class="reihe"><button class="btn" type="button" id="ja">Ja, genau</button><button class="chip" type="button" id="nein">Nein, jemand anderes</button></div>`);
        const klick = (id, m) => $(id).onclick = async () => { $("#ja").disabled = $("#nein").disabled = true; try { await schick(m); } catch (er) { info.querySelector(".fehler").textContent = er.message; $("#ja").disabled = $("#nein").disabled = false; } };
        klick("#ja", a.meinst); klick("#nein", "nein"); return;
      }
      if (a.schon || a.verbunden || a.drin) {
        const n = a.schon || a.verbunden || a.drin; if (!a.schon) { const j = await api(); tree = parse(j.inhalt); ich = tree.root; paint(true); }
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
  state.hidden = true; $("#stage").hidden = false; $("#tools").hidden = false; $("#keyrow").hidden = false;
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
    return `<button type="button" class="sb-c ${p.side} ${st}${luecke ? " luecke" : ""}" data-i="${at(p)}" style="left:${x}px;top:${y}px"`
      + ` aria-label="${esc(`${p.name}, ${p.rel}, ${ST[st]}${f.length ? ", es fehlt " + f.join(", ") : ""}`)}">`
      + `<span class="st">${st === "tot" ? "†" : st === "offen" ? "?" : ""}</span><b>${esc(p.name)}</b>`
      + (sub || p.f.geburtsname ? `<small>${esc([sub, p.f.geburtsname && "geb. " + p.f.geburtsname].filter(Boolean).join(" · "))}</small>` : "")
      + (l ? `<small>${esc(l)}</small>` : "")
      + (luecke ? `<span class="fehlt">? ${f.length}</span>` : "") + `</button>`;
  }).join("");
  canvas.querySelectorAll(".sb-c").forEach((b) => b.onclick = () => { if (!moved) zeig(tree.list[+b.dataset.i]); });
  $("#alt").hidden = !L.fern; $("#alt").textContent = `Ältere Vorfahren (${L.fern})`;
  $("#wer").textContent = ich.name;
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

/* ---------- Wer bist du? ---------- */
$("#wer").onclick = () => {
  mark(null);
  auf(`<h2>Du bist ${esc(ich.name)}</h2><p class="hint">Du siehst hier nur deine direkte Familie. Andere sehen jeweils ihre.</p><div class="reihe"><button class="chip" type="button" id="ab">Auf diesem Gerät abmelden</button></div>`);
  $("#ab").onclick = async () => { try { await api({ art: "abmelden" }); } catch {} raus(); };
};
function raus() { merk("stammbaum_zugang", ""); location.reload(); }
function tor(html) {
  document.querySelector(".wer")?.remove(); state.hidden = true;
  const box = document.createElement("div"); box.className = "wer"; box.innerHTML = `<div class="werbox">${html}</div>`; document.body.appendChild(box); return box;
}
const datum = (n) => `<label>Dein Geburtsdatum${n}<input class="feld" name="geboren" inputmode="numeric" autocomplete="bday" placeholder="TT.MM.JJJJ" maxlength="10"></label>`;
const zahl = (s) => { const m = String(s).trim().match(/^(\d{1,2})[.\/ -]+(\d{1,2})[.\/ -]+(\d{4})$/) || String(s).trim().match(/^(\d{2})(\d{2})(\d{4})$/); return m ? `${m[1].padStart(2, "0")}.${m[2].padStart(2, "0")}.${m[3]}` : ""; };
function anmelden(vor = {}) {
  const box = tor(`<h2>Schön, dass du da bist! Wer bist du?</h2><div class="hint">Jeder sieht hier nur seine eigene direkte Familie. Deshalb sag einmal kurz, wer du bist. Dieses Gerät merkt es sich.</div>
    <form><label>Dein Name<input class="feld" name="name" autocomplete="name" placeholder="Vorname Nachname" maxlength="80" value="${esc(vor.name)}"></label>${datum("")}
    <p class="fehler" role="alert"></p><div class="reihe"><button class="btn" type="submit">Zum Stammbaum</button></div></form>`);
  const fo = box.querySelector("form"), msg = fo.querySelector(".fehler"), btn = fo.querySelector("button");
  fo.onsubmit = async (e) => {
    e.preventDefault(); const name = fo.elements.name.value.trim(), geboren = zahl(fo.elements.geboren.value);
    if (!/\S\s+\S/.test(name)) { msg.textContent = "Bitte Vorname und Nachname eintragen."; return; }
    if (!geboren) { msg.textContent = "Bitte das Geburtsdatum so eintragen: 24.12.1980"; return; }
    btn.disabled = true; msg.textContent = "";
    try { zugang = ""; zugang = (await api({ art: "anmelden", name, geboren })).zugang; merk("stammbaum_zugang", zugang); await laden(); }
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
async function laden() {
  const j = await api();
  document.querySelector(".wer")?.remove();
  tree = parse(j.inhalt); ich = tree.root; paint(); center(tree.root);
}
$("#fuss").innerHTML = `Private Familienseite. Jeder sieht nur seine direkte Familie, bei Lebenden nur das Geburtsjahr, bei Kindern gar kein Datum. `
  + `<a href="/impressum.html">Impressum</a> · <a href="/datenschutz.html">Datenschutz</a>`;
for (const k of ["stammbaum_ich", "stammbaum_gast", "stammbaum_name"]) merk(k, "");   // Reste der ersten Fassung
(async () => {
  try {
    if (zugang) try { await laden(); return; } catch (e) { if (!e.neu) throw e; zugang = ""; merk("stammbaum_zugang", ""); }
    if (merk("stammbaum_anfrage")) { if (!(await stand())) warten(); return; }
    anmelden();
  } catch { state.hidden = false; state.textContent = "Der Stammbaum ist gerade nicht erreichbar. Bitte später nochmal öffnen."; }
})();
