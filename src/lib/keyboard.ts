/**
 * El teclado de Skills, a tinta: dónde va cada tecla y cómo se dibuja.
 *
 * Es un cuerpo en tres dimensiones proyectado en paralelo —sin fuga—, así que cada
 * tecla son dos trazos: su silueta y su cara de arriba. Y como lo paralelo sigue
 * siéndolo, lo que va pintado en la cara (el logo, el nombre) sólo necesita una
 * matriz. Lo usan el HTML, que ya sale dibujado, y `skill-board.ts`, que lo mueve.
 *
 * Una tecla con su hueco mide cien. `x` va a la derecha, `y` hacia arriba desde la
 * placa y `z` hacia quien mira.
 */

/** Una tecla: su centro y lo que ocupa a lo ancho. */
export interface Spot {
    x: number;
    z: number;
    width: number;
}

export interface Board {
    keys: Spot[];
    /** La fila de abajo: la del sonido y la barra espaciadora, donde se lee el nombre. */
    sound: Spot;
    space: Spot;
    width: number;
    depth: number;
}

/** Desde dónde se mira, en radianes: girado a un lado y desde qué altura. */
export interface View {
    yaw: number;
    pitch: number;
}

type Point = [x: number, y: number];

const PITCH = 100;
const DEPTH = 92;
const HEIGHT = 44;
/** Lo que se mete la cara de arriba respecto a la base, por cada lado. */
const INSET = 11;
const RADIUS = 13;
const PLATE = { height: 26, margin: 20, radius: 26 };
/** Lo que se separan del resto las teclas de función. */
const GAP = 26;
/** Hasta dónde se hunde. */
export const TRAVEL = 27;
/** El muñeco pisa al fondo de la tecla, y así se ve su logo. */
const FEET = -20;

/**
 * Lo que mide cada fila, de `columns` como mucho. Si no salen iguales, las largas se
 * alternan con las cortas: es lo que las deja al tresbolillo. `first`: en qué fila
 * empiezan, para que la cuenta siga a la de las de arriba.
 */
function fill(count: number, columns: number, first = 0): number[] {
    const rows = Math.ceil(count / columns);
    const sizes = Array.from({ length: rows }, () => Math.floor(count / rows));
    const order = [...sizes.keys()].sort((a, b) => ((a + first) % 2) - ((b + first) % 2) || a - b);
    for (let extra = count % rows, i = 0; i < extra; i += 1) sizes[order[i]!]! += 1;
    return sizes;
}

/** Reparte las teclas en filas. Las `functions` primeras van arriba, en las suyas. */
export function layOut(count: number, columns: number, functions = 0): Board {
    const above = fill(functions, columns);
    const sizes = [...above, ...fill(count - functions, columns, above.length)];
    const gap = functions > 0 ? GAP : 0;

    const rows = sizes.length;
    const longest = Math.max(...sizes);
    const row = (index: number) => (index - rows / 2) * PITCH + (index < above.length ? -gap : gap) / 2;
    return {
        keys: sizes.flatMap((size, index) =>
            Array.from({ length: size }, (_, column) => ({
                x: (column - (size - 1) / 2) * PITCH,
                z: row(index),
                width: DEPTH,
            })),
        ),
        sound: { x: ((1 - longest) / 2) * PITCH, z: row(rows), width: DEPTH },
        space: { x: PITCH / 2, z: row(rows), width: (longest - 1) * PITCH - (PITCH - DEPTH) },
        width: longest * PITCH - (PITCH - DEPTH) + 2 * PLATE.margin,
        depth: (rows + 1) * PITCH + gap - (PITCH - DEPTH) + 2 * PLATE.margin,
    };
}

export function project(x: number, y: number, z: number, { yaw, pitch }: View): Point {
    const across = x * Math.cos(yaw) + z * Math.sin(yaw);
    const toward = z * Math.cos(yaw) - x * Math.sin(yaw);
    return [across, toward * Math.sin(pitch) - y * Math.cos(pitch)];
}

/** Un rectángulo de esquinas redondas, tumbado a la altura `y`. */
function ring(spot: { x: number; z: number }, width: number, depth: number, radius: number, y: number, view: View): Point[] {
    const points: Point[] = [];
    for (let corner = 0; corner < 4; corner += 1) {
        for (let step = 0; step <= 4; step += 1) {
            const angle = ((corner + step / 4) * Math.PI) / 2;
            const [side, front] = [corner === 0 || corner === 3 ? 1 : -1, corner < 2 ? 1 : -1];
            points.push(
                project(
                    spot.x + side * (width / 2 - radius) + Math.cos(angle) * radius,
                    y,
                    spot.z + front * (depth / 2 - radius) + Math.sin(angle) * radius,
                    view,
                ),
            );
        }
    }
    return points;
}

/** La silueta: lo de fuera de un puñado de puntos. */
function outline(points: Point[]): Point[] {
    const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (list: Point[]) => {
        const chain: Point[] = [];
        for (const p of list) {
            while (chain.length > 1) {
                const [a, b] = [chain.at(-2)!, chain.at(-1)!];
                if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
                chain.pop();
            }
            chain.push(p);
        }
        return chain.slice(0, -1);
    };
    return [...half(sorted), ...half(sorted.reverse())];
}

const trace = (points: Point[]) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;

export interface Drawn {
    body: string;
    top: string;
    /** Para lo que va pintado en la cara de arriba, con su centro en el origen. */
    face: string;
}

/** Una tecla hundida `sunk`. Lo que se mete en la placa ya no se dibuja. */
export function drawKey(spot: Spot, sunk: number, view: View): Drawn {
    const y = HEIGHT - sunk;
    const hidden = (INSET * Math.max(0, sunk)) / HEIGHT;
    const top = ring(spot, spot.width - 2 * INSET, DEPTH - 2 * INSET, RADIUS, y, view);
    const base = ring(spot, spot.width - 2 * hidden, DEPTH - 2 * hidden, RADIUS, 0, view);
    const { yaw, pitch } = view;
    const matrix = [Math.cos(yaw), -Math.sin(yaw) * Math.sin(pitch), Math.sin(yaw), Math.cos(yaw) * Math.sin(pitch)];
    return {
        body: trace(outline([...top, ...base])),
        top: trace(top),
        face: `matrix(${[...matrix, ...project(spot.x, y, spot.z, view)].map((n) => n.toFixed(3)).join(" ")})`,
    };
}

export function drawPlate(board: Board, view: View): Omit<Drawn, "face"> {
    const rim = (y: number) => ring({ x: 0, z: 0 }, board.width, board.depth, PLATE.radius, y, view);
    return { body: trace(outline([...rim(0), ...rim(-PLATE.height)])), top: trace(rim(0)) };
}

/** En qué orden se pintan: de atrás adelante, y dentro de la fila, según el giro. */
export function paintOrder(board: Board, { yaw }: View): number[] {
    return board.keys
        .map((_, index) => index)
        .sort((a, b) => board.keys[a]!.z - board.keys[b]!.z || (board.keys[b]!.x - board.keys[a]!.x) * (yaw < 0 ? -1 : 1));
}

/** Dónde pone los pies el muñeco en una tecla hundida `sunk`, y a `height` de ella. */
export function stand(spot: { x: number; z: number }, sunk: number, height: number, view: View): Point {
    return project(spot.x, HEIGHT - sunk + height, spot.z + FEET, view);
}

/** La caja del dibujo, con sitio encima para el muñeco, que mide `figure`. */
export function box(board: Board, view: View, figure: number): [x: number, y: number, width: number, height: number] {
    const [w, d] = [board.width / 2, board.depth / 2];
    const plate = [-w, w].flatMap((x) => [-d, d].flatMap((z) => [0, -PLATE.height].map((y) => project(x, y, z, view))));
    const heads = board.keys.map((key) => stand(key, 0, figure * 1.35, view));
    const xs = plate.map(([x]) => x);
    const ys = [...plate, ...heads].map(([, y]) => y);
    const [left, top] = [Math.min(...xs) - 2, Math.min(...ys)];
    return [left, top, Math.max(...xs) + 2 - left, Math.max(...ys) + 2 - top];
}
