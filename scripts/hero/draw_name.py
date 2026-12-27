#!/usr/bin/env python3
"""
Dibuja el rótulo de la portada, LUIS GARBAYO, y lo escribe en
`src/assets/hero/name.json`.

Las letras están dibujadas aquí, a mano, como un recorte de papel: palos gruesos
que no son del todo paralelos, esquinas apenas redondeadas y el pie recto,
porque el rótulo se apoya en el borde de la pantalla. Encima va el desgaste de
la tinta —motas, arañazos y mordiscos en el canto—, sorteado con una semilla
fija: si no se toca el dibujo, sale siempre igual.

Se pinta en grande y se vectoriza con potrace, así que el borde es una curva
limpia a cualquier tamaño.

Uso: python3 scripts/hero/draw_name.py   (necesita numpy, opencv y potrace)
"""
import json
import math
import re
import subprocess
from pathlib import Path

import cv2
import numpy as np

OUT = Path(__file__).resolve().parents[2] / "src/assets/hero/name.json"

K = 32  # píxeles por unidad al pintar; una letra mide unas 109 unidades de alto
PAD = 4  # aire alrededor de la letra, en unidades
TOP, FLOOR = 12.0, 121.0
OUTER_R, INNER_R = 2.6, 1.5  # redondeo de las esquinas que salen y de las que entran


def shift(d: str, dx: float) -> str:
    """Un contorno, corrido `dx` hacia la derecha."""
    return re.sub(r"(-?\d+\.?\d*) (-?\d+\.?\d*)", lambda m: f"{float(m[1]) + dx:g} {m[2]}", d)


# Cada letra: el contorno y, si los tiene, sus huecos. Coordenadas del rótulo
# entero, con la y hacia abajo.
# La segunda A es la primera, corrida: el desgaste, distinto, hace que no se note.
A = "M430.5 20C432 15.8 434.5 14.2 438.5 14L449 13.2C456 12.8 460 16.2 461.6 23.5L480.5 121L451.8 121L449 100L425.8 103.5L421 121L392.5 121Z"
A_HOLE = "M440.8 51L445.8 77L432.6 77Z"
GLYPHS = [
    ("L", ["M15 13L42 13L38.6 91L77 91L76 121L10.5 121Z"], []),
    (
        "U",
        [
            "M86 14L112.5 14C111 38 108 62 108 82C108 90.5 111.3 95 117 95C123.3 95 127 89.8 128 81"
            "C130 60 130.7 36 131.5 14L157 14C157 38 156.2 62 153.4 82C149.8 107 137.2 121.4 115.8 121.4"
            "C92.6 121.4 80.8 106.5 80.4 82C80 60 84 38 86 14Z"
        ],
        [],
    ),
    ("I", ["M166 13L194 13L190 121L161.5 121Z"], []),
    (
        "S",
        [
            "M263.6 51L239.8 51L239.4 42C239.1 36.8 237.2 34 234 34C230.4 34 228.2 37.2 228.2 42.4"
            "C228.2 51.5 235.5 56.6 245 62.6C257.5 70.5 264.4 79 264.4 92C264.4 110.4 250.6 121.4 229.4 121.4"
            "C215.4 121.4 203.4 117.4 194.2 110.4L204.6 90.6C211.2 96.6 218.2 100 225.6 100"
            "C231.6 100 235.2 97.4 235.2 92.8C235.2 86 228.6 82.2 219 76.6C206.8 69.4 199.8 60.4 199.8 46.6"
            "C199.8 27 214.4 13 236.6 13C254.6 13 264.6 23.4 264.6 40Z"
        ],
        [],
    ),
    (
        "G",
        [
            "M387.4 56L361 56L361.4 44.6C361.5 39.6 360 36.6 356.4 36.6C348.6 36.6 341.2 52.4 341.2 78"
            "C341.2 91.2 343.8 98 349 98C353.6 98 357.2 95 358.6 90L349.4 90L352.4 64.6C358 62.6 364.4 62 371 62"
            "C382 62 387.8 67.6 387.8 78.4C387.8 104.4 372.2 121.4 347.4 121.4C326 121.4 314.2 105.2 314.2 78"
            "C314.2 41 334.2 13 362.2 13C379.6 13 388 22.8 388 40Z"
        ],
        [],
    ),
    ("A", [A], [A_HOLE]),
    (
        "R",
        [
            "M493 17L531 13.3C551 11.6 562.4 21.6 562.4 39.4C562.4 56 556 67.6 545 75.4L567 121L536.6 121"
            "L520.8 87L511.4 89.4L510.8 121L485.4 121Z"
        ],
        ["M515.6 40.6L527.6 37.4C533.8 35.8 537 38.8 537 44.4C537 54.6 527.4 61 513.6 62.4Z"],
    ),
    (
        "B",
        [
            "M578 19L617 14C638 11.6 648.8 22 648.8 39.4C648.8 51 644.4 60 635.6 67.4"
            "C643.2 72.4 646.4 79.2 646.4 88.4C646.4 109.2 632 121 606.6 121L570.4 121Z"
        ],
        [
            "M601.6 42L611.4 40.4C616.8 39.6 619.8 42 619.8 46.4C619.8 53.4 612.8 56.8 600 58Z",
            "M599.6 81.6L607.4 79.8C613 78.6 616.4 80.8 616.4 85.4C616.4 92.6 609.6 96 597.8 97.4Z",
        ],
    ),
    ("A", [shift(A, 260.6)], [shift(A_HOLE, 260.6)]),
    ("Y", ["M747 20L769.4 12.6L785.6 54L802.6 12.6L826.4 15.4L798 88L796.8 121L769.4 121L771.4 91Z"], []),
    (
        "O",
        [
            "M872 12C894.2 12 905.8 33 905.8 64C905.8 98 891.2 121.4 867 121.4"
            "C842.8 121.4 830.8 101 830.8 70C830.8 36 848 12 872 12Z"
        ],
        ["M870.8 33C876 33 878.6 40 878.6 55C878.6 78 873 96 865.4 96C860.4 96 857.8 89 857.8 76C857.8 52 863 33 870.8 33Z"],
    ),
]

# El desgaste de cada letra: semilla, motas sueltas, dónde se amontonan (en
# fracción de la caja: x, y, cuántas) y los arañazos (x, y, largo, ángulo).
WEAR = [
    dict(seed=11, specks=9, cluster=[(0.5, 0.86, 7)], scratch=[(0.2, 0.3, 20, 92)], chips=5),
    dict(seed=22, specks=7, cluster=[(0.2, 0.62, 6)], scratch=[(0.13, 0.22, 24, 95), (0.9, 0.16, 13, 91)], chips=6),
    dict(seed=33, specks=8, cluster=[(0.7, 0.66, 14), (0.6, 0.9, 9)], scratch=[(0.3, 0.16, 22, 97), (0.2, 0.46, 16, 93)], chips=9),
    dict(seed=44, specks=7, cluster=[(0.76, 0.78, 12)], scratch=[(0.2, 0.3, 11, 80)], chips=5),
    dict(seed=55, specks=7, cluster=[(0.74, 0.22, 11)], scratch=[(0.88, 0.6, 15, 92)], chips=5),
    dict(seed=66, specks=8, cluster=[(0.8, 0.86, 14)], scratch=[(0.42, 0.5, 23, 108)], chips=6),
    dict(seed=77, specks=9, cluster=[(0.3, 0.8, 9)], scratch=[(0.16, 0.35, 15, 94)], chips=6),
    dict(seed=88, specks=8, cluster=[(0.2, 0.55, 8), (0.72, 0.84, 7)], scratch=[(0.24, 0.88, 12, 95)], chips=6),
    dict(seed=99, specks=8, cluster=[(0.2, 0.86, 12)], scratch=[(0.72, 0.55, 20, 78)], chips=6),
    dict(seed=111, specks=8, cluster=[(0.5, 0.52, 7)], scratch=[(0.52, 0.78, 25, 92), (0.84, 0.1, 13, 14)], chips=6),
    dict(seed=122, specks=8, cluster=[(0.86, 0.62, 18), (0.3, 0.86, 6)], scratch=[(0.13, 0.42, 16, 98)], chips=8),
]


def flatten(d: str, steps: int = 48) -> np.ndarray:
    """Un contorno M/L/C/Z a polilínea fina."""
    pts, cur = [], None
    for cmd, args in re.findall(r"([MLCZ])([^MLCZ]*)", d):
        v = [float(n) for n in re.findall(r"-?\d+\.?\d*", args)]
        p = [np.array(v[i : i + 2]) for i in range(0, len(v), 2)]
        if cmd in "ML":
            for q in p:
                pts.append(q)
                cur = q
        elif cmd == "C":
            for i in range(0, len(p), 3):
                a, b, c, e = cur, *p[i : i + 3]
                for t in np.linspace(0, 1, steps + 1)[1:]:
                    s = 1 - t
                    pts.append(s**3 * a + 3 * s * s * t * b + 3 * s * t * t * c + t**3 * e)
                cur = e
    return np.array(pts)


def fill(mask: np.ndarray, poly: np.ndarray, origin: np.ndarray, value: int) -> None:
    cv2.fillPoly(mask, [np.round((poly - origin) * K * 16).astype(np.int32)], value, shift=4)


def grow(mask: np.ndarray, r: float) -> np.ndarray:
    return (cv2.distanceTransform(1 - mask, cv2.DIST_L2, 5) <= r * K).astype(np.uint8)


def shrink(mask: np.ndarray, r: float) -> np.ndarray:
    return (cv2.distanceTransform(mask, cv2.DIST_L2, 5) > r * K).astype(np.uint8)


def speck(rng: np.random.Generator, at: np.ndarray, r: float, stretch: float = 1.0, angle: float = 0.0) -> np.ndarray:
    """Una mota: un polígono irregular, estirado hacia un lado."""
    n = int(rng.integers(6, 10))
    t = np.sort(rng.uniform(0, math.tau, n))
    rad = r * rng.uniform(0.55, 1.25, n)
    p = np.stack([np.cos(t) * rad * stretch, np.sin(t) * rad], 1)
    c, s = math.cos(angle), math.sin(angle)
    return p @ np.array([[c, s], [-s, c]]) + at


def scratch(rng: np.random.Generator, at: np.ndarray, length: float, deg: float) -> np.ndarray:
    """Un arañazo: una tira fina de ancho desigual que acaba en punta."""
    n = max(6, int(length / 1.6))
    u = np.linspace(-0.5, 0.5, n) * length
    w = 0.75 * np.sin(np.linspace(0, math.pi, n)) ** 0.5
    up, down = w * rng.uniform(0.3, 1.5, n), -w * rng.uniform(0.3, 1.5, n)
    p = np.concatenate([np.stack([u, up], 1), np.stack([u, down], 1)[::-1]])
    a = math.radians(deg)
    return p @ np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]]) + at


def wear(mask: np.ndarray, origin: np.ndarray, box: tuple, spec: dict) -> np.ndarray:
    rng = np.random.default_rng(spec["seed"])
    x, y, w, h = box
    holes = np.zeros_like(mask)
    put = lambda poly: fill(holes, poly, origin, 1)
    size = lambda: float(min(1.7, 0.42 + rng.exponential(0.36)))
    for _ in range(spec["specks"]):
        put(speck(rng, np.array([x + rng.uniform(0, w), y + rng.uniform(0, h)]), size(), rng.uniform(1, 1.8), rng.uniform(0, 3)))
    for cx, cy, n in spec["cluster"]:
        for _ in range(n):
            at = np.array([x + cx * w, y + cy * h]) + rng.normal(0, 1, 2) * [w * 0.1, h * 0.085]
            put(speck(rng, at, size() * 1.12, rng.uniform(1, 2.2), rng.uniform(0, 3)))
    for cx, cy, length, deg in spec["scratch"]:
        put(scratch(rng, np.array([x + cx * w, y + cy * h]), length, deg))
    # Mordiscos en el canto; en el pie no, que es donde el rótulo apoya.
    edge = np.argwhere(mask - cv2.erode(mask, np.ones((3, 3), np.uint8)))
    for _ in range(spec["chips"]):
        ey, ex = edge[rng.integers(len(edge))]
        at = np.array([ex, ey]) / K + origin
        if at[1] < FLOOR - 6:
            put(speck(rng, at, rng.uniform(0.5, 1.0), rng.uniform(1, 2.4), rng.uniform(0, 3)))
    # Un pelo de desenfoque y vuelta a cortar: sin puntas, como tinta que no prendió.
    soft = cv2.GaussianBlur(holes * 255, (0, 0), 0.2 * K)
    return mask & (soft < 128).astype(np.uint8)


def trace(mask: np.ndarray) -> str:
    """potrace, y de vuelta a unidades del rótulo relativas a la esquina."""
    h, w = mask.shape
    pbm = b"P4\n%d %d\n" % (w, h) + np.packbits(mask, axis=1).tobytes()
    args = ["potrace", "-b", "svg", "-t", "60", "-a", "1.1", "-O", "2", "-u", "10", "-o", "-", "-"]
    svg = subprocess.run(args, input=pbm, capture_output=True, check=True).stdout.decode()
    tx, ty, sx, sy = map(float, re.search(r"translate\(([\d.]+),([\d.]+)\) scale\(([\d.-]+),([\d.-]+)\)", svg).groups())
    # Se redondea la posición absoluta y se escribe la diferencia: redondeando
    # las diferencias, el error se iría sumando a lo largo del contorno.
    num = lambda v: "0" if v == 0 else f"{v / 10:g}".replace("0.", ".", 1) if abs(v) < 10 else f"{v / 10:g}"
    out = []
    for d in re.findall(r'<path d="([^"]+)"', svg):
        toks, i, cmd = re.findall(r"[MmCcLlzZ]|-?\d+\.?\d*", d), 0, ""
        pos = start = np.zeros(2)
        while i < len(toks):
            if toks[i].isalpha():
                cmd, i = toks[i], i + 1
            if cmd in "zZ":
                out.append("z")
                pos = start
                continue
            n = {"m": 2, "l": 2, "c": 6}[cmd.lower()]
            pts = np.array([float(t) for t in toks[i : i + n]]).reshape(-1, 2) * (sx, sy)
            i += n
            pts = pts + (tx, ty) if cmd.isupper() else pts + pos
            grid = lambda q: np.round(q / K * 10).astype(int)
            if cmd in "Mm":
                out.append("M" + " ".join(num(v) for v in grid(pts[0])))
                start = pts[0]
            else:
                out.append(cmd.lower() + " ".join(num(v) for v in (grid(pts) - grid(pos)).ravel()))
            pos = pts[-1]
    return "".join(out).replace(" -", "-")


def draw(outlines: list[str], holes: list[str], spec: dict) -> dict:
    outer = [flatten(d) for d in outlines]
    every = np.concatenate(outer)
    x0, x1 = every[:, 0].min(), every[:, 0].max()
    origin = np.array([x0 - PAD, TOP - PAD])
    size = (int((x1 - x0 + 2 * PAD) * K), int((FLOOR - TOP + 2 * PAD) * K))
    mask = np.zeros((size[1], size[0]), np.uint8)
    for poly in outer:
        fill(mask, poly, origin, 1)
    for d in holes:
        fill(mask, flatten(d), origin, 0)
    mask = grow(shrink(mask, OUTER_R), OUTER_R)
    mask = shrink(grow(mask, INNER_R), INNER_R)
    # Recto por abajo: lo que se pasa del suelo se corta.
    mask[int((FLOOR - origin[1]) * K) :] = 0
    mask = wear(mask, origin, (x0, TOP, x1 - x0, FLOOR - TOP), spec)
    crop = mask[int(PAD * K) : int((FLOOR - origin[1]) * K), int(PAD * K) : -int(PAD * K)]
    return dict(x=round(float(x0), 2), w=round(crop.shape[1] / K, 2), h=round(crop.shape[0] / K, 2), d=trace(crop))


def main() -> None:
    letters = [dict(char=c, **draw(o, h, w)) for (c, o, h), w in zip(GLYPHS, WEAR, strict=True)]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(dict(height=FLOOR - TOP, letters=letters), indent=1) + "\n")
    print(f"{OUT}: {OUT.stat().st_size / 1024:.1f} KB,", " ".join(f"{l['char']}{len(l['d'])}" for l in letters))


if __name__ == "__main__":
    main()
