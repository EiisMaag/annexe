/* L'Annexe : la petite Bibliothèque du téléphone.
   Tout est local : les livres arrivent dans un fichier annexe-mobile.json préparé par le PC,
   et restent dans le téléphone (IndexedDB). Rien n'est envoyé nulle part. */
"use strict";

const VERSION_APP = "1.0";
const $app = document.getElementById("app");
const $fichier = document.getElementById("fichier");

/* ---------- petites réserves (localStorage peut manquer : navigation privée) ---------- */
const pref = {
  lire(k, d) { try { const v = localStorage.getItem("annexe." + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  ecrire(k, v) { try { localStorage.setItem("annexe." + k, JSON.stringify(v)); } catch (e) { /* tant pis */ } },
};

/* ---------- IndexedDB : le paquet de livres ---------- */
function base() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open("annexe", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("paquet");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function stocker(cle, valeur) {
  const db = await base();
  return new Promise((ok, ko) => {
    const t = db.transaction("paquet", "readwrite");
    if (valeur === undefined) t.objectStore("paquet").delete(cle); else t.objectStore("paquet").put(valeur, cle);
    t.oncomplete = () => ok(); t.onerror = () => ko(t.error);
  });
}
async function charger(cle) {
  const db = await base();
  return new Promise((ok, ko) => {
    const r = db.transaction("paquet").objectStore("paquet").get(cle);
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
}

/* ---------- état ---------- */
let paquet = null;          // { nom, genere, rayons:[{id,nom,livres:[…]}] }
let livres = new Map();     // id -> livre (avec .rayon)
let index = null;           // index de recherche, construit à la première recherche

function adopter(p) {
  paquet = p; livres = new Map(); index = null;
  for (const r of p.rayons) for (const l of r.livres) { l.rayon = r; livres.set(l.id, l); }
}

/* ---------- utilitaires ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sansAccents = (s) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "");
function joliTitre(t, source) {
  t = String(t || "").trim();
  // un PDF sans titre lisible : on reprend le nom du fichier d'origine
  if (source && /^(unknown|sans[- ]titre|untitled|document)$/i.test(t)) {
    const m = /^(.*?)\.(pdf|txt|md|docx?|epub)\b/i.exec(source);
    if (m) t = m[1].replace(/[_]+/g, " ").replace(/\s+-\s+/g, " – ").trim();
  }
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(t)) t = t.replace(/-pdf$/, "").replace(/-/g, " ");
  if (t && t === t.toUpperCase() && /[A-Z]/.test(t)) t = t.toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function dateFr(iso) {
  try { return new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }); }
  catch (e) { return iso; }
}
function toast(msg) {
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 2800);
}
const SVG = {
  retour: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  loupe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  sommaire: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  reglages: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  fleche: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>',
  livre: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h10"/></svg>',
};

/* Les rayons du PC ont un monde dans le Grand Hall : on reprend son nom et sa couleur. */
const MONDES = {
  "psychologie": { monde: "L'Esprit humain", teinte: "#8b6cd8", vive: "#b9a2ff",
    g: '<circle cx="12" cy="12" r="3"/><circle cx="5" cy="6" r="1.6"/><circle cx="19" cy="6" r="1.6"/><circle cx="5" cy="18" r="1.6"/><circle cx="19" cy="18" r="1.6"/><path d="M6.3 7l3.4 3M17.7 7l-3.4 3M6.3 17l3.4-3M17.7 17l-3.4-3"/>' },
  "communication-digitale": { monde: "Le Nexus digital", teinte: "#2fa7c9", vive: "#6fd6f2",
    g: '<rect x="4" y="9" width="4" height="11"/><rect x="10" y="4" width="4" height="16"/><rect x="16" y="11" width="4" height="9"/><path d="M2 20h20"/>' },
  "marketing": { monde: "Le Marketverse", teinte: "#d6a23a", vive: "#f2c869",
    g: '<path d="M3 15c3-1 4-4 9-4s6 3 9 4"/><path d="M5 19c2-1 4-2 7-2s5 1 7 2"/><path d="M12 11V4l4 2-4 2"/>' },
  "gestion-de-projet": { monde: "Le Domaine des Architectes", teinte: "#c8723e", vive: "#f09a62",
    g: '<path d="M6 21V8l6-4 6 4v13"/><path d="M6 13h12M6 17h12M12 4v17"/>' },
  "developpement-personnel": { nom: "Développement personnel", monde: "Les Jardins de l'Éveil", teinte: "#4fae6f", vive: "#86d79c",
    g: '<path d="M12 21V10"/><path d="M12 10c0-4 3-6 7-6 0 4-3 6-7 6z"/><path d="M12 13c0-3-2-5-6-5 0 3 2 5 6 5z"/>' },
};
function monde(r) {
  return MONDES[r.id] || { monde: "", teinte: "#9a8a6a", vive: "#d8c49a",
    g: '<path d="M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h10"/>' };
}
const nomRayon = (r) => (MONDES[r.id] && MONDES[r.id].nom) || joliTitre(r.nom);
const glyphe = (m) => '<svg class="glyphe" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + m.g + "</svg>";

/* ---------- découpe d'un livre ---------- */
// En-tête : # Titre / Mots-clés / Partage / Source / Nature… puis sections « ## ».
function decouper(livre) {
  if (livre._sections) return livre._sections;
  const lignes = livre.texte.split("\n");
  let i = 0;
  if (lignes[0] && lignes[0].startsWith("# ")) i = 1;
  while (i < lignes.length && /^(mots-cles|partage|source|nature|categories)\s*:/i.test(sansAccents(lignes[i]).trim())) i++;
  const sections = [{ titre: "", lignes: [] }];
  for (; i < lignes.length; i++) {
    const m = /^##\s+(.*)$/.exec(lignes[i]);
    if (m) sections.push({ titre: m[1].trim(), lignes: [] });
    else sections[sections.length - 1].lignes.push(lignes[i]);
  }
  for (const s of sections) s.texte = s.lignes.join("\n").trim();
  // un rayon neuf n'a que des titres vides : on ne garde que ce qui a du contenu
  livre._sections = sections.filter((s, k) => s.texte || (k > 0 && sections.slice(k + 1).some((x) => x.texte)));
  livre._vide = !livre._sections.some((s) => s.texte);
  return livre._sections;
}
const estPage = (t) => /^page\s+\d+$/i.test(t);
function taille(livre) {
  const n = livre.texte.length;
  if (n < 400) return "";
  const pages = Math.max(1, Math.round(n / 1800));
  return "≈ " + pages + (pages > 1 ? " pages" : " page");
}

/* ---------- Markdown → HTML (simple et sûr : tout est échappé d'abord) ---------- */
function enLigne(t) {
  return esc(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}
function markdown(texte) {
  const out = []; let para = []; let liste = null;
  const finPara = () => { if (para.length) { out.push("<p>" + enLigne(para.join(" ")) + "</p>"); para = []; } };
  const finListe = () => { if (liste) { out.push("<" + liste.t + ">" + liste.items.map((x) => "<li>" + enLigne(x) + "</li>").join("") + "</" + liste.t + ">"); liste = null; } };
  for (const brute of texte.split("\n")) {
    const l = brute.trimEnd();
    let m;
    if (!l.trim()) { finPara(); finListe(); continue; }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { finPara(); finListe(); out.push("<h3>" + enLigne(m[2]) + "</h3>"); continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(l.trim())) { finPara(); finListe(); out.push("<hr>"); continue; }
    if ((m = /^\s*[-*+]\s+(.*)$/.exec(l))) { finPara(); if (!liste || liste.t !== "ul") { finListe(); liste = { t: "ul", items: [] }; } liste.items.push(m[1]); continue; }
    if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(l))) { finPara(); if (!liste || liste.t !== "ol") { finListe(); liste = { t: "ol", items: [] }; } liste.items.push(m[1]); continue; }
    if ((m = /^>\s?(.*)$/.exec(l))) { finPara(); finListe(); out.push("<blockquote>" + enLigne(m[1]) + "</blockquote>"); continue; }
    if (liste && /^\s{2,}\S/.test(brute)) { liste.items[liste.items.length - 1] += " " + l.trim(); continue; }
    finListe(); para.push(l.trim());
  }
  finPara(); finListe();
  return out.join("\n");
}

/* ---------- recherche (BM25, comme le catalogue du PC) ---------- */
const MOTS_VIDES = new Set(`a ai au aux avec c ce ces cet cette d dans de des du elle en et est etre il ils je j l la le les leur
lui m ma mais me mes moi mon n ne nos notre nous on ou par pas pour qu que qui s sa se ses si son sur
t ta te tes toi ton tu un une vos votre vous y the of and to is in it for on comment quoi quel quelle
quels quelles est-ce faire fait peux peut veux sais dis donne regler utiliser mettre trouver avoir
savoir aller prendre mieux bien plus moins tout tous toute toutes aussi alors donc car`.split(/\s+/));
function mots(texte) {
  const sortie = [];
  for (let m of sansAccents(texte.toLowerCase()).split(/[^a-z0-9]+/)) {
    if (m.length < 2 || MOTS_VIDES.has(m)) continue;
    if (m.length > 4 && (m.endsWith("s") || m.endsWith("x"))) m = m.slice(0, -1);
    sortie.push(m);
  }
  return sortie;
}
function construireIndex() {
  const passages = []; const df = new Map(); let total = 0;
  for (const l of livres.values()) {
    const tete = mots(l.titre + " " + (l.cles || ""));
    decouper(l).forEach((s, k) => {
      // morceaux d'environ 700 caractères, coupés aux paragraphes
      let morceau = "";
      const pousser = () => {
        if (!morceau.trim()) return;
        const tf = new Map();
        for (const w of mots(s.titre + " " + morceau).concat(tete)) tf.set(w, (tf.get(w) || 0) + 1);
        let n = 0; for (const v of tf.values()) n += v;
        for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1);
        passages.push({ livre: l.id, section: k, texte: morceau.trim(), tf, n }); total += n; morceau = "";
      };
      for (const p of s.texte.split(/\n\s*\n/)) { morceau += p + "\n\n"; if (morceau.length > 700) pousser(); }
      pousser();
    });
  }
  return { passages, df, moyenne: total / Math.max(1, passages.length) };
}
function chercher(q, k = 30) {
  if (!index) index = construireIndex();
  const termes = [...new Set(mots(q))];
  if (!termes.length) return { termes, resultats: [] };
  const N = index.passages.length, k1 = 1.4, b = 0.75;
  const res = [];
  for (const p of index.passages) {
    let score = 0;
    for (const t of termes) {
      const f = p.tf.get(t); if (!f) continue;
      const df = index.df.get(t) || 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * p.n / index.moyenne));
    }
    if (score > 0) res.push({ p, score });
  }
  res.sort((a, b2) => b2.score - a.score);
  // pas plus de 3 passages par livre, pour voir plusieurs livres
  const parLivre = new Map(); const garde = [];
  for (const r of res) { const n = parLivre.get(r.p.livre) || 0; if (n < 3) { parLivre.set(r.p.livre, n + 1); garde.push(r); } if (garde.length >= k) break; }
  return { termes, resultats: garde };
}
function surligner(texte, termes) {
  // découpe en mots, marque ceux dont la racine correspond à un terme cherché
  const set = new Set(termes);
  return texte.split(/([A-Za-zÀ-ÖØ-öø-ÿ0-9]+)/).map((x, i) => {
    if (i % 2 === 0) return esc(x);
    const m = mots(x)[0];
    return m && set.has(m) ? "<mark>" + esc(x) + "</mark>" : esc(x);
  }).join("");
}
function extrait(texte, termes, n = 260) {
  const plat = texte.replace(/\s+/g, " ").replace(/^#+\s*/, "");
  const bas = sansAccents(plat.toLowerCase());
  let pos = -1;
  for (const t of termes) { const i = bas.indexOf(t); if (i >= 0 && (pos < 0 || i < pos)) pos = i; }
  let debut = Math.max(0, pos - 80);
  if (debut > 0) { const e = plat.indexOf(" ", debut); debut = e > 0 ? e + 1 : debut; }
  let s = plat.slice(debut, debut + n);
  if (debut + n < plat.length) s = s.replace(/\s\S*$/, "") + " …";
  return (debut > 0 ? "… " : "") + s;
}

/* ---------- import du fichier ---------- */
async function importerFichier(f) {
  if (!f) return;
  let p;
  try { p = JSON.parse(await f.text()); }
  catch (e) { return toast("Ce fichier n'est pas un fichier de l'Annexe."); }
  if (!p || p.type !== "annexe-mobile" || !Array.isArray(p.rayons)) return toast("Ce fichier n'est pas un fichier de l'Annexe.");
  // ne garder que des données : textes et identifiants
  const propre = { type: p.type, format: p.format, nom: String(p.nom || "Bibliothèque"), genere: String(p.genere || ""), rayons: [] };
  for (const r of p.rayons) {
    const rr = { id: String(r.id || ""), nom: String(r.nom || "Rayon"), livres: [] };
    for (const l of r.livres || []) rr.livres.push({ id: String(l.id), titre: String(l.titre || l.id), cles: String(l.cles || ""),
      source: String(l.source || ""), fiche: !!l.fiche, modifie: String(l.modifie || ""), texte: String(l.texte || "") });
    propre.rayons.push(rr);
  }
  try { await stocker("courant", propre); }
  catch (e) { return toast("Le téléphone n'a pas pu garder les livres (place ?)."); }
  const avant = paquet ? paquet.genere : null;
  adopter(propre);
  const n = livres.size;
  toast((avant ? "Annexe mise à jour : " : "Bienvenue : ") + n + " livres rangés.");
  aller("#/");
}
$fichier.addEventListener("change", () => { const f = $fichier.files[0]; $fichier.value = ""; importerFichier(f); });
const choisirFichier = () => $fichier.click();

/* ---------- installation ---------- */
let invite = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); invite = e; rendre(); });
const installee = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function bandeauInstall() {
  if (installee() || pref.lire("install-vu", false)) return "";
  if (invite) return '<div class="bandeau"><span>Installe l\'Annexe sur l\'écran d\'accueil : elle s\'ouvrira comme une app, même sans réseau.</span><button class="bouton" data-act="installer">Installer</button></div>';
  if (ios()) return '<div class="bandeau"><span>Pour l\'installer : touche <b>Partager</b> <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg> puis <b>Sur l\'écran d\'accueil</b>.</span><button class="ico" data-act="fermer-install" aria-label="Fermer">✕</button></div>';
  return "";
}

/* ---------- écrans ---------- */
function barre(titre, gauche, droite) {
  return '<header class="barre">' + (gauche || '<span class="ico"></span>') + "<h1>" + esc(titre) + "</h1>" + (droite || '<span class="ico"></span>') + "</header>";
}
const btnRetour = '<button class="ico" data-act="retour" aria-label="Retour">' + SVG.retour + "</button>";
const btnReglages = '<button class="ico" data-act="reglages" aria-label="Réglages">' + SVG.reglages + "</button>";

function ecranBienvenue() {
  return '<main><div class="entree"><img src="icones/icone-192.png" alt=""><h1>L\'Annexe</h1><p>La Bibliothèque, dans ta poche</p></div>' +
    '<ol class="etapes">' +
    "<li>Sur le PC, double-clique sur <b>Annexe mobile</b> (dans le dossier La Bibliothèque).</li>" +
    "<li>Récupère le fichier <b>annexe-mobile.json</b> : scanne le QR code affiché par le PC, ou ouvre-le depuis <b>OneDrive</b>.</li>" +
    "<li>Touche le bouton ci-dessous et choisis ce fichier. Tes livres restent ensuite dans le téléphone, même sans réseau.</li>" +
    "</ol>" +
    '<button class="bouton large" data-act="importer">Choisir le fichier de l\'Annexe</button>' +
    bandeauInstall() +
    '<p class="pied">Rien ne quitte ton téléphone : l\'Annexe n\'envoie aucun livre sur internet.</p></main>';
}

function ecranAccueil() {
  const der = pref.lire("dernier", null);
  const l = der && livres.get(der.id);
  let html = '<main><div class="entree"><img src="icones/icone-192.png" alt=""><h1>L\'Annexe</h1><p>' + esc(paquet.nom === "Bibliothèque" ? "La Bibliothèque, dans ta poche" : paquet.nom) + "</p></div>" +
    '<form class="recherche" data-form="chercher" role="search">' + SVG.loupe + '<input name="q" type="search" enterkeyhint="search" placeholder="Chercher dans tes livres…" autocomplete="off"></form>' +
    bandeauInstall();
  if (l) {
    const m = monde(l.rayon);
    html += '<h2 class="sec">Reprendre</h2><button class="reprendre" data-lien="#/livre/' + encodeURIComponent(l.id) + "?s=" + (der.s || 0) + '" style="--teinte-vive:' + m.vive + '">' +
      '<span class="dos" style="width:6px;height:44px"></span><span><span class="t">' + esc(joliTitre(l.titre, l.source)) + "</span><br><small>" + esc(nomRayon(l.rayon)) + "</small></span>" +
      '<span class="fleche" style="margin-left:auto;color:var(--pale)">' + SVG.fleche + "</span></button>";
  }
  html += '<h2 class="sec">Rayons</h2><div class="rayons">';
  for (const r of paquet.rayons) {
    const m = monde(r);
    const n = r.livres.filter((x) => !x.fiche).length;
    html += '<button class="rayon" data-lien="#/rayon/' + encodeURIComponent(r.id || "_") + '" style="--teinte:' + m.teinte + ";--teinte-vive:" + m.vive + '">' +
      glyphe(m) + '<span class="n">' + esc(nomRayon(r)) + "</span><small>" + (m.monde ? esc(m.monde) + "<br>" : "") + n + (n > 1 ? " livres" : " livre") + "</small></button>";
  }
  html += "</div>";
  html += '<div class="pied">Livres du PC copiés le ' + esc(dateFr(paquet.genere)) + "<br>" +
    '<button class="bouton second" data-act="importer">Mettre à jour</button></div></main>';
  return barre("", "", btnReglages).replace('class="barre"', 'class="barre nue"') + html;
}

function ecranRayon(id) {
  const r = paquet.rayons.find((x) => (x.id || "_") === id);
  if (!r) return ecranIntrouvable();
  const m = monde(r);
  let html = barre(nomRayon(r), btnRetour, btnReglages) + '<main style="--teinte-vive:' + m.vive + '"><div class="tete-rayon">' +
    (m.monde ? "<small>" + esc(m.monde) + "</small>" : "") + "<h2>" + esc(nomRayon(r)) + '</h2></div><div class="liste">';
  for (const l of r.livres) {
    decouper(l);
    const info = l.fiche ? "Présentation du rayon" : [taille(l), l.source ? "importé" : "", l._vide ? "à remplir" : ""].filter(Boolean).join(" · ") || (l.cles ? l.cles : "");
    html += '<button class="livre' + (l._vide ? " vide" : "") + '" data-lien="#/livre/' + encodeURIComponent(l.id) + '"><span class="dos"></span><span><span class="t">' +
      esc(joliTitre(l.titre, l.source)) + "</span><small>" + esc(info) + '</small></span><span class="fleche">' + SVG.fleche + "</span></button>";
  }
  return html + "</div></main>";
}

const PAR_LOT = 12;   // sections rendues d'un coup ; la suite arrive en défilant
function ecranLivre(id, s) {
  const l = livres.get(id);
  if (!l) return ecranIntrouvable();
  const secs = decouper(l);
  const meta = [];
  if (l.rayon) meta.push(nomRayon(l.rayon));
  if (taille(l)) meta.push(taille(l));
  if (l.modifie) meta.push("modifié le " + l.modifie);
  let html = barre(joliTitre(l.titre, l.source), btnRetour, secs.filter((x) => x.titre).length > 1 ? '<button class="ico" data-act="sommaire" aria-label="Sommaire">' + SVG.sommaire + "</button>" : btnReglages) +
    '<main><article class="lecture" id="lecture"><h1>' + esc(joliTitre(l.titre, l.source)) + '</h1><div class="meta">' + meta.map((x) => "<span>" + esc(x) + "</span>").join("") +
    (l.source ? "<br>Source : " + esc(l.source) : "") + "</div>";
  if (l._vide) html += '<p class="vide-msg">Ce livre est encore vide sur le PC.<br>Il se remplira quand tu y ajouteras du savoir.</p>';
  html += '<div id="sections"></div></article><button class="bouton second suite cache" id="suite">Lire la suite</button></main>';
  setTimeout(() => monterLivre(l, s), 0);
  return html;
}
let lecteur = null;
function monterLivre(l, cible) {
  const secs = decouper(l);
  const zone = document.getElementById("sections"); if (!zone) return;
  const suite = document.getElementById("suite");
  let rendues = 0;
  const ajouter = (jusqua) => {
    let html = "";
    for (; rendues < Math.min(jusqua, secs.length); rendues++) {
      const s = secs[rendues];
      if (!s.titre && !s.texte) continue;
      html += '<section data-s="' + rendues + '" id="s' + rendues + '">' + (s.titre ? "<h2>" + enLigne(s.titre) + "</h2>" : "") + markdown(s.texte) + "</section>";
    }
    zone.insertAdjacentHTML("beforeend", html);
    suite.classList.toggle("cache", rendues >= secs.length);
  };
  cible = Math.max(0, Math.min(+cible || 0, secs.length - 1));
  ajouter(Math.max(PAR_LOT, cible + 3));
  suite.onclick = () => ajouter(rendues + PAR_LOT);
  if (cible > 0) { const el = document.getElementById("s" + cible); if (el) el.scrollIntoView(); }
  else window.scrollTo(0, 0);
  // charge la suite avant d'y arriver
  const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && rendues < secs.length) ajouter(rendues + PAR_LOT); }, { rootMargin: "1200px" });
  io.observe(suite);
  // retient la section en cours
  let attente = null;
  const retenir = () => {
    clearTimeout(attente);
    attente = setTimeout(() => {
      let cour = 0;
      for (const el of zone.children) { if (el.getBoundingClientRect().top < 120) cour = +el.dataset.s; else break; }
      pref.ecrire("dernier", { id: l.id, s: cour });
      const pos = pref.lire("positions", {}); pos[l.id] = cour; pref.ecrire("positions", pos);
    }, 300);
  };
  window.addEventListener("scroll", retenir, { passive: true });
  lecteur = { l, aller: (k) => { ajouter(k + PAR_LOT); const el = document.getElementById("s" + k); if (el) el.scrollIntoView(); },
    fin: () => { io.disconnect(); window.removeEventListener("scroll", retenir); } };
  pref.ecrire("dernier", { id: l.id, s: cible });
}

function ecranChercher(q) {
  let html = barre("Chercher", btnRetour, btnReglages) + '<main><form class="recherche" data-form="chercher" role="search">' + SVG.loupe +
    '<input name="q" type="search" enterkeyhint="search" placeholder="Une idée, un mot, une question…" autocomplete="off" value="' + esc(q) + '"></form>';
  if (!q.trim()) return html + '<p class="compte">Cherche dans tous tes livres, même sans réseau.</p></main>';
  const { termes, resultats } = chercher(q);
  if (!resultats.length) return html + '<p class="vide-msg">Aucun passage ne parle de « ' + esc(q) + " ».<br>Essaie un autre mot, ou un synonyme.</p></main>";
  html += '<p class="compte">' + resultats.length + (resultats.length > 1 ? " passages trouvés" : " passage trouvé") + '</p><div class="liste">';
  for (const { p } of resultats) {
    const l = livres.get(p.livre); const s = decouper(l)[p.section];
    html += '<button class="resultat" data-lien="#/livre/' + encodeURIComponent(l.id) + "?s=" + p.section + "&q=" + encodeURIComponent(q) + '"><div class="ou">' +
      esc(nomRayon(l.rayon)) + (s && s.titre ? " · " + esc(s.titre) : "") + '</div><div class="t">' + esc(joliTitre(l.titre, l.source)) + "</div><p>" + surligner(extrait(p.texte, termes), termes) + "</p></button>";
  }
  return html + "</div></main>";
}

function ecranIntrouvable() {
  return barre("Introuvable", btnRetour, "") + '<main><p class="vide-msg">Ce livre n\'est plus dans l\'Annexe.<br>Il a peut-être changé de nom sur le PC.</p></main>';
}

/* ---------- feuilles ---------- */
function feuille(html) {
  const v = document.createElement("div"); v.className = "voile";
  v.innerHTML = '<div class="feuille" role="dialog" aria-modal="true"><div class="poignee"></div>' + html + "</div>";
  v.addEventListener("click", (e) => { if (e.target === v || e.target.closest("[data-fermer]")) v.remove(); });
  document.body.appendChild(v);
  return v;
}
function feuilleSommaire() {
  if (!lecteur) return;
  const secs = decouper(lecteur.l);
  const titres = secs.map((s, k) => ({ s, k })).filter((x) => x.s.titre);
  const pages = titres.filter((x) => estPage(x.s.titre));
  const autres = titres.filter((x) => !estPage(x.s.titre));
  let html = "<h3>Sommaire</h3>";
  if (autres.length) html += '<div class="sommaire">' + autres.map((x) => '<a href="#" data-k="' + x.k + '" data-fermer>' + esc(x.s.titre) + "</a>").join("") + "</div>";
  if (pages.length) html += (autres.length ? '<h3 style="margin-top:18px">Pages</h3>' : "") + '<div class="pages">' + pages.map((x) => '<a href="#" data-k="' + x.k + '" data-fermer>' + esc(x.s.titre.replace(/^page\s+/i, "")) + "</a>").join("") + "</div>";
  const v = feuille(html);
  v.addEventListener("click", (e) => { const a = e.target.closest("[data-k]"); if (a) { e.preventDefault(); lecteur.aller(+a.dataset.k); } });
}
function feuilleReglages() {
  const t = pref.lire("taille", 18), th = pref.lire("theme", "nuit");
  const choix = (nom, vals, cour) => '<div class="choix">' + vals.map(([v, lib]) => '<button data-' + nom + '="' + v + '" aria-pressed="' + (String(v) === String(cour)) + '">' + lib + "</button>").join("") + "</div>";
  const v = feuille("<h3>Réglages</h3>" +
    '<div class="ligne"><span>Taille du texte</span>' + choix("taille", [[16, "A−"], [18, "A"], [21, "A+"], [24, "A++"]], t) + "</div>" +
    '<div class="ligne"><span>Ambiance</span>' + choix("theme", [["nuit", "Nuit"], ["parchemin", "Parchemin"]], th) + "</div>" +
    '<div class="ligne"><span>Livres</span><button class="bouton second" data-act="importer" data-fermer>Mettre à jour</button></div>' +
    (paquet ? '<p>' + livres.size + " livres, copiés du PC le " + esc(dateFr(paquet.genere)) + ".</p>" : "") +
    "<p>Tout reste dans ce téléphone : l'Annexe n'envoie rien sur internet. Pour retirer les livres du téléphone :</p>" +
    '<button class="bouton second large" data-act="oublier">Effacer les livres de ce téléphone</button>' +
    '<p style="text-align:center;margin-top:18px;font-size:13px;color:var(--pale)">L\'Annexe ' + VERSION_APP + " · La Bibliothèque</p>");
  v.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.taille) { pref.ecrire("taille", +b.dataset.taille); appliquerPrefs(); }
    if (b.dataset.theme) { pref.ecrire("theme", b.dataset.theme); appliquerPrefs(); }
    if (b.dataset.taille || b.dataset.theme) b.parentNode.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  });
}
function appliquerPrefs() {
  document.documentElement.style.setProperty("--taille", pref.lire("taille", 18) + "px");
  const th = pref.lire("theme", "nuit");
  document.documentElement.dataset.theme = th;
  document.querySelector('meta[name="theme-color"]').content = th === "parchemin" ? "#f5eedf" : "#14100b";
}

/* ---------- navigation ---------- */
function aller(h) { if (location.hash === h) rendre(); else location.hash = h; }
function rendre() {
  if (lecteur) { lecteur.fin(); lecteur = null; }
  document.querySelectorAll(".voile").forEach((v) => v.remove());
  if (!paquet) { $app.innerHTML = ecranBienvenue(); return; }
  const h = location.hash.slice(1) || "/";
  const [chemin, requete] = h.split("?");
  const q = new URLSearchParams(requete || "");
  const parts = chemin.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "rayon") $app.innerHTML = ecranRayon(parts[1]);
  else if (parts[0] === "livre") {
    const id = parts.slice(1).join("/");
    const s = q.has("s") ? +q.get("s") : (pref.lire("positions", {})[id] || 0);
    $app.innerHTML = ecranLivre(id, s);
    if (q.get("q")) setTimeout(() => marquerDans(q.get("q"), s), 30);
  } else if (parts[0] === "chercher") {
    $app.innerHTML = ecranChercher(q.get("q") || "");
    if (!q.get("q")) { const i = $app.querySelector("input"); if (i) i.focus(); }
  } else { $app.innerHTML = ecranAccueil(); window.scrollTo(0, 0); }
  if (parts[0] !== "livre") window.scrollTo(0, 0);
}
function marquerDans(q, s) {
  const el = document.getElementById("s" + s); if (!el) return;
  const termes = new Set(mots(q));
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const noeuds = []; while (w.nextNode()) noeuds.push(w.currentNode);
  let premier = null;
  for (const n of noeuds) {
    const parts = n.nodeValue.split(/([A-Za-zÀ-ÖØ-öø-ÿ0-9]+)/);
    if (!parts.some((x, i) => i % 2 && termes.has(mots(x)[0]))) continue;
    const frag = document.createDocumentFragment();
    parts.forEach((x, i) => {
      if (i % 2 && termes.has(mots(x)[0])) { const m = document.createElement("mark"); m.textContent = x; frag.appendChild(m); premier = premier || m; }
      else frag.appendChild(document.createTextNode(x));
    });
    n.parentNode.replaceChild(frag, n);
  }
  if (premier) premier.scrollIntoView({ block: "center" });
}

document.addEventListener("click", async (e) => {
  const lien = e.target.closest("[data-lien]");
  if (lien) { aller(lien.dataset.lien); return; }
  const b = e.target.closest("[data-act]"); if (!b) return;
  const act = b.dataset.act;
  if (act === "retour") { if (history.length > 1) history.back(); else aller("#/"); }
  else if (act === "reglages") feuilleReglages();
  else if (act === "sommaire") feuilleSommaire();
  else if (act === "importer") choisirFichier();
  else if (act === "installer" && invite) { invite.prompt(); invite = null; rendre(); }
  else if (act === "fermer-install") { pref.ecrire("install-vu", true); rendre(); }
  else if (act === "oublier") {
    if (!b.dataset.sur) { b.dataset.sur = "1"; b.textContent = "Toucher encore pour confirmer"; return; }
    await stocker("courant", undefined); paquet = null; livres = new Map(); index = null;
    pref.ecrire("dernier", null); pref.ecrire("positions", {});
    toast("Livres effacés de ce téléphone."); aller("#/");
  }
});
document.addEventListener("submit", (e) => {
  const f = e.target.closest("[data-form=chercher]"); if (!f) return;
  e.preventDefault();
  const q = f.q.value.trim();
  const h = "#/chercher?q=" + encodeURIComponent(q);
  if (location.hash.startsWith("#/chercher")) history.replaceState(null, "", h), rendre(); else aller(h);
  const i = document.activeElement; if (i && i.blur) i.blur();
});
window.addEventListener("hashchange", rendre);

/* ---------- démarrage ---------- */
(async function demarrer() {
  appliquerPrefs();
  try { const p = await charger("courant"); if (p) adopter(p); } catch (e) { /* IndexedDB indisponible : écran d'accueil */ }
  rendre();
  if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
