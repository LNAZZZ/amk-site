"use strict";
// sfw.js et nsfw.js sont reecrits par l'outil d'envoi : ne pas changer leur format.
// miniatures/index.js est genere par outils/miniatures.py ({ id: [largeur, hauteur] }).

const $ = s => document.querySelector(s);
const galerie = $("#galerie"), visionneuse = $("#visionneuse"), grande = $("#grande"), majorite = $("#majorite");
const RATIO_VIGNETTE = 3 / 4; // toutes les vignettes sont recadrees pareil

const dims = typeof miniatures === "object" ? miniatures : {};
const preparer = images => Object.values(images).map(url => {
  const id = url.split("/").pop().split(".")[0];
  const d = dims[id];
  return { id, url, ratio: d ? d[0] / d[1] : 0, mini: d ? `miniatures/${id}` : "" };
});
const sfw = preparer(sfwImages), nsfw = preparer(nsfwImages);
const listes = { tout: [...sfw, ...nsfw], sfw, nsfw };

let onglet = "", index = -1, vignettes = [], ouvertIci = false;

// --- Age ---
// Le stockage peut etre bloque : la reponse vaut alors pour la visite en cours.
let majeur = false;
try { majeur = localStorage.getItem("majeur") === "1"; } catch {}
$("#accepter").onclick = () => {
  majeur = true;
  try { localStorage.setItem("majeur", "1"); } catch {}
  majorite.close();
  suivreAdresse();
};
$("#refuser").onclick = () => majorite.close();
majorite.addEventListener("close", () => {
  if (majeur) return;
  history.replaceState(null, "", "/#" + (onglet || "sfw"));
  suivreAdresse();
});

// --- Adresses ---
// #sfw, #nsfw, #tout pour les onglets. Une image SFW a sa page /i/<id>, qui porte son apercu
// pour Discord et les autres ; les images sans miniature restent en #onglet/<id>.
const adresse = image => image.mini ? `/i/${image.id}` : `/#${onglet}/${image.id}`;
function lireAdresse() {
  const page = /^\/i\/(\w+)/.exec(location.pathname);
  // L'onglet d'origine est garde a part : on peut ouvrir une image SFW depuis « Tout ».
  return page ? [history.state?.onglet || "sfw", page[1]] : location.hash.slice(1).split("/");
}

// --- Galerie ---
function afficher(nom) {
  onglet = nom;
  vignettes = listes[nom].map((image, i) => {
    const a = document.createElement("a");
    a.className = "vignette";
    a.href = adresse(image);
    const img = new Image();
    img.alt = `Image ${i + 1}`;
    img.decoding = "async";
    img.loading = "lazy";
    img.className = "attente";
    img.onload = () => img.classList.remove("attente");
    img.onerror = () => {
      // Miniature absente : on se rabat une seule fois sur l'original.
      if (!img.srcset) return img.classList.remove("attente");
      img.removeAttribute("srcset");
      img.src = image.url;
    };
    a.append(img);
    return a;
  });
  placer();
  galerie.replaceChildren(...vignettes);
  // Les sources viennent apres le placement, sinon tout semble visible et se charge d'un coup.
  listes[nom].forEach((image, i) => {
    const img = vignettes[i].firstChild;
    if (image.mini) {
      // Une image plus large que la vignette deborde : il lui faut plus de pixels.
      img.sizes = `calc(${vignettes[i].style.width} * ${Math.max(1, image.ratio / RATIO_VIGNETTE).toFixed(2)})`;
      img.srcset = `${image.mini}-360.webp 360w, ${image.mini}-720.webp 720w`;
    } else img.src = image.url;
  });
  for (const a of document.querySelectorAll("[data-onglet]"))
    a.dataset.onglet === nom ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
}

// Grille reguliere, calculee d'avance : rien ne bouge au chargement.
let largeurPlacee = 0;
function placer() {
  const total = largeurPlacee = galerie.clientWidth;
  const espace = total < 600 ? 8 : 16;
  const n = Math.max(2, Math.floor((total + espace) / (260 + espace)));
  const largeur = (total - espace * (n - 1)) / n;
  const hauteur = largeur / RATIO_VIGNETTE;
  vignettes.forEach((vignette, i) => {
    const x = (i % n) * (largeur + espace), y = Math.floor(i / n) * (hauteur + espace);
    vignette.style.cssText =
      `width:${largeur.toFixed(2)}px;height:${hauteur.toFixed(2)}px;translate:${x.toFixed(2)}px ${y.toFixed(2)}px`;
  });
  galerie.style.height = Math.ceil(vignettes.length / n) * (hauteur + espace) + "px";
}
new ResizeObserver(() => {
  if (onglet && galerie.clientWidth !== largeurPlacee) placer();
}).observe(galerie);

// --- Visionneuse ---
function montrer(i) {
  index = i;
  etatCopie("Copier le lien");
  const liste = listes[onglet], image = liste[i];
  // Menu de partage du telephone ou de Windows ; sans lui, il reste « Copier le lien ».
  partager.hidden = !navigator.share;
  // Seules les images SFW ont une copie sur ce site, donc un telechargement direct. Imgchest
  // l'interdit aux autres sites : pour le reste, on ouvre l'original chez eux, a enregistrer a la main.
  const telecharger = $(".telecharger");
  telecharger.lastElementChild.textContent = image.mini ? "Télécharger" : "Original";
  telecharger.title = image.mini ? "" : "Ouvre l'image chez imgchest : clic droit ou appui long pour l'enregistrer";
  telecharger.target = image.mini ? "" : "_blank";
  if (!image.mini) {
    telecharger.href = image.url;
    telecharger.removeAttribute("download");
  } else {
    const ext = image.url.split(".").pop().replace(/^png$/i, "jpg");
    telecharger.href = `telecharger/${image.id}.${ext}`;
    telecharger.download = `AkaMoonKana-${image.id}.${ext}`;
  }
  $("#compteur").textContent = `${i + 1} / ${liste.length}`;
  grande.alt = `Image ${i + 1}`;
  const vignette = vignettes[i].firstChild;
  // La vignette deja chargee s'affiche tout de suite, l'original la remplace une fois decode.
  const apercu = vignette.complete && vignette.naturalWidth ? vignette : null;
  const ratio = image.ratio || (apercu && apercu.naturalWidth / apercu.naturalHeight);
  grande.style.setProperty("--ratio", ratio || RATIO_VIGNETTE);
  if (apercu) grande.src = apercu.currentSrc; else grande.removeAttribute("src");

  const originale = new Image();
  originale.src = image.url;
  originale.decode().catch(() => {}).then(() => {
    if (!visionneuse.open || listes[onglet][index] !== image || !originale.naturalWidth) return;
    grande.style.setProperty("--ratio", originale.naturalWidth / originale.naturalHeight);
    grande.src = image.url;
    if (liste.length > 1) new Image().src = liste[(i + 1) % liste.length].url;
  });
}

const calme = matchMedia("(prefers-reduced-motion: reduce)");
function transition(depart, arrivee, changer) {
  if (!document.startViewTransition || calme.matches || !depart) return changer();
  depart.style.viewTransitionName = "image";
  const t = document.startViewTransition(() => {
    depart.style.viewTransitionName = "";
    changer();
    if (arrivee) arrivee.style.viewTransitionName = "image";
  });
  t.ready.catch(() => {});
  t.finished.finally(() => { if (arrivee) arrivee.style.viewTransitionName = ""; });
}

function ouvrir(i) {
  transition(vignettes[i].firstChild, grande, () => {
    if (!visionneuse.open) visionneuse.showModal();
    montrer(i);
  });
}
function refermer() {
  const vignette = vignettes[index];
  // Apres avoir feuillete, on revient a hauteur de la derniere image vue.
  const r = vignette.getBoundingClientRect();
  if (r.bottom < 80 || r.top > innerHeight) vignette.scrollIntoView({ block: "center" });
  transition(grande, vignette.firstChild, () => {
    visionneuse.close();
    grande.removeAttribute("src");
    vignette.focus({ preventScroll: true });
  });
}

// L'adresse affichee est toujours celle de l'image ouverte.
const copier = $(".copier");
let minuteur;
function etatCopie(texte, fait = false) {
  clearTimeout(minuteur);
  copier.lastElementChild.textContent = texte;
  copier.classList.toggle("fait", fait);
}
copier.onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    etatCopie("Lien copié", true);
  } catch {
    etatCopie("Copie impossible");
  }
  minuteur = setTimeout(etatCopie, 2000, "Copier le lien");
};

// En SFW, on partage la page /i/<id>, qui porte l'apercu ; en NSFW, le lien en #, sans apercu.
const partager = $(".partager");
partager.onclick = () => navigator.share({ title: "AkaMoonKana", url: location.href })
  .catch(e => { if (e.name !== "AbortError") copier.click(); });

function aller(pas) {
  const liste = listes[onglet], i = (index + pas + liste.length) % liste.length;
  history.replaceState({ onglet }, "", adresse(liste[i]));
  montrer(i);
}
function quitter() {
  if (ouvertIci) return history.back();
  history.replaceState(null, "", "/#" + onglet);
  suivreAdresse();
}

$(".precedent").onclick = () => aller(-1);
$(".suivant").onclick = () => aller(1);
$(".fermer").onclick = quitter;
visionneuse.addEventListener("cancel", e => { e.preventDefault(); quitter(); });
// Sur la page entiere : si le bouton actif disparait, la visionneuse perd le focus.
addEventListener("keydown", e => {
  if (!visionneuse.open) return;
  if (e.key === "Escape") { e.preventDefault(); quitter(); }
  else if (e.key === "ArrowRight") aller(1);
  else if (e.key === "ArrowLeft") aller(-1);
});

// Glisser : gauche/droite pour changer d'image, vers le bas pour fermer. Un clic a cote ferme.
const scene = $(".scene");
const doigts = new Set();
let geste = null;
scene.addEventListener("pointerdown", e => {
  doigts.add(e.pointerId);
  geste = doigts.size === 1 && e.button === 0 && !(visualViewport?.scale > 1.05)
    ? { x: e.clientX, y: e.clientY, dx: 0, dy: 0, dehors: e.target === scene } : null;
  if (geste) scene.setPointerCapture(e.pointerId);
  else grande.style.translate = "";
});
scene.addEventListener("pointermove", e => {
  if (!geste) return;
  geste.dx = e.clientX - geste.x;
  geste.dy = e.clientY - geste.y;
  grande.style.translate = Math.abs(geste.dx) > Math.abs(geste.dy)
    ? `${geste.dx}px` : `0 ${Math.max(0, geste.dy)}px`;
});
scene.addEventListener("pointerup", e => {
  doigts.delete(e.pointerId);
  if (!geste) return;
  const { dx, dy, dehors } = geste;
  geste = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) aller(dx < 0 ? 1 : -1);
  else if (dy > 90 || (dehors && Math.hypot(dx, dy) < 6)) return quitter();
  grande.style.translate = "";
});
scene.addEventListener("pointercancel", e => {
  doigts.delete(e.pointerId);
  geste = null;
  grande.style.translate = "";
});

function suivreAdresse() {
  let [nom, id] = lireAdresse();
  if (!Object.hasOwn(listes, nom)) nom = "sfw";
  if (nom !== "sfw" && !majeur) {
    if (!onglet) afficher("sfw");
    if (!majorite.open) majorite.showModal();
    return;
  }
  if (majorite.open) majorite.close();
  if (nom !== onglet) {
    if (visionneuse.open) visionneuse.close();
    const premier = !onglet;
    afficher(nom);
    if (!premier) scrollTo(0, 0);
  }
  const i = id ? listes[nom].findIndex(image => image.id === id) : -1;
  if (i >= 0) {
    grande.style.translate = "";
    history.replaceState({ onglet }, "", adresse(listes[nom][i]));
    if (visionneuse.open) montrer(i); else ouvrir(i);
  } else if (visionneuse.open) {
    refermer();
  }
  if (i < 0) {
    ouvertIci = false;
    history.scrollRestoration = "auto";
  }
}
galerie.addEventListener("click", e => {
  const vignette = e.target.closest(".vignette");
  if (!vignette || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  ouvertIci = true;
  // Au retour, c'est refermer() qui choisit la position, pas le navigateur.
  history.scrollRestoration = "manual";
  history.pushState({ onglet }, "", vignette.href);
  suivreAdresse();
});
addEventListener("popstate", suivreAdresse);

for (const a of document.querySelectorAll("[data-onglet]"))
  a.lastElementChild.textContent = listes[a.dataset.onglet].length;
suivreAdresse();
