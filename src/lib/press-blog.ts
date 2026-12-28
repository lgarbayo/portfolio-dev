import { gateOpened } from "./gate";
import { prefersReducedMotion } from "./reduced-motion";

/**
 * Prensa y blog: el muñeco que va de una viñeta a la otra.
 *
 * En la prensa coge el micrófono y lo que dice sale escrito en un bocadillo; en el
 * blog coge el lápiz y llena la hoja, renglón a renglón. Se van turnando; si se
 * señala una, corre a ella y ahí sigue.
 *
 * Todo va en las unidades de las poses (de pie mide 100; el suelo es `y = 0`). Las
 * viñetas son tramos de un mismo camino, una detrás de otra aunque en el móvil
 * estén una encima de otra: él va por el camino y cada viñeta pinta el trozo suyo.
 * Sólo gasta fotogramas mientras se mueve.
 */

type Poses = typeof import("@/assets/contents/poses.json");

interface Panel {
    name: string;
    root: HTMLElement;
    art: SVGSVGElement;
    figure: SVGElement;
    /** El micrófono en su pie o el lápiz apoyado: lo que coge al llegar. */
    prop: SVGElement;
    lines: SVGPathElement[];
    said: SVGElement | null;
    /** Dónde empieza el dibujo de esta viñeta en el camino. */
    origin: number;
}

/** Unidades por milisegundo, corriendo: a su aire y cuando le llaman. */
const SPEED = 0.24;
const CALLED = 0.42;
/** Lo que descansa al acabar, si se va y si se queda porque la señalan. */
const REST_MS = 1300;
const REPEAT_MS = 700;
/** Lo que ocupa él: a esa distancia del marco ya no se le ve. */
const HALF = 40;
/** El camino entre dos viñetas que no están una al lado de otra. */
const JUMP = 2 * HALF;

/** Hablando: cada renglón, y cada cuánto cambia de postura. */
const SAY_MS = 560;
const MOUTH_MS = 150;
const MOUTH = [0, 1, 2, 1];

/** El puño de `wave`, y lo que mide el lápiz del puño a la punta. */
const FIST = { x: 34, y: -76 };
const REACH = 56;
/** Unidades por milisegundo escribiendo, y lo que tarda en volver al margen. */
const WRITE = 0.075;
const RETURN_MS = 260;
/** Escribe a golpes, como todo lo que se mueve en la web. */
const STROKE = 6;

let teardown: (() => void) | null = null;

export function initPressBlog(): void {
    destroyPressBlog();
    const section = document.querySelector<HTMLElement>("[data-duo]");
    if (!section) return;

    const abort = new AbortController();
    const { signal } = abort;
    teardown = () => abort.abort();

    // El enlace de siempre al blog llega con su ventana abierta. Después de la
    // bienvenida: una ventana va por encima de todo, también de ella.
    if (location.hash === "#blog") {
        void gateOpened().then(() => {
            if (!signal.aborted) section.querySelector<HTMLElement>("#blog [data-sheet-open]")?.click();
        });
    }

    if (prefersReducedMotion()) return;

    const panels = [...section.querySelectorAll<HTMLElement>("[data-duo-panel]")].map((root): Panel => ({
        name: root.dataset.duoPanel!,
        root,
        art: root.querySelector("svg")!,
        figure: root.querySelector("[data-duo-figure]")!,
        prop: root.querySelector("[data-duo-prop]")!,
        lines: [...root.querySelectorAll<SVGPathElement>("[data-duo-line]")],
        said: root.querySelector("[data-duo-said]"),
        origin: 0,
    }));
    if (panels.length === 0) return;

    const show = (element: Element | null, visible: boolean) => element?.setAttribute("visibility", visible ? "visible" : "hidden");
    /** Cuánto se ve de un renglón, de 0 a 1. */
    const write = (line: SVGPathElement, part: number) => (line.style.strokeDashoffset = String(1 - part));
    const leaning = panels.map(({ prop }) => prop.getAttribute("transform"));
    /** Dónde empieza y acaba cada renglón de la hoja. */
    const rows = (panels.find(({ name }) => name === "blog")?.lines ?? []).map((line) => {
        const [x, y, end] = line.getAttribute("d")!.match(/-?[\d.]+/g)!.map(Number);
        return { x: x!, y: y!, width: end! - x! };
    });

    // --- El camino ---

    const measure = () => {
        let last: { box: DOMRect; end: number } | null = null;
        for (const panel of panels) {
            const box = panel.root.getBoundingClientRect();
            const art = panel.art.getBoundingClientRect();
            const unit = art.height / panel.art.viewBox.baseVal.height || 1;
            const middle = art.left + art.width / 2;
            const left = (box.left - middle) / unit;
            const beside = last && box.left > last.box.left;
            panel.origin = last ? last.end + (beside ? (box.left - last.box.right) / unit : JUMP) - left : 0;
            last = { box, end: panel.origin + (box.right - middle) / unit };
        }
    };

    // --- El muñeco ---

    let poses: Poses | null = null;
    /** Dónde está, en el camino, y en qué viñeta tiene que estar. */
    let at = 0;
    let goal = 0;
    let state: "rest" | "run" | "act" = "rest";
    let began = 0;
    let gone = 0;
    let facing = 1;
    let pointed = -1;
    let frame = 0;
    let last = 0;
    let timer = 0;

    const paint = (pose: string, y = 0) => {
        for (const { figure, origin } of panels) {
            if (figure.getAttribute("d") !== pose) figure.setAttribute("d", pose);
            figure.setAttribute("transform", `translate(${(at - origin).toFixed(1)} ${y})${facing < 0 ? " scale(-1 1)" : ""}`);
            show(figure, true);
        }
    };

    /** Deja las cosas de una viñeta como cuando él no está. */
    const drop = (index: number) => {
        const { said, prop } = panels[index]!;
        show(said, false);
        show(prop, true);
        if (leaning[index]) prop.setAttribute("transform", leaning[index]);
    };

    const say = ({ said, lines, prop }: Panel, t: number) => {
        const talking = t < SAY_MS * lines.length;
        show(prop, false);
        show(said, true);
        lines.forEach((line, i) => write(line, Math.ceil(Math.min(1, Math.max(0, (t - i * SAY_MS) / (SAY_MS * 0.85))) * 8) / 8));
        paint(poses!.mic[talking ? MOUTH[Math.floor(t / MOUTH_MS) % MOUTH.length]! : 0]!);
        return talking;
    };

    /** Dónde se pone él para que la punta caiga en `(x, y)`. */
    const reach = (x: number, y: number) => x - FIST.x - Math.sqrt(REACH ** 2 - (y - FIST.y) ** 2);

    const scribble = ({ origin, lines, prop }: Panel, t: number) => {
        let left = t;
        let row = 0;
        while (row < rows.length - 1 && left > rows[row]!.width / WRITE + RETURN_MS) {
            left -= rows[row]!.width / WRITE + RETURN_MS;
            row += 1;
        }
        const { x, y, width } = rows[row]!;
        const written = Math.min(width, Math.ceil((left * WRITE) / STROKE) * STROKE);
        lines.forEach((line, i) => write(line, i < row ? 1 : i > row ? 0 : written / width));

        // Al acabar un renglón vuelve al margen del siguiente, como el carro de una máquina.
        const next = rows[row + 1];
        const back = next ? Math.min(1, Math.max(0, (left - width / WRITE) / RETURN_MS)) : 0;
        const tip = { x: x + written + (back ? (next!.x - x - width) * back : 0), y: y + (back ? (next!.y - y) * back : 0) };
        const lift = back > 0 && back < 1 ? 3 : 0;
        at = origin + reach(tip.x, tip.y);
        const angle = (Math.atan2(tip.y - FIST.y, tip.x - (at - origin) - FIST.x) * 180) / Math.PI;
        prop.setAttribute("transform", `translate(${(tip.x - lift).toFixed(1)} ${tip.y - lift}) rotate(${angle.toFixed(1)})`);
        paint(poses!.wave, back || written >= width ? 0 : Math.round(written / STROKE) % 2 ? -1.5 : 0);
        return row < rows.length - 1 || left < width / WRITE;
    };

    /** Dónde empieza lo suyo en cada viñeta. */
    const spot = (index: number) => panels[index]!.origin + (panels[index]!.name === "blog" ? reach(rows[0]!.x, rows[0]!.y) : 0);

    const tick = (time: number) => {
        frame = 0;
        if (!poses) return;
        // El primer fotograma lleva la hora en que empezó, que puede ser antes de `go`.
        const now = Math.max(time, last);
        const elapsed = Math.min(40, now - last);
        last = now;

        if (state === "run") {
            const target = spot(goal);
            const move = Math.min(Math.abs(target - at), (pointed === goal ? CALLED : SPEED) * elapsed);
            if (move) facing = Math.sign(target - at);
            at += facing * move;
            gone += move;
            if (Math.abs(target - at) < 0.1) {
                [state, began, facing] = ["act", now, 1];
                if (panels[goal]!.name === "blog") panels[goal]!.lines.forEach((line) => write(line, 0));
                paint(poses.idle);
            } else {
                paint(poses.run[Math.floor(gone / 20) % poses.run.length]!);
            }
        } else if (state === "act") {
            const panel = panels[goal]!;
            const busy = panel.name === "blog" ? scribble(panel, now - began) : say(panel, now - began);
            if (!busy) return rest();
        }
        frame = requestAnimationFrame(tick);
    };

    const rest = () => {
        state = "rest";
        window.clearTimeout(timer);
        timer = window.setTimeout(next, pointed === goal ? REPEAT_MS : REST_MS);
    };

    let onScreen = false;
    const next = () => {
        window.clearTimeout(timer);
        if (signal.aborted || !poses) return;
        if (!onScreen || document.hidden || document.querySelector("dialog[open]")) {
            timer = window.setTimeout(next, REST_MS);
            return;
        }
        go(pointed >= 0 ? pointed : (goal + 1) % panels.length);
    };

    const go = (index: number) => {
        window.clearTimeout(timer);
        if (index !== goal) {
            drop(goal);
            goal = index;
        }
        state = "run";
        last = performance.now();
        frame ||= requestAnimationFrame(tick);
    };

    // --- Señalar ---

    const point = (index: number) => {
        pointed = index;
        if (!poses) return;
        if (index !== goal || state === "rest") go(index);
    };
    const leave = (index: number) => {
        if (pointed === index) pointed = -1;
    };
    panels.forEach(({ root }, index) => {
        root.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && point(index), { signal });
        root.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && leave(index), { signal });
        root.addEventListener("focus", () => root.matches(":focus-visible") && point(index), { signal });
        root.addEventListener("blur", () => leave(index), { signal });
    });

    // --- Arranque ---

    const resize = new ResizeObserver(() => {
        const inside = at - panels[goal]!.origin;
        measure();
        at = panels[goal]!.origin + inside;
        if (poses && state === "rest") panels.forEach(({ figure, origin }) => figure.setAttribute("transform", `translate(${(at - origin).toFixed(1)} 0)`));
    });
    resize.observe(section);
    const seen = new IntersectionObserver(([entry]) => (onScreen = entry?.isIntersecting ?? false), { threshold: 0.2 });
    seen.observe(section);

    void gateOpened()
        .then(() => (signal.aborted ? null : import("@/assets/contents/poses.json")))
        .then((file) => {
            if (!file || signal.aborted) return;
            poses = file.default as unknown as Poses;
            // Ya está al micrófono: empieza por ahí, o va a la que señalen.
            if (pointed >= 0) return go(pointed);
            [state, began, last] = ["act", performance.now(), performance.now()];
            frame ||= requestAnimationFrame(tick);
        });

    teardown = () => {
        abort.abort();
        resize.disconnect();
        seen.disconnect();
        cancelAnimationFrame(frame);
        window.clearTimeout(timer);
    };
}

export function destroyPressBlog(): void {
    teardown?.();
    teardown = null;
}
