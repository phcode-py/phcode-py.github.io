#!/usr/bin/env python3
"""Generate a 256x256 thumbnail for each blog post from its content.

The SHA-256 digest of a post's body (everything after the front matter) is
256 bits. Those bits form the first row of a 256x256 grid. Each later row is
computed from the row above by the elementary cellular automaton rule 110.
Every edit to a post therefore gives it a new
thumbnail, and an unchanged post always gives the same one.

Writes assets/thumbnails/<slug>.png, where <slug> matches Jekyll's post.slug.
Entries in _data/publications.json (work published elsewhere) have no local
text, so their seed is the title and URL; they are written to <id>.png.
Standard library only. Run from anywhere:

    python3 scripts/thumbnails.py            # published posts
    python3 scripts/thumbnails.py --drafts   # also drafts (for local preview)
"""
import hashlib
import json
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "thumbnails"
SIZE = 256

# Elementary cellular automaton rule applied to every row after the first.
RULE = 110

# Site colours: white background, link blue (#36c) for live cells.
PALETTE = [(255, 255, 255), (51, 102, 204)]


def body_of(text):
    """Return the post body without its YAML front matter."""
    if text.startswith("---"):
        parts = text.split("\n---", 1)
        if len(parts) == 2:
            return parts[1].split("\n", 1)[1] if "\n" in parts[1] else ""
    return text


def grid_for(content):
    digest = hashlib.sha256(content.strip().encode("utf-8")).digest()
    row = [(byte >> (7 - bit)) & 1 for byte in digest for bit in range(8)]
    rule = RULE
    rows = [row]
    for _ in range(SIZE - 1):
        prev = rows[-1]
        rows.append([
            (rule >> (prev[(i - 1) % SIZE] << 2 | prev[i] << 1 | prev[(i + 1) % SIZE])) & 1
            for i in range(SIZE)
        ])
    return rows, rule


def png(rows):
    """Encode rows of palette indices as an 8-bit indexed PNG."""
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    raw = b"".join(b"\x00" + bytes(r) for r in rows)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", SIZE, SIZE, 8, 3, 0, 0, 0))
        + chunk(b"PLTE", b"".join(bytes(c) for c in PALETTE))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def slug_of(path, is_post):
    name = path.stem
    return name.split("-", 3)[3] if is_post else name


def main():
    sources = [(p, True) for p in sorted((ROOT / "_posts").glob("*.md"))]
    if "--drafts" in sys.argv:
        sources += [(p, False) for p in sorted((ROOT / "_drafts").glob("*.md"))]
    OUT.mkdir(parents=True, exist_ok=True)
    for path, is_post in sources:
        rows, rule = grid_for(body_of(path.read_text(encoding="utf-8")))
        target = OUT / f"{slug_of(path, is_post)}.png"
        target.write_bytes(png(rows))
        print(f"{target.relative_to(ROOT)}  rule {rule}")
    data = ROOT / "_data" / "publications.json"
    if data.exists():
        for entry in json.loads(data.read_text(encoding="utf-8")):
            rows, rule = grid_for(entry["title"] + "\n" + entry.get("url", ""))
            target = OUT / f"{entry['id']}.png"
            target.write_bytes(png(rows))
            print(f"{target.relative_to(ROOT)}  rule {rule}")


if __name__ == "__main__":
    main()
