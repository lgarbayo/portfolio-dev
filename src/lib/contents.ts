import { gateOpened } from "./gate";
import { isCovered } from "./page-lift";
import { prefersReducedMotion } from "./reduced-motion";

/**
 * El índice: cada cuadro tiene su escena, y el muñeco la hace al señalarlo.
 *
 * Mientras no se señala ninguno se van turnando, de uno en uno: si se movieran
 * los seis a la vez no se miraría ninguno. En una pantalla táctil, que no tiene
 * con qué señalar, es la única manera de verlo.
 *
 * El HTML ya trae cada cuadro en su postura de reposo (`Contents.astro`) y las
 * escenas empiezan y acaban en ella, así que cortarlas es devolver a cada pieza
 * lo que tenía. Las demás posturas son otro fichero, que se pide al ver el índice.
 */

type Poses = typeof import("@/assets/contents/poses.json");

/** Lo que una escena tiene a mano. Todo en las unidades del dibujo; el suelo es `y = 0`. */
interface Stage {
    figure: SVGElement;
    parts: (name: string) => SVGElement[];
    /** Hasta dónde llega el cuadro por cada lado, más lo que ocupa el muñeco. */
    left: number;
    right: number;
    poses: Poses;
}

/** Pinta el instante `t` (en ms desde que empezó). Devuelve `false` al acabar. */
type Scene = (t: number) => boolean;

/** Lo que se espera entre el final de un turno y el siguiente, y al empezar. */
const TURN_GAP_MS = 1500;
/** Con el cuadro señalado, la escena se repite con esta pausa. */
const REPEAT_MS = 500;
/** El orden de los turnos: que no vayan en fila. */
const TURNS = ["about", "press", "projects", "contact", "skills", "game"];
/** Lo que mide un píxel del muñeco del juego. */
const PIXEL = 100 / 22;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const place = (x: number, y = 0, more = "") => `translate(${x.toFixed(1)} ${y.toFixed(1)})${more}`;
const show = (element: Element | undefined, visible: boolean) => element?.setAttribute("visibility", visible ? "visible" : "hidden");
function put(element: Element, pose: string | undefined, transform: string): void {
    if (pose && element.getAttribute("d") !== pose) element.setAttribute("d", pose);
    element.setAttribute("transform", transform);
}

const SCENES: Record<string, (stage: Stage) => Scene> = {
    /** Echa a correr, se sale del cuadro y vuelve a entrar por el otro lado. */
    about({ figure, left, right, poses }) {
        const total = left + right;
        return (t) => {
            const gone = t * 0.25;
            put(figure, poses.run[Math.floor(gone / 20) % poses.run.length], place(gone < right ? gone : Math.min(0, gone - total)));
            return gone < total;
        };
    },

    /** Baja, coge impulso y vuelve a saltar con el portátil en alto. */
    projects({ figure, poses }) {
        const steps: Array<[pose: number, ms: number]> = [[4, 90], [3, 70], [2, 70], [0, 170], [1, 110], [2, 80], [3, 80], [4, 90], [5, 100]];
        return (t) => {
            let left = t;
            const step = steps.find(([, ms]) => (left -= ms) < 0);
            put(figure, poses.leap[step?.[0] ?? 6], "");
            return step !== undefined;
        };
    },

    /** Va saltando de tecla en tecla, y la que pisa se hunde. */
    skills({ figure, parts, poses }) {
        const keys = parts("key");
        const xs = [-44, 0, 44];
        const route = [1, 2, 1, 0, 1];
        const [bend, air, hold] = [110, 270, 230];
        const hop = bend + air + hold;
        return (t) => {
            const index = Math.min(route.length - 2, Math.floor(t / hop));
            const [from, to] = [route[index]!, route[index + 1]!];
            const at = t - index * hop;
            const fly = clamp((at - bend) / air);
            const landed = at - bend - air;
            const down = fly <= 0 ? from : fly >= 1 && landed < 130 ? to : -1;
            keys.forEach((key, i) => key.setAttribute("transform", place(xs[i]!, i === down ? 6 : 0)));

            const pose = fly > 0 && fly < 1 ? poses.up : down >= 0 ? poses.crouch : poses.idle;
            const x = xs[from]! + (xs[to]! - xs[from]!) * fly;
            const y = -17 + (down >= 0 ? 6 : 0) - 30 * Math.sin(Math.PI * fly);
            put(figure, pose, place(x, y, to < from ? " scale(-1 1)" : ""));
            return t < hop * (route.length - 1);
        };
    },

    /** Habla por el micrófono y lo que dice se va escribiendo. */
    press({ figure, parts, poses }) {
        const lines = parts("text");
        const each = 430;
        return (t) => {
            const talking = t < each * lines.length;
            put(figure, poses.mic[talking ? [0, 1, 2, 1][Math.floor(t / 150) % 4]! : 0], figure.getAttribute("transform")!);
            // A saltos, como quien teclea.
            lines.forEach((line, i) => (line.style.strokeDashoffset = String(1 - Math.ceil(clamp((t - i * each) / (each * 0.85)) * 7) / 7)));
            return t < each * lines.length + 300;
        };
    },

    /** Lanza el avión: da una vuelta, se va por la derecha y vuelve por la izquierda. */
    contact({ figure, parts, left, right, poses }) {
        const [plane] = parts("plane");
        const [trail] = parts("trail");
        const spot = figure.getAttribute("transform")!;
        const [windup, speed, back] = [260, 0.3, 1100];

        // La ida, de antemano: avanza siempre igual y lo que cambia es el rumbo.
        const out: Array<[x: number, y: number, angle: number]> = [];
        for (let x = 14, y = -80, s = 0; x < right && s < 2000; s += 3) {
            const turn = -30 - 360 * clamp((s - 50) / 130) + 24 * clamp((s - 180) / 80);
            x += 3 * Math.cos((turn * Math.PI) / 180);
            y += 3 * Math.sin((turn * Math.PI) / 180);
            out.push([x, y, turn]);
        }
        const away = windup + (out.length * 3) / speed;
        return (t) => {
            const flying = t - windup;
            put(figure, flying < 0 ? poses.idle : poses.wave, spot);
            show(trail, false);
            if (!plane) return false;
            if (flying < 0) {
                plane.setAttribute("transform", place(6, -48, " rotate(-20)"));
            } else if (t < away) {
                const [x, y, angle] = out[Math.min(out.length - 1, Math.floor((flying * speed) / 3))]!;
                plane.setAttribute("transform", place(x, y, ` rotate(${angle.toFixed(0)})`));
            } else {
                const u = clamp((t - away - 250) / back);
                const ease = 1 - (1 - u) ** 2;
                const y = -138 + 26 * Math.sin(Math.PI * ease) * (1 - ease) + 4 * ease;
                plane.setAttribute("transform", place(-left + (84 + left) * ease, y, ` rotate(${(14 - 52 * ease ** 3).toFixed(0)})`));
            }
            return t < away + 250 + back;
        };
    },

    /** El del juego: corre en píxeles y salta los bloques que le vienen. */
    game({ figure, parts, left, right, poses }) {
        const [block] = parts("block");
        const [x, rest, speed] = [-18, 36.4, 0.17];
        // Tres bloques: el que ya estaba, otro entero y uno que se queda donde
        // estaba el primero.
        const legs: Array<[from: number, to: number]> = [[rest, -left], [right, -left], [right, rest]];
        return (t) => {
            let gone = t * speed;
            const leg = legs.find(([from, to]) => (gone < from - to ? true : ((gone -= from - to), false)));
            const at = leg ? leg[0] - gone : rest;
            const snap = (value: number) => Math.round(value / PIXEL) * PIXEL;
            block?.setAttribute("transform", place(snap(at)));
            // En el aire desde que lo tiene delante hasta que lo deja atrás.
            const over = (x + 40 - at) / 78;
            const jumping = over > 0 && over < 1;
            const pose = jumping ? poses.pixelHop : poses.pixel[leg ? (6 + Math.floor(t / 80)) % poses.pixel.length : 6];
            put(figure, pose, place(x, jumping ? -snap(48 * Math.sin(Math.PI * over) ** 0.7) : 0));
            return leg !== undefined;
        };
    },
};

let teardown: (() => void) | null = null;

export function initContents(): void {
    destroyContents();
    const section = document.querySelector<HTMLElement>("[data-contents]");
    if (!section || prefersReducedMotion() || !("IntersectionObserver" in window)) return;

    const abort = new AbortController();
    const { signal } = abort;
    const panels = [...section.querySelectorAll<HTMLElement>("[data-scene]")];

    let poses: Promise<Poses> | null = null;
    const load = () => (poses ??= import("@/assets/contents/poses.json").then((file) => file.default as unknown as Poses));

    /** Corta la escena en marcha y deja el cuadro como estaba. */
    let stop: (() => void) | null = null;
    let pointed: HTMLElement | null = null;

    const play = async (panel: HTMLElement, loop: boolean, done?: () => void) => {
        stop?.();
        let alive = true;
        let frame = 0;
        const art = panel.querySelector<SVGSVGElement>("svg")!;
        const pieces = [...art.querySelectorAll<SVGElement>("[data-part]")];
        const before = pieces.map((piece) => ["d", "transform", "style", "visibility"].map((name) => [name, piece.getAttribute(name)] as const));
        const restore = () =>
            pieces.forEach((piece, i) =>
                before[i]!.forEach(([name, value]) => (value === null ? piece.removeAttribute(name) : piece.setAttribute(name, value))),
            );
        const mine = () => {
            alive = false;
            cancelAnimationFrame(frame);
            restore();
            if (stop === mine) stop = null;
        };
        stop = mine;

        const loaded = await load();
        if (!alive) return;
        const inside = art.getBoundingClientRect();
        const outside = panel.getBoundingClientRect();
        const unit = inside.height / art.viewBox.baseVal.height || 1;
        const middle = inside.left + inside.width / 2;
        const scene = SCENES[panel.dataset.scene!]!({
            figure: pieces.find((piece) => piece.dataset.part === "figure")!,
            parts: (name) => pieces.filter((piece) => piece.dataset.part === name),
            left: (middle - outside.left) / unit + 60,
            right: (outside.right - middle) / unit + 60,
            poses: loaded,
        });

        let began = performance.now();
        const step = (now: number) => {
            const t = now - began;
            // `t` negativo: la pausa entre una vuelta y la siguiente.
            if (t >= 0 && !scene(t)) {
                restore();
                if (!loop) {
                    mine();
                    done?.();
                    return;
                }
                began = now + REPEAT_MS;
            }
            frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
    };

    // --- Los turnos ---

    let onScreen = false;
    let turn = 0;
    let timer = 0;
    const next = () => {
        window.clearTimeout(timer);
        if (!signal.aborted) timer = window.setTimeout(take, TURN_GAP_MS);
    };
    const take = () => {
        if (pointed || !onScreen || document.hidden || isCovered(section)) return next();
        const panel = panels.find((candidate) => candidate.dataset.scene === TURNS[turn % TURNS.length]);
        turn += 1;
        if (panel) void play(panel, false, next);
        else next();
    };

    // --- Señalar ---

    const point = (panel: HTMLElement) => {
        if (pointed === panel) return;
        pointed = panel;
        void play(panel, true);
    };
    const leave = (panel: HTMLElement) => {
        if (pointed !== panel) return;
        pointed = null;
        stop?.();
        next();
    };
    for (const panel of panels) {
        panel.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && point(panel), { signal });
        panel.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && leave(panel), { signal });
        panel.addEventListener("focus", () => panel.matches(":focus-visible") && point(panel), { signal });
        panel.addEventListener("blur", () => leave(panel), { signal });
    }

    const observer = new IntersectionObserver(([entry]) => {
        onScreen = entry?.isIntersecting ?? false;
        if (onScreen) void gateOpened().then(() => void (signal.aborted || load()));
        else if (!pointed) {
            stop?.();
            next();
        }
    }, { threshold: 0.35 });
    observer.observe(section);
    next();

    teardown = () => {
        abort.abort();
        observer.disconnect();
        window.clearTimeout(timer);
        stop?.();
    };
}

export function destroyContents(): void {
    teardown?.();
    teardown = null;
}
