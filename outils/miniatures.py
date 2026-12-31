"""Cree les miniatures WebP des images de sfw.js, plus miniatures/index.js (dimensions).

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
URL = re.compile(r'"(https://cdn\.imgchest\.com/files/([a-z0-9]+)\.\w+)"', re.I)


def lire_index():
    if not INDEX.exists():
        return {}
    return json.loads(INDEX.read_text("utf8").split("=", 1)[1].strip().rstrip(";"))


def creer(url, ident):
    requete = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(requete, timeout=60) as r:
        image = ImageOps.exif_transpose(Image.open(io.BytesIO(r.read())))
    image = image.convert("RGBA" if image.has_transparency_data else "RGB")
    l, h = image.size
    for largeur in LARGEURS:
        cible = min(largeur, l)
        mini = image.resize((cible, max(1, round(h * cible / l))), Image.LANCZOS)
        mini.save(DOSSIER / f"{ident}-{largeur}.webp", quality=76, method=6)
    return [l, h]


def main(tout=False):
    DOSSIER.mkdir(exist_ok=True)
    ancien, nouveau, echecs = lire_index(), {}, 0
    images = URL.findall((RACINE / "sfw.js").read_text("utf8"))
    with ThreadPoolExecutor(4) as taches:
        travaux = {}
        for url, ident in images:
            presentes = all((DOSSIER / f"{ident}-{l}.webp").exists() for l in LARGEURS)
            if tout or ident not in ancien or not presentes:
                travaux[ident] = taches.submit(creer, url, ident)
        for _, ident in images:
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
    lignes = ",\n".join(f'  "{i}": {json.dumps(d)}' for i, d in nouveau.items())
    INDEX.write_text("const miniatures = {\n" + lignes + "\n};\n", "utf8", newline="\n")
    print(len(nouveau), "images,", echecs, "echec(s)")
    return 1 if echecs else 0


if __name__ == "__main__":
    sys.exit(main("--tout" in sys.argv))
