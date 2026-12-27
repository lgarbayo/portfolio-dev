/**
 * El mundo de Contacto: la cuenta y el dibujo, sin nada del navegador.
 *
 * Lo usan la página, al construirse, para dejar el mundo dibujado en el HTML
 * (`Contact.astro`), y el navegador para moverlo (`contact-world.ts`). Es una esfera
 * vista desde lejos (ortográfica) con el norte siempre arriba; lo que se dibuja se
 * manda a un «lápiz» que igual es un lienzo que el `d` de un trazado.
 *
 * Los datos salen de `world.json` (`scripts/globe/make_world.py`).
 */

/** Un punto de la esfera de radio 1: hacia el Atlántico, hacia el Índico y al norte. */
export type Vector = [x: number, y: number, z: number];

/** Lo que queda en el centro, en grados. */
export interface View {
    lat: number;
    lon: number;
}

/** Hacia dónde caen la derecha, el arriba y el frente con esa vista. */
export type Axes = [right: Vector, up: Vector, front: Vector];

export interface Pen {
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
}

/** Una línea sobre la esfera; `cut` marca los tramos que no se dibujan. */
interface Line {
    points: Float32Array;
    cut?: Uint8Array;
}

export interface World {
    coasts: Line[];
    grid: Line[];
    codes: string[];
    countries: Uint8Array;
}

/** Como sale de `world.json`. */
export interface WorldFile {
    land: number[][];
    codes: string[];
    countries: number[];
}

const RAD = Math.PI / 180;
/** Los enteros del fichero son vigésimas de grado; la rejilla de países, medios. */
const UNIT = 20;
const COLUMNS = 720;
/** Una celda y, si no, las que la tocan. */
const NEAR = [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
/** Meridianos y paralelos, cada cuánto. */
const GRID_STEP = 30;
/** Por el borde del disco, un punto cada tanto (radianes). */
const RIM_STEP = 0.06;

export const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function toVector({ lat, lon }: View): Vector {
    const around = Math.cos(lat * RAD);
    return [around * Math.cos(lon * RAD), around * Math.sin(lon * RAD), Math.sin(lat * RAD)];
}

export function toView([x, y, z]: Vector): View {
    return { lat: Math.asin(Math.max(-1, Math.min(1, z))) / RAD, lon: Math.atan2(y, x) / RAD };
}

export function axesOf({ lat, lon }: View): Axes {
    const [cosLat, sinLat, cosLon, sinLon] = [Math.cos(lat * RAD), Math.sin(lat * RAD), Math.cos(lon * RAD), Math.sin(lon * RAD)];
    return [
        [-sinLon, cosLon, 0],
        [-sinLat * cosLon, -sinLat * sinLon, cosLat],
        [cosLat * cosLon, cosLat * sinLon, sinLat],
    ];
}

/** Dónde se ve un punto: `x` a la derecha e `y` hacia arriba, de -1 a 1; con `z` negativa, está detrás. */
export const project = ([right, up, front]: Axes, point: Vector): Vector => [dot(point, right), dot(point, up), dot(point, front)];

/** Lo contrario: qué punto hay bajo ese sitio del disco. Fuera de él, el del borde. */
export function unproject([right, up, front]: Axes, x: number, y: number): Vector {
    const away = Math.max(1, Math.hypot(x, y));
    const [a, b] = [x / away, y / away];
    const c = Math.sqrt(Math.max(0, 1 - a * a - b * b));
    return [0, 1, 2].map((i) => a * right[i]! + b * up[i]! + c * front[i]!) as Vector;
}

export function readWorld({ land, codes, countries }: WorldFile): World {
    const coasts = land.map((ring) => {
        const count = ring.length / 2;
        const points = new Float32Array((count + 1) * 3);
        const cut = new Uint8Array(count + 1);
        let [lon, lat] = [0, 0];
        // Una vuelta más, al primero, para cerrarla.
        for (let i = 0; i <= count; i += 1) {
            const [x, y] = [lon, lat];
            if (i < count) {
                lon += ring[2 * i]! / UNIT;
                lat += ring[2 * i + 1]! / UNIT;
            } else {
                [lon, lat] = [ring[0]! / UNIT, ring[1]! / UNIT];
            }
            points.set(toVector({ lat, lon }), 3 * i);
            // Lo que parte el mapa por el antimeridiano y por el polo no es costa.
            if (i > 0 && ((Math.abs(lon) > 179.9 && Math.abs(x) > 179.9) || (lat < -89.9 && y < -89.9))) cut[i] = 1;
        }
        return { points, cut };
    });

    const cells = new Uint8Array((COLUMNS * COLUMNS) / 2);
    for (let i = 0, at = 0; i < countries.length; i += 2) {
        cells.fill(countries[i + 1]!, at, at + countries[i]!);
        at += countries[i]!;
    }
    return { coasts, grid: gridLines(), codes, countries: cells };
}

function gridLines(): Line[] {
    const line = (views: View[]) => ({ points: Float32Array.from(views.flatMap(toVector)) });
    const along = (from: number, to: number, step: number) =>
        Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
    return [
        ...along(-60, 60, GRID_STEP).map((lat) => line(along(-180, 180, 5).map((lon) => ({ lat, lon })))),
        ...along(-180, 180 - GRID_STEP, GRID_STEP).map((lon) => line(along(-80, 80, 5).map((lat) => ({ lat, lon })))),
    ];
}

/**
 * El código del país que hay ahí; vacío en el mar. En la costa la rejilla se queda
 * corta, así que si la celda es agua vale la de al lado.
 */
export function countryAt({ codes, countries }: World, { lat, lon }: View): string {
    const row = Math.floor((90 - lat) * 2);
    const column = Math.floor((lon + 180) * 2);
    for (const [down, right] of NEAR) {
        const mark = countries[Math.max(0, Math.min(COLUMNS / 2 - 1, row + down)) * COLUMNS + ((column + right + COLUMNS) % COLUMNS)]!;
        if (mark) return codes[mark]!;
    }
    return "";
}

/** ¿Es tierra ese punto? Cuenta las costas que hay de él al Polo Norte, que es mar. */
export function isLand({ coasts }: World, [px, py, pz]: Vector): boolean {
    const level = pz / (Math.hypot(px, py) || 1e-9);
    let inside = false;
    for (const { points } of coasts) {
        // A qué lado de su meridiano queda cada punto: si cambia, el tramo lo cruza.
        let last = px * points[1]! - py * points[0]!;
        for (let i = 3; i < points.length; i += 3) {
            const side = px * points[i + 1]! - py * points[i]!;
            if (side > 0 !== last > 0) {
                const t = last / (last - side);
                const [x, y, z] = [0, 1, 2].map((k) => points[i - 3 + k]! + (points[i + k]! - points[i - 3 + k]!) * t) as Vector;
                // Por este lado de la Tierra, y más al norte.
                if (x * px + y * py > 0 && z > level * Math.hypot(x, y)) inside = !inside;
            }
            last = side;
        }
    }
    return inside;
}

/**
 * La tierra, para rellenar con la regla par-impar en un disco de ese radio. Lo que
 * está detrás se lleva al borde y va por él, sin atajar por dentro: así cada costa
 * sigue cerrada. Si justo detrás hay tierra, esa costa deja fuera lo de dentro: lo
 * dice al volver, y hay que sumarle el disco entero.
 */
export function traceLand(pen: Pen, world: World, axes: Axes, radius: number): boolean {
    const [[rx, ry], [ux, uy, uz], front] = axes;
    const [fx, fy, fz] = front;
    for (const { points } of world.coasts) {
        let [px, py, hidden] = [0, 0, false];
        for (let i = 0; i < points.length; i += 3) {
            const [a, b, c] = [points[i]!, points[i + 1]!, points[i + 2]!];
            let x = a * rx + b * ry;
            let y = a * ux + b * uy + c * uz;
            const behind = a * fx + b * fy + c * fz < 0;
            if (behind) {
                const away = Math.hypot(x, y) || 1;
                x /= away;
                y /= away;
            }
            if (i === 0) {
                pen.moveTo(x * radius, -y * radius);
            } else {
                if (behind && hidden) {
                    const angle = Math.atan2(px * y - py * x, px * x + py * y);
                    const steps = Math.ceil(Math.abs(angle) / RIM_STEP);
                    for (let k = 1; k < steps; k += 1) {
                        const [cos, sin] = [Math.cos((angle * k) / steps), Math.sin((angle * k) / steps)];
                        pen.lineTo((px * cos - py * sin) * radius, -(px * sin + py * cos) * radius);
                    }
                }
                pen.lineTo(x * radius, -y * radius);
            }
            [px, py, hidden] = [x, y, behind];
        }
    }
    return isLand(world, [-fx, -fy, -fz]);
}

/** Líneas sobre la esfera, sólo por la cara que se ve: llegan hasta el borde y ahí se cortan. */
export function traceLines(pen: Pen, lines: readonly Line[], [[rx, ry], [ux, uy, uz], [fx, fy, fz]]: Axes, radius: number): void {
    for (const { points, cut } of lines) {
        let [px, py, pz] = [0, 0, -1];
        for (let i = 0; i < points.length; i += 3) {
            const [a, b, c] = [points[i]!, points[i + 1]!, points[i + 2]!];
            const x = (a * rx + b * ry) * radius;
            const y = -(a * ux + b * uy + c * uz) * radius;
            const z = a * fx + b * fy + c * fz;
            if (i > 0 && !cut?.[i / 3] && (z >= 0 || pz >= 0)) {
                const t = pz / (pz - z);
                if (pz < 0) pen.moveTo(px + (x - px) * t, py + (y - py) * t);
                if (z >= 0) pen.lineTo(x, y);
                else pen.lineTo(px + (x - px) * t, py + (y - py) * t);
            } else if (z >= 0) {
                pen.moveTo(x, y);
            }
            [px, py, pz] = [x, y, z];
        }
    }
}

/** Un lápiz que escribe un trazado SVG, saltándose lo que no llega a verse. */
export class PathPen implements Pen {
    #path = "";
    #last: [number, number] = [NaN, NaN];
    #gap: number;
    constructor(gap: number) {
        this.#gap = gap;
    }
    moveTo(x: number, y: number) {
        this.#path += `M${Math.round(x)} ${Math.round(y)}`;
        this.#last = [x, y];
    }
    lineTo(x: number, y: number) {
        if (Math.hypot(x - this.#last[0], y - this.#last[1]) < this.#gap) return;
        this.#path += `L${Math.round(x)} ${Math.round(y)}`;
        this.#last = [x, y];
    }
    toString() {
        return this.#path;
    }
}

/** Lo que se inclina el muñeco según dónde esté: de pie, pero apoyado en la esfera. */
const UPRIGHT = 1.5;
export const leanAt = (x: number, y: number) => Math.atan2(x, y + UPRIGHT) / RAD;
