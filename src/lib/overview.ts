import { gateOpened } from "./gate";
import { prefersReducedMotion } from "./reduced-motion";

/**
 * «Sobre mí»: el muñeco que anda por encima de los bocadillos.
 *
 * Va de uno a otro: corre hasta el borde, salta el hueco, el bocadillo en el que
 * cae se hunde un poco, y se para. Si se señala uno, va a él y saluda. En el móvil
 * los bocadillos van uno debajo de otro: baja y sube, pasando por delante.
 *
 * Todo se mide en píxeles desde la esquina de los bocadillos. El muñeco mide 100
 * por su escala, que la pone el CSS. Sólo gasta fotogramas mientras se mueve.
 */

type Poses = typeof import("@/assets/contents/poses.json");

/** Un sitio donde pararse: en qué bocadillo y a qué altura del ancho. */
interface Stop {
    card: number;
    x: number;
}

/** Píxeles por milisegundo, corriendo. */
const SPEED = 0.26;
/** El salto: lo que dura (más si cambia de altura, por píxel) y lo que sube. */
const JUMP_MS = 430;
const JUMP_MS_PER_PX = 0.8;
const JUMP_HEIGHT = 54;
/** Lo que avanza al saltar de un bocadillo al de debajo. */
const JUMP_ACROSS = 80;
/** Las rayas de velocidad cuando sube y cuando cae; de lado, las del HTML. */
const RISING = "M-14 12V30M0 8V38M14 12V26";
const FALLING = "M-14 -112V-130M0 -108V-138M14 -112V-126";
/** Lo que se queda agachado al caer, y lo que se hunde el bocadillo. */
const LAND_MS = 130;
const DIP = 5;
/** Lo que se para en cada sitio. */
const REST_MS = 2600;
/** Desde dónde salta, contando desde el borde. */
const EDGE = 26;

let teardown: (() => void) | null = null;

export function initOverview(): void {
    destroyOverview();
    const section = document.querySelector<HTMLElement>("[data-overview]");
    if (!section) return;

    const abort = new AbortController();
    const { signal } = abort;
    teardown = () => abort.abort();

    // Los enlaces de siempre a Experiencia y Formación llegan con su lista abierta.
    // Después de la bienvenida: una ventana va por encima de todo, también de ella.
    const linked = location.hash.length > 1 ? document.getElementById(location.hash.slice(1)) : null;
    if (linked?.matches("[data-card]")) {
        void gateOpened().then(() => {
            if (!signal.aborted) linked.querySelector<HTMLElement>("[data-sheet-open]")?.click();
        });
    }

    if (prefersReducedMotion()) return;
    const row = section.querySelector<HTMLElement>("[data-cards]");
    const body = row?.querySelector<SVGElement>("[data-runner]");
    const figure = body?.querySelector<SVGElement>("[data-runner-figure]");
    const speed = body?.querySelector<SVGElement>("[data-runner-speed]");
    if (!row || !body || !figure || !speed) return;
    const cards = [...row.querySelectorAll<HTMLElement>("[data-card]")];

    // --- El terreno ---

    let ground: Array<{ left: number; right: number; top: number }> = [];
    let stops: Stop[] = [];
    let stacked = false;
    let scale = 1;
    const measure = () => {
        const origin = row.getBoundingClientRect();
        ground = cards.map((card) => {
            const { left, right, top } = card.getBoundingClientRect();
            return { left: left - origin.left, right: right - origin.left, top: top - origin.top };
        });
        stacked = ground.at(-1)!.top > 8;
        scale = Number(getComputedStyle(row).getPropertyValue("--runner-scale")) || 1;
        // Uno debajo de otro, en zigzag: así baja en diagonal y no pisa las puntas.
        stops = ground.map(({ left, right }, card) => ({
            card,
            x: left + (right - left) * (stacked ? (card % 2 ? 0.6 : 0.22) : 0.5),
        }));
    };

    /** De dónde a dónde salta para ir al bocadillo de al lado (o al de debajo). */
    const hop = (card: number, side: number) => {
        const next = card + side;
        if (stacked) {
            const [a, b] = [stops[card]!.x, stops[next]!.x];
            const half = (Math.sign(b - a) * JUMP_ACROSS) / 2;
            return { from: (a + b) / 2 - half, to: (a + b) / 2 + half, card: next };
        }
        return side > 0
            ? { from: ground[card]!.right - EDGE, to: ground[next]!.left + EDGE, card: next }
            : { from: ground[card]!.left + EDGE, to: ground[next]!.right - EDGE, card: next };
    };

    // --- El muñeco ---

    let poses: Poses | null = null;
    let state: "rest" | "run" | "jump" | "land" = "rest";
    let at: Stop = { card: 0, x: 72 };
    let y = 0;
    let since = 0;
    let gone = 0;
    let facing = 1;
    let leap = { from: 0, to: 0, card: 0, rise: 0 };
    let goal = 0;
    let pointed = -1;
    let frame = 0;
    let last = 0;
    let timer = 0;
    let step = 1;

    const sideways = speed.getAttribute("d")!;
    const paint = (pose: string) => {
        body.setAttribute("transform", `translate(${at.x.toFixed(1)} ${y.toFixed(1)})${facing < 0 ? " scale(-1 1)" : ""}`);
        if (figure.getAttribute("d") !== pose) figure.setAttribute("d", pose);
        speed.setAttribute("visibility", state === "jump" ? "visible" : "hidden");
    };
    const dip = (card: number, amount: number) => (cards[card]!.style.translate = amount ? `0 ${amount}px` : "");

    const tick = (time: number) => {
        frame = 0;
        if (!poses) return;
        // El primer fotograma lleva la hora en que empezó, que puede ser antes de `go`.
        const now = Math.max(time, last);
        const elapsed = Math.min(40, now - last);
        last = now;
        const target = stops[goal]!;

        if (state === "run") {
            const there = at.card === target.card;
            const side = Math.sign(target.card - at.card);
            const next = there ? null : hop(at.card, side);
            const until = next ? next.from : target.x;
            facing = until === at.x ? facing : Math.sign(until - at.x);
            const move = Math.min(Math.abs(until - at.x), SPEED * elapsed);
            at = { ...at, x: at.x + facing * move };
            gone += move;
            if (Math.abs(until - at.x) < 0.5) {
                if (!next) return rest();
                facing = Math.sign(next.to - next.from) || facing;
                leap = { ...next, rise: ground[next.card]!.top - ground[at.card]!.top };
                speed.setAttribute("d", !stacked ? sideways : leap.rise > 0 ? FALLING : RISING);
                [state, since] = ["jump", now];
            }
            paint(poses.run[Math.floor(gone / scale / 20) % poses.run.length]!);
        } else if (state === "jump") {
            const t = Math.min(1, (now - since) / (JUMP_MS + Math.abs(leap.rise) * JUMP_MS_PER_PX));
            at = { ...at, x: leap.from + (leap.to - leap.from) * t };
            y = ground[at.card]!.top + leap.rise * t - JUMP_HEIGHT * 4 * t * (1 - t);
            if (t >= 1) {
                at = { card: leap.card, x: leap.to };
                y = ground[at.card]!.top + DIP;
                [state, since] = ["land", now];
                dip(at.card, DIP);
            }
            paint(state === "land" ? poses.crouch : poses.up);
        } else if (state === "land" && now - since >= LAND_MS) {
            dip(at.card, 0);
            y = ground[at.card]!.top;
            state = "run";
        }
        frame = requestAnimationFrame(tick);
    };

    const rest = () => {
        state = "rest";
        at = { ...stops[goal]! };
        y = ground[at.card]!.top;
        paint(pointed === goal ? poses!.wave : poses!.idle);
        window.clearTimeout(timer);
        if (pointed < 0) timer = window.setTimeout(wander, REST_MS);
    };

    const go = (stop: number) => {
        goal = stop;
        window.clearTimeout(timer);
        if (!poses || state !== "rest") return;
        if (at.card === stops[goal]!.card && Math.abs(at.x - stops[goal]!.x) < 1) return rest();
        state = "run";
        last = performance.now();
        frame ||= requestAnimationFrame(tick);
    };

    let onScreen = false;
    const wander = () => {
        window.clearTimeout(timer);
        if (signal.aborted || pointed >= 0) return;
        if (!onScreen || document.hidden || document.querySelector("dialog[open]")) {
            timer = window.setTimeout(wander, REST_MS);
            return;
        }
        if (goal + step < 0 || goal + step >= stops.length) step = -step;
        go(goal + step);
    };

    // --- Señalar ---

    const point = (card: number) => {
        pointed = card;
        go(card);
    };
    const leave = (card: number) => {
        if (pointed !== card) return;
        pointed = -1;
        if (state === "rest") rest();
    };
    cards.forEach((card, index) => {
        const button = card.querySelector<HTMLElement>("button")!;
        button.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && point(index), { signal });
        button.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && leave(index), { signal });
        button.addEventListener("focus", () => button.matches(":focus-visible") && point(index), { signal });
        button.addEventListener("blur", () => leave(index), { signal });
    });

    // --- Arranque ---

    const resize = new ResizeObserver(() => {
        // Al cambiar el suelo se le pone de pie donde iba.
        cancelAnimationFrame(frame);
        [frame, state] = [0, "rest"];
        cards.forEach((_, card) => dip(card, 0));
        measure();
        at = { ...stops[goal]! };
        if (poses) rest();
        else body.setAttribute("transform", `translate(${at.x.toFixed(1)} 0)`);
    });
    resize.observe(row);
    const seen = new IntersectionObserver(([entry]) => (onScreen = entry?.isIntersecting ?? false), { threshold: 0.2 });
    seen.observe(row);

    void gateOpened()
        .then(() => (signal.aborted ? null : import("@/assets/contents/poses.json")))
        .then((file) => {
            if (!file || signal.aborted) return;
            poses = file.default as unknown as Poses;
            // Saluda un momento antes de echar a andar; si ya señalan uno, va.
            if (pointed >= 0) go(pointed);
            else timer = window.setTimeout(wander, REST_MS);
        });

    teardown = () => {
        abort.abort();
        resize.disconnect();
        seen.disconnect();
        cancelAnimationFrame(frame);
        window.clearTimeout(timer);
    };
}

export function destroyOverview(): void {
    teardown?.();
    teardown = null;
}
