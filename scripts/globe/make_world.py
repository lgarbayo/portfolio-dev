"""
El mundo de Contacto: las costas y qué país hay en cada sitio.

Sale de Natural Earth (1:50m, dominio público) y acaba en `src/assets/contact/world.json`:

- `land`: las costas, simplificadas a lo que se distingue en pantalla. Cada
  anillo es una lista plana de enteros, en vigésimas de grado: el primer punto
  (longitud, latitud) y, a partir de ahí, lo que se mueve hasta el siguiente.
- `codes` y `countries`: una rejilla de medio grado, de norte a sur y de oeste a
  este, comprimida en tramos (cuántas celdas seguidas y de qué país, por su
  posición en `codes`; 0 es mar o sin código). El nombre lo pone el navegador, en
  el idioma de la página, a partir del código.

    python scripts/globe/make_world.py
"""

from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# `assets-src/` no se versiona: si no está, se descarga.
SRC = ROOT / "assets-src/globe"
SRC_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
OUT = ROOT / "src/assets/contact/world.json"

UNIT = 20  # vigésimas de grado
TOLERANCE = 0.13  # grados: menos de un píxel con el globo a 700 px
MIN_AREA = 0.07  # grados cuadrados: por debajo, una isla es una mota
CELL = 0.5

Point = tuple[float, float]


def load(name: str) -> list[dict]:
    path = SRC / f"{name}.geojson"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(f"{SRC_URL}{name}.geojson", path)
    return json.loads(path.read_text())["features"]


def rings(geometry: dict) -> list[list[Point]]:
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    return [[(lon, lat) for lon, lat, *_ in ring] for polygon in polygons for ring in polygon]


def area(ring: list[Point]) -> float:
    total = sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]))
    return abs(total) / 2 * math.cos(math.radians(sum(y for _, y in ring) / len(ring)))


def simplify(ring: list[Point]) -> list[Point]:
    """Douglas-Peucker, midiendo la longitud como se ve a esa latitud."""
    keep = {0, len(ring) - 1}
    # El corte del antimeridiano y el polo no son costa: sus esquinas se quedan.
    edges = [i for i, (x, y) in enumerate(ring) if abs(x) > 179.99 or y < -89.99]
    keep.update(edges)
    stops = sorted(keep)
    stack = list(zip(stops, stops[1:]))
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        k = math.cos(math.radians(ring[a][1]))
        (ax, ay), (bx, by) = ring[a], ring[b]
        dx, dy = (bx - ax) * k, by - ay
        length = math.hypot(dx, dy)
        far, worst = -1, TOLERANCE
        for i in range(a + 1, b):
            px, py = (ring[i][0] - ax) * k, ring[i][1] - ay
            away = abs(px * dy - py * dx) / length if length else math.hypot(px, py)
            if away > worst:
                far, worst = i, away
        if far > 0:
            keep.add(far)
            stack += [(a, far), (far, b)]
    return [ring[i] for i in sorted(keep)]


def land() -> list[list[int]]:
    out = []
    for feature in load("ne_50m_land"):
        for ring in rings(feature["geometry"]):
            if area(ring[:-1]) < MIN_AREA:
                continue
            # Partido en dos: el primero y el último son el mismo punto, y con
            # una cuerda de longitud cero no hay a qué medir la distancia.
            half = len(ring) // 2
            slim = simplify(ring[: half + 1])[:-1] + simplify(ring[half:])[:-1]
            flat, last = [], (0, 0)
            for x, y in slim:
                now = (round(x * UNIT), round(y * UNIT))
                if flat and now == last:
                    continue
                flat += [now[0] - last[0], now[1] - last[1]]
                last = now
            if len(flat) >= 6:
                out.append(flat)
    return out


def countries() -> tuple[list[str], list[int]]:
    columns, rows = round(360 / CELL), round(180 / CELL)
    grid = [[0] * columns for _ in range(rows)]
    codes = [""]
    for feature in load("ne_50m_admin_0_countries"):
        code = feature["properties"]["ISO_A2_EH"]
        if code == "-99":
            continue
        if code not in codes:
            codes.append(code)
        mark = codes.index(code)
        shape = rings(feature["geometry"])
        for row in range(rows):
            lat = 90 - (row + 0.5) * CELL
            cuts = sorted(
                x0 + (lat - y0) / (y1 - y0) * (x1 - x0)
                for ring in shape
                for (x0, y0), (x1, y1) in zip(ring, ring[1:])
                if (y0 > lat) != (y1 > lat)
            )
            for start, end in zip(cuts[::2], cuts[1::2]):
                first = math.ceil((start + 180) / CELL - 0.5)
                last = math.ceil((end + 180) / CELL - 0.5)
                for column in range(max(0, first), min(columns, last)):
                    grid[row][column] = mark
    flat = [mark for row in grid for mark in row]
    runs: list[int] = []
    start = 0
    for i in range(1, len(flat) + 1):
        if i == len(flat) or flat[i] != flat[start]:
            runs += [i - start, flat[start]]
            start = i
    return codes, runs


def main() -> None:
    coast = land()
    codes, runs = countries()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"land": coast, "codes": codes, "countries": runs}, separators=(",", ":")))
    points = sum(len(ring) // 2 for ring in coast)
    print(f"→ {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB): {len(coast)} costas, {points} puntos, {len(codes) - 1} países, {len(runs) // 2} tramos")


if __name__ == "__main__":
    main()
