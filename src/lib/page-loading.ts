import { loadCarry } from "./carry";
import { SHAPES, type ShapeName } from "./page-shapes";
import { prefersReducedMotion } from "./reduced-motion";

/**
 * Lo que se ve si la página siguiente tarda en llegar.
 *
 * Con buena red no sale: llega antes y la trae el muñeco (`carry.ts`). Si no, se pone su
 * silueta (`page-shapes.ts`) en placas de carga y él la recorre: corre por el suelo de
 * cada bloque y salta al siguiente, y el que pisa se hunde y se enciende. Cuando llega la
 * de verdad se quita, y vuelve con ella.
 *
 * Quien la pide es el router; aquí se mira cuánto tarda y se apunta ya su dirección. Él la
 * apunta cuando llega, y hasta entonces «atrás» no volvía a la página en la que se estaba:
 * se iba a la de antes, que podía ser otra web.
 *
 * Si falla, o si por medio se pide otra cosa, se vuelve a ver la página en la que se estaba.
 */

interface Point {
    x: number;
    y: number;
}

/** Un trozo del camino: por el suelo de un bloque o, si no hay `block`, por el aire. */
interface Leg {
    from: Point;
    to: Point;
    ms: number;
    block?: HTMLElement;
    /** Lo que sube el salto por encima de la línea recta. */
    rise: number;
}

/** Lo que se espera antes de sacarla: por debajo de esto no parece que tarde. */
const PATIENCE_MS = 400;
/** Píxeles por milisegundo, corriendo. Como lo demás, para el muñeco de cien. */
const SPEED = 0.34;
/** Lo que avanza en cada zancada dibujada. */
const STRIDE = 20;
/** Lo que se queda agachado al caer. */
const LAND_MS = 120;
/** El salto: lo que dura, más si cambia de altura (por píxel), y lo que sube. */
const JUMP_MS = 330;
const JUMP_MS_PER_PX = 0.5;
const JUMP_HEIGHT = 46;
/** Lo que avanza al saltar a un bloque que está justo encima o debajo. */
const JUMP_ACROSS = 56;
/** Desde dónde salta, contando desde el borde. En un bloque más estrecho, desde el medio. */
const EDGE = 34;
const NARROW = 150;
/** Lo que se hunde el bloque que pisa. */
const DIP = 4;

/** En `<html>`: la silueta está puesta; con `ready`, la página ya ha llegado. */
const SHOWN = "data-page-loading";

const root = document.documentElement;
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

let installed = false;
let timer = 0;
let stop: (() => void) | null = null;
/** Deja de esperar a la que se ha pedido. */
let drop: (() => void) | null = null;
/** La pedida ya ha llegado, y el router la está poniendo. */
let arriving = false;
/** La dirección apuntada es la de una página que aún no se ha visto. */
let unseen = false;

export function initPageLoading(): void {
    if (installed) return;
    installed = true;

    document.addEventListener("astro:before-preparation", (event) => {
        const { signal } = event;
        const back = event.navigationType === "traverse" && history.state?.scrollY > innerHeight / 2;
        const shape = shapeOf(event.to, back);
        const load = event.loader;
        const early = shape !== null && event.navigationType === "push";
        let dropped = false;
        const leave = () => {
            dropped = true;
            unseen = false;
            window.clearTimeout(timer);
            hide();
        };

        event.loader = async () => {
            window.clearTimeout(timer);
            drop = leave;
            arriving = false;
            if (early) announce(event.to);
            else unseen = false;
            // Se ha pedido otra página con la silueta ya puesta: se cambia por la suya.
            if (shape && root.hasAttribute(SHOWN)) show(shape);
            else if (shape) timer = window.setTimeout(show, PATIENCE_MS, shape);
            signal.addEventListener("abort", () => {
                if (drop === leave) drop = null;
                // No en el acto: si lo que se ha pedido es otra página, sigue puesta.
                window.clearTimeout(timer);
                timer = window.setTimeout(hide);
            });

            let arrived = false;
            try {
                await load();
                arrived = !event.defaultPrevented;
            } finally {
                // Ya no se quiere, pero el router sigue esperando respuesta: se queda sin ella.
                if (dropped) await never();
                if (!signal.aborted) {
                    window.clearTimeout(timer);
                    drop = null;
                    arriving = arrived;
                    if (arrived) settle();
                    else hide();
                }
            }
            if (!early || signal.aborted) return;
            if (arrived) {
                // Si la han mandado a otra dirección, es la que vale.
                if (event.to.href !== location.href) history.replaceState(history.state, "", event.to.href);
            } else {
                // No ha podido: que lo intente el navegador. Su dirección ya está puesta.
                location.reload();
                await never();
            }
        };
    });
    // Mientras se ponía una se ha pedido otra, y la dirección ya es la de la segunda: el
    // router apuntaría la primera detrás. Se deja la suya, y la otra va después.
    let next = "";
    document.addEventListener("astro:before-swap", ({ to }) => {
        next = unseen && to.href !== location.href ? location.href : "";
        if (next) history.replaceState(history.state, "", to.href);
    });
    document.addEventListener("astro:after-swap", () => {
        arriving = false;
        unseen = false;
        if (!next) return;
        const to = new URL(next);
        // Cuando los demás ya se han enterado de qué página se ha puesto.
        queueMicrotask(() => announce(to));
    });
}

/**
 * Para quedarse en la página que sigue puesta. Dice si había otra en camino y se ha
 * dejado, o si ya había llegado y es tarde.
 */
export function dropLoading(): "none" | "dropped" | "arrived" {
    if (arriving) return "arrived";
    if (!drop) return "none";
    drop();
    drop = null;
    return "dropped";
}

const never = () => new Promise<never>(() => {});

/**
 * Apunta la dirección de la página pedida. El router, cuando la ponga, verá que ya está.
 * `index` es su cuenta, que no sabe de esta entrada: se queda como estaba.
 */
function announce({ href }: URL): void {
    if (href === location.href) return;
    const state = { index: history.state?.index ?? 0, scrollX: 0, scrollY: 0 };
    if (unseen) history.replaceState(state, "", href);
    else history.pushState(state, "", href);
    unseen = true;
}

/**
 * La silueta de una dirección. Lo que no es una página —el RSS, un PDF— no tiene.
 * `lifted`: en la home, si se vuelve a ella con la portada ya pasada.
 */
function shapeOf({ pathname, hash }: URL, lifted: boolean): ShapeName | null {
    if (/\.\w+$/.test(pathname)) return null;
    const [first, second, third] = pathname.split("/").filter(Boolean);
    if (first === "links") return "links";
    if (!second) return lifted || hash === "#contents" ? "contents" : "cover";
    if (second === "blog") return !third || third === "tag" ? "list" : "article";
    return Object.hasOwn(SHAPES, second) ? (second as ShapeName) : "article";
}

function show(shape: ShapeName): void {
    stop?.();
    const layer = document.querySelector<HTMLElement>("[data-loading-layer]");
    const page = layer?.querySelector<HTMLElement>("[data-loading-page]");
    const runner = layer?.querySelector<SVGElement>("[data-loading-runner]");
    const figure = runner?.querySelector<SVGElement>("[data-loading-figure]");
    if (!layer || !page || !runner || !figure) return;

    // Una ventana abierta se quedaría por encima.
    for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) dialog.close();
    root.setAttribute(SHOWN, "");
    say(true);

    const abort = new AbortController();
    const { signal } = abort;
    let frame = 0;
    stop = () => {
        abort.abort();
        cancelAnimationFrame(frame);
        stop = null;
    };
    window.addEventListener("resize", () => show(shape), { signal });

    const scale = Number(getComputedStyle(layer).getPropertyValue("--runner-scale")) || 1;
    const legs = plan(draw(page, shape), scale);
    const total = legs.reduce((sum, { ms }) => sum + ms, 0);
    const [first] = legs;
    if (!first) return;

    // Entra cayendo de arriba, donde empieza el camino.
    const height = first.from.y + 40;
    const fall: Leg = { from: { x: first.from.x, y: -40 }, to: first.from, ms: 200 + height * 0.5, rise: height / 4 };

    let facing = 1;
    let lit: HTMLElement | undefined;
    const paint = (leg: Leg, at: number, pose: string) => {
        const { from, to, rise, block } = leg;
        facing = Math.sign(to.x - from.x) || facing;
        const x = from.x + (to.x - from.x) * at;
        const y = from.y + (to.y - from.y) * at - rise * 4 * at * (1 - at);
        runner.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${facing * scale} ${scale})`);
        if (figure.getAttribute("d") !== pose) figure.setAttribute("d", pose);
        if (block === lit) return;
        lit?.removeAttribute("data-lit");
        block?.setAttribute("data-lit", "");
        lit = block;
    };

    // Los dibujos ya suelen estar. Si no, la silueta se ve igual, y él entra cuando lleguen.
    runner.setAttribute("visibility", "hidden");
    void loadCarry().then((poses) => {
        if (!poses || signal.aborted) return;
        runner.setAttribute("visibility", "visible");
        if (prefersReducedMotion()) {
            paint(first, 0, poses.idle);
            return;
        }

        const began = performance.now();
        const step = (now: number) => {
            // El primer fotograma lleva la hora en que empezó, que puede ser un pelo antes.
            let time = Math.max(0, now - began);
            let leg = fall;
            if (time >= fall.ms) {
                time = (time - fall.ms) % total;
                leg = legs.find(({ ms }) => time < ms || ((time -= ms), false)) ?? first;
            }
            if (leg.block) {
                const at = clamp((time - LAND_MS) / (leg.ms - LAND_MS));
                const gone = Math.abs(leg.to.x - leg.from.x) * at;
                paint(leg, at, at > 0 ? poses.run[Math.floor(gone / scale / STRIDE) % poses.run.length]! : poses.crouch);
            } else {
                paint(leg, time / leg.ms, poses.up);
            }
            frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
    });
}

/** Ha llegado: él se quita y la silueta se queda quieta, que el router le hace la foto. */
function settle(): void {
    if (!root.hasAttribute(SHOWN)) return;
    stop?.();
    root.setAttribute(SHOWN, "ready");
}

function hide(): void {
    stop?.();
    root.removeAttribute(SHOWN);
    say(false);
}

/** Lo mismo que dice la barra de abajo, para quien no la ve. */
function say(loading: boolean): void {
    const said = document.querySelector<HTMLElement>("[data-loading-said]");
    if (said) said.textContent = loading ? said.dataset.text! : "";
}

/** Monta los bloques de un dibujo. Devuelve los que se pisan, por orden. */
function draw(page: HTMLElement, shape: ShapeName): HTMLElement[] {
    const side = matchMedia("(max-width: 62rem) and (orientation: portrait)").matches ? "tall" : "wide";
    const rows = SHAPES[shape][side].trim().split(/\s+/);
    // El nombre de una zona no puede ser un número.
    const area = (cell: string) => (cell === "." ? cell : `b${cell}`);
    page.dataset.shape = shape;
    page.style.gridTemplateAreas = rows.map((row) => `"${[...row].map(area).join(" ")}"`).join(" ");

    const cells = [...new Set(rows.join("").replaceAll(".", ""))].sort((a, b) => a.localeCompare(b, "en"));
    const blocks = cells.map((cell) => {
        const block = document.createElement("i");
        block.className = "skeleton";
        block.style.gridArea = area(cell);
        if (/\d/.test(cell)) block.dataset.line = "";
        else if (cell !== cell.toLowerCase()) block.dataset.round = "";
        return block;
    });
    page.replaceChildren(...blocks);
    // El redondo, el mayor círculo que quepa en su sitio, que no es cuadrado.
    for (const block of blocks) {
        if (block.dataset.round === undefined) continue;
        const size = `${Math.min(block.offsetWidth, block.offsetHeight)}px`;
        Object.assign(block.style, { inlineSize: size, blockSize: size, margin: "auto" });
    }
    return blocks.filter((block) => block.dataset.line === undefined);
}

/** El camino, de ida y vuelta: acaba donde empieza. Todo en píxeles de la pantalla. */
function plan(blocks: HTMLElement[], scale: number): Leg[] {
    const spots = blocks.map((block) => {
        // Torcido o no, el centro es el mismo; el tamaño, el suyo.
        const { left, top, width, height } = block.getBoundingClientRect();
        const [x, y, w, h] = [left + width / 2, top + height / 2, block.offsetWidth, block.offsetHeight];
        const round = block.dataset.round !== undefined;
        const narrow = w < NARROW * scale;
        const reach = narrow ? 0 : round ? w / 6 : w / 2 - EDGE * scale;
        // Su suelo es el marco; en una tecla o en el mundo, que se ven desde arriba, el medio.
        return { block, left: x - reach, right: x + reach, floor: y + (narrow || round ? h / 5 : h / 2) + DIP };
    });
    const route = [...spots, ...spots.slice(1, -1).reverse()];
    const following = (index: number) => route[(index + 1) % route.length]!;

    /** De dónde a dónde salta para pasar de un bloque al siguiente. */
    const hops = route.map((spot, index) => {
        const next = following(index);
        if (next.left > spot.right) return { off: spot.right, on: next.left };
        if (next.right < spot.left) return { off: spot.left, on: next.right };
        // Uno encima de otro: en zigzag, una vez por cada lado.
        const side = index % 2 ? -1 : 1;
        const [left, right] = [Math.max(spot.left, next.left), Math.min(spot.right, next.right)];
        const x = (left + right) / 2 + (side * (right - left)) / 4;
        const half = (side * JUMP_ACROSS * scale) / 2;
        return { off: clamp(x - half, spot.left, spot.right), on: clamp(x + half, next.left, next.right) };
    });

    return route.flatMap((spot, index) => {
        const { off, on } = hops[index]!;
        const [came, next] = [hops.at(index - 1)!.on, following(index)];
        const drop = Math.abs(next.floor - spot.floor);
        return [
            {
                from: { x: came, y: spot.floor },
                to: { x: off, y: spot.floor },
                ms: LAND_MS + Math.abs(off - came) / (SPEED * scale),
                block: spot.block,
                rise: 0,
            },
            {
                from: { x: off, y: spot.floor },
                to: { x: on, y: next.floor },
                ms: JUMP_MS + drop * JUMP_MS_PER_PX,
                rise: JUMP_HEIGHT * scale + drop / 4,
            },
        ];
    });
}
