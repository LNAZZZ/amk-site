"""Cree les miniatures WebP des images de sfw.js, plus miniatures/index.js (dimensions)
et une page i/<id>.html par image : son apercu pour Discord, puis renvoi vers la galerie.
Copie aussi chaque image en pleine resolution dans telecharger/ : imgchest interdit aux
autres sites de lancer un telechargement direct.

Lance automatiquement par .github/workflows/miniatures.yml quand sfw.js change.
nsfw.js est volontairement ignore : ce depot est public et GitHub interdit d'y heberger
ce type de contenu. Ces images restent servies par imgchest.

--tout : refait toutes les miniatures, meme celles qui existent.
"""
import io
import json
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageOps

RACINE = Path(__file__).resolve().parent.parent
DOSSIER = RACINE / "miniatures"
INDEX = DOSSIER / "index.js"
LARGEURS = (360, 720)
PAGES = RACINE / "i"
COPIES = RACINE / "telecharger"
SITE = "https://amk.lonaoz.be"
PAGE = """<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>AkaMoonKana</title>
  <meta name="theme-color" content="#c0a3ea">
  <meta property="og:site_name" content="AkaMoonKana">
  <meta property="og:title" content="Fancomic de Mame1645">
  <meta property="og:description" content="Traduit en français par AkaMoonKana.">
  <meta property="og:type" content="website">
  <meta property="og:url" content="{site}/i/{id}">
  <meta property="og:image" content="{site}/miniatures/{id}-720.webp">
  <meta property="og:image:width" content="{l}">
  <meta property="og:image:height" content="{h}">
  <meta name="twitter:card" content="summary_large_image">
  <style>html {{ background: #17121e; color: #f3eef9 }} a {{ color: inherit }}</style>
  <script>location.replace("/#sfw/{id}")</script>
</head>
<body><noscript><a href="/miniatures/{id}-720.webp">Voir l'image</a></noscript></body>
</html>
"""
URL = re.compile(r'"(https://cdn\.imgchest\.com/files/([a-z0-9]+)\.(\w+))"', re.I)


def lire_index():
    if not INDEX.exists():
        return {}
    return json.loads(INDEX.read_text("utf8").split("=", 1)[1].strip().rstrip(";"))


def copie(ident, ext):
    # Les PNG, tres lourds, sont proposes en JPG. app.js applique la meme regle.
    return COPIES / f"{ident}.{'jpg' if ext.lower() == 'png' else ext}"


def creer(url, ident, ext):
    requete = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(requete, timeout=60) as r:
        octets = r.read()
    image = ImageOps.exif_transpose(Image.open(io.BytesIO(octets)))
    image = image.convert("RGBA" if image.has_transparency_data else "RGB")
    l, h = image.size
    for largeur in LARGEURS:
        cible = min(largeur, l)
        mini = image.resize((cible, max(1, round(h * cible / l))), Image.LANCZOS)
        mini.save(DOSSIER / f"{ident}-{largeur}.webp", quality=76, method=6)
    if ext.lower() == "png":
        fond = Image.new("RGB", image.size, "white")
        fond.paste(image, mask=image.getchannel("A") if image.mode == "RGBA" else None)
        fond.save(copie(ident, ext), quality=93, subsampling=0, optimize=True)
    else:
        copie(ident, ext).write_bytes(octets)
    return [l, h]


def main(tout=False):
    DOSSIER.mkdir(exist_ok=True)
    COPIES.mkdir(exist_ok=True)
    ancien, nouveau, echecs = lire_index(), {}, 0
    images = URL.findall((RACINE / "sfw.js").read_text("utf8"))
    with ThreadPoolExecutor(4) as taches:
        travaux = {}
        for url, ident, ext in images:
            presentes = all((DOSSIER / f"{ident}-{l}.webp").exists() for l in LARGEURS) and copie(ident, ext).exists()
            if tout or ident not in ancien or not presentes:
                travaux[ident] = taches.submit(creer, url, ident, ext)
        for _, ident, _ in images:
            try:
                nouveau[ident] = travaux[ident].result() if ident in travaux else ancien[ident]
            except Exception as e:  # le site affiche l'original en attendant
                echecs += 1
                print(f"echec : {ident} ({e})", file=sys.stderr)
                if ident in ancien:
                    nouveau[ident] = ancien[ident]
    for f in DOSSIER.glob("*.webp"):
        if f.stem.rsplit("-", 1)[0] not in nouveau:
            f.unlink()
    for f in COPIES.iterdir():
        if f.stem not in nouveau:
            f.unlink()
    PAGES.mkdir(exist_ok=True)
    for ident, (l, h) in nouveau.items():
        cible = min(720, l)
        page = PAGE.format(site=SITE, id=ident, l=cible, h=max(1, round(h * cible / l)))
        (PAGES / f"{ident}.html").write_text(page, "utf8", newline="\n")
    for f in PAGES.glob("*.html"):
        if f.stem not in nouveau:
            f.unlink()
    lignes = ",\n".join(f'  "{i}": {json.dumps(d)}' for i, d in nouveau.items())
    INDEX.write_text("const miniatures = {\n" + lignes + "\n};\n", "utf8", newline="\n")
    print(len(nouveau), "images,", echecs, "echec(s)")
    return 1 if echecs else 0


if __name__ == "__main__":
    sys.exit(main("--tout" in sys.argv))
