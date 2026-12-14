#!/usr/bin/env python3
"""Genera data/tracks.json con los temas de cada artista (solo fuentes publicas, sin claves).

- Apple Music: iTunes Lookup API (https://itunes.apple.com/lookup) -> titulo, portada, anio, enlace directo.
- Deezer: API publica de busqueda (https://api.deezer.com) -> enlace directo si el tema coincide con exactitud.
- Spotify / YouTube: se generan como enlaces de busqueda en la pagina (no hay API sin credenciales).

Uso:  python scripts/build_tracks.py
La salida se revisa a mano antes de publicarla: se puede editar data/tracks.json o fijar `HIDE` / `EXTRA`.
No envia ningun dato privado; solo nombres publicos de artistas y temas.
"""
from __future__ import annotations

import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "tracks.json"

# slug de la pagina -> (nombre publico, id del artista en Apple Music, tienda)
ARTISTS = {
    "ascarza": ("Ascarza", 1640923113, "us"),
    "lilmartincho": ("Lilmartincho", 1675991090, "us"),
    "fedou": ("Fedou", 1671822733, "us"),
    "colki": ("Colki", 1664963478, "us"),
    "stri": ("Stri", 1658476025, "pa"),
    "ghb": ("GHB", 1570162952, "ca"),
}
HIDE: dict[str, set[str]] = {}  # slug -> titulos (normalizados) a ocultar
VARIANT = re.compile(r"sped up|slowed|a capella|acapella|instrumental|karaoke", re.I)  # versiones alternativas: no son temas aparte


def norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"\(.*?\)|\[.*?\]", " ", text)
    text = re.sub(r"\b(feat|ft|con|with)\b.*$", " ", text.lower())
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def get_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "eco-studios-tracks/1.0"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.load(resp)


def apple_tracks(artist_id: int, store: str) -> list[dict]:
    url = f"https://itunes.apple.com/lookup?id={artist_id}&entity=song&limit=200&country={store}"
    data = get_json(url)
    tracks = []
    for item in data.get("results", []):
        if item.get("wrapperType") != "track" or item.get("kind") != "song":
            continue
        cover = (item.get("artworkUrl100") or "").replace("100x100bb", "400x400bb")
        link = (item.get("trackViewUrl") or "").split("&uo=")[0].split("?uo=")[0]
        tracks.append(
            {
                "title": item["trackName"],
                "album": item.get("collectionName", ""),
                "year": (item.get("releaseDate") or "")[:4],
                "released": (item.get("releaseDate") or "")[:10],
                "cover": cover,
                "apple": link,
            }
        )
    return tracks


def deezer_link(artist: str, title: str) -> str | None:
    query = urllib.parse.quote(f"{artist} {title}")
    try:
        data = get_json(f"https://api.deezer.com/search/track?q={query}&limit=5")
    except Exception:
        return None
    for hit in data.get("data", []):
        if norm(hit.get("title", "")) == norm(title) and norm(artist) in norm(hit.get("artist", {}).get("name", "")):
            return hit["link"]
    return None


def main() -> int:
    result: dict[str, list[dict]] = {}
    for slug, (name, artist_id, store) in ARTISTS.items():
        seen: dict[str, dict] = {}
        for track in apple_tracks(artist_id, store):
            key = norm(track["title"])
            if not key or key in HIDE.get(slug, set()) or VARIANT.search(track["title"]):
                continue
            # entre duplicados (single / album) se conserva la version mas antigua
            if key not in seen or track["released"] < seen[key]["released"]:
                seen[key] = track
        tracks = sorted(seen.values(), key=lambda t: t["released"], reverse=True)
        for track in tracks:
            link = deezer_link(name, track["title"])
            if link:
                track["deezer"] = link
            time.sleep(0.25)
        result[slug] = tracks
        print(f"{slug}: {len(tracks)} temas ({sum(1 for t in tracks if 'deezer' in t)} con Deezer)", file=sys.stderr)
    payload = {"schemaVersion": 1, "source": "apple-music+deezer", "generated": date.today().isoformat(), "artists": result}
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"escrito {OUT.relative_to(ROOT)}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
