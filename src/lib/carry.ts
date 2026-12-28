import { prefersReducedMotion } from "./reduced-motion";

/**
 * El muñeco trae la página.
 *
 * Todo cambio de pantalla —de página, de tema, un salto dentro de la misma— es una
 * hoja que se mueve sobre otra, y quien la mueve es él. Hay siete maneras
 * (`ACTS`) y se van turnando: nunca sale dos veces seguidas la misma.
 *
 * Lo que se mueve son las fotos que hace el navegador con la API de View
 * Transitions, `::view-transition-old(root)` y `new(root)`, así que la hoja es la
 * página de verdad. Encima va la capa de `PageTransition.astro`, con el muñeco y
 * el filo de la hoja. Los tres llevan los mismos fotogramas clave y la misma
 * hora de salida: aunque la página nueva esté arrancando y falte aire, no se
 * separan.
 *
 * Regla que manda sobre lo demás: la animación puede fallar, la navegación no. Sin
 * la API, con movimiento reducido o si algo revienta, la página cambia igual.
 */

type Poses = typeof import("@/assets/contents/poses.json");

interface Point {
    x: number;
    y: number;
}

interface Stage {
    width: number;
    height: number;
    /** Lo que mide una unidad del dibujo, en píxeles; de pie son cien. */
    unit: number;
}

interface Act {
    /** Qué hoja se mueve: la nueva, que tapa, o la vieja, que se quita. */
    moves: "new" | "old";
    /** Lo que recorre esa hoja, desde su sitio en la pantalla. */
    from(stage: Stage): Point;
    to(stage: Stage): Point;
    /** Dónde tiene los pies el muñeco con la hoja en su sitio; va pegado a ella. */
    grip(stage: Stage): Point;
    /** Hacia la izquierda. */
    flip?: boolean;
    /** Tira con una cuerda al hombro. */
    rope?: boolean;
    /** Grados que acaba torcida la hoja. */
    tilt?: number;
    /** Lo que hace por su cuenta mientras tanto, en unidades del dibujo. */
    sway?(time: number): { y?: number; turn?: number };
    pose(time: number, poses: Poses, beat: number): string;
}

const REST: Point = { x: 0, y: 0 };
/** Lo que se aleja la hoja de la pantalla para que él también quede fuera. */
const OUT = 115;
/** Lo que mide la cuerda. */
const ROPE = 74;
/** Aire entre sus pies y el borde de abajo, en píxeles. */
const FLOOR = 14;
/** Lo que dura cada zancada dibujada. */
const BEAT_MS = 42;

const running = (_: number, poses: Poses, beat: number) => poses.run[beat % poses.run.length]!;
/** Dos brincos, con los pies en el suelo entre uno y otro. */
const hop = (time: number) => Math.abs(Math.sin(time * Math.PI * 2));

const ACTS: readonly Act[] = [
    // Tira de ella con una cuerda, de izquierda a derecha.
    {
        moves: "new",
        from: ({ width, unit }) => ({ x: -width - OUT * unit, y: 0 }),
        to: () => REST,
        grip: ({ width, height, unit }) => ({ x: width + ROPE * unit, y: height - FLOOR }),
        rope: true,
        pose: running,
    },
    // La baja como una persiana, colgado del borde.
    {
        moves: "new",
        from: ({ height, unit }) => ({ x: 0, y: -height - OUT * unit }),
        to: () => REST,
        grip: ({ width, height, unit }) => ({ x: width * 0.66, y: height + 102 * unit }),
        sway: (time) => ({ turn: Math.sin(time * Math.PI * 3) * 7 }),
        pose: (_, poses) => poses.up,
    },
    // Empuja la vieja hacia la izquierda, corriendo detrás.
    {
        moves: "old",
        from: () => REST,
        to: ({ width, unit }) => ({ x: -width - OUT * unit, y: 0 }),
        grip: ({ width, height, unit }) => ({ x: width + 33 * unit, y: height - FLOOR }),
        flip: true,
        sway: () => ({ turn: 9 }),
        pose: running,
    },
    // Sube montado en ella, saludando.
    {
        moves: "new",
        from: ({ height, unit }) => ({ x: 0, y: height + OUT * unit }),
        to: () => REST,
        grip: ({ width }) => ({ x: width * 0.3, y: 0 }),
        pose: (time, poses) => (time < 0.24 ? poses.crouch : poses.wave),
    },
    // Tira de ella hacia la izquierda, a brincos.
    {
        moves: "new",
        from: ({ width, unit }) => ({ x: width + OUT * unit, y: 0 }),
        to: () => REST,
        grip: ({ height, unit }) => ({ x: -ROPE * unit, y: height - FLOOR }),
        flip: true,
        rope: true,
        sway: (time) => ({ y: -58 * hop(time) }),
        pose: (time, poses, beat) => (hop(time) > 0.35 ? poses.up : running(time, poses, beat)),
    },
    // Se sube a la vieja y la hunde: se va torcida hacia abajo, con él encima.
    {
        moves: "old",
        from: () => REST,
        to: ({ height, unit }) => ({ x: 0, y: height + OUT * unit }),
        grip: ({ width }) => ({ x: width * 0.55, y: 0 }),
        tilt: -4,
        pose: (time, poses) => (time < 0.45 ? poses.crouch : poses.up),
    },
    // La trae volando, cogida de una esquina.
    {
        moves: "new",
        from: ({ width, height, unit }) => ({ x: -width - OUT * unit, y: height + OUT * unit }),
        to: () => REST,
        grip: ({ width, unit }) => ({ x: width + 43 * unit, y: 55 * unit }),
        sway: (time) => ({ turn: Math.sin(time * Math.PI * 2) * 5 }),
        pose: (_, poses) => poses.up,
    },
];

/** Arranca con decisión y se posa: a mitad de camino va casi a velocidad fija. */
const EASING = "cubic-bezier(0.45, 0.12, 0.5, 0.94)";
/**
 * Desde este trozo del camino, tocar lo acaba. Antes no: suele ser el segundo golpe de
 * un toque doble, y caería en una página que aún no se ha visto.
 */
const HURRY = 0.6;

let turn = 0;
let loading: Promise<Poses | null> | null = null;
let poses: Poses | null = null;
/** Recoge lo que haya en marcha. */
let stop: (() => void) | null = null;

/** Pide los dibujos. Resuelve aunque no lleguen, con nada: sin ellos no hay muñeco. */
export function loadCarry(): Promise<Poses | null> {
    loading ??= import("@/assets/contents/poses.json").then(
        (file) => (poses = file.default as unknown as Poses),
        () => (loading = null),
    );
    return loading;
}

/** Si el próximo cambio se puede animar. */
export function canCarry(): boolean {
    return poses !== null && typeof document.startViewTransition === "function" && !prefersReducedMotion();
}

/**
 * Antes de la foto de la pantalla vieja: deja fuera de ella el puntero de la web,
 * que se vería quieto en la página que se va.
 */
export function prepareCarry(): void {
    if (canCarry()) document.documentElement.setAttribute("data-carry", "");
}

/**
 * Anima una transición ya empezada. Se llama con la pantalla nueva puesta, antes
 * de que se vea (dentro de `startViewTransition`, o en `astro:after-swap`).
 * `inks`: la tinta de la pantalla vieja y la de la nueva, si se cambia de tema; la de
 * una es el papel de la otra.
 */
export function playCarry(transition: ViewTransition, inks?: { old: string; new: string }): void {
    stop?.();
    const layer = document.querySelector<HTMLElement>("[data-page-transition]");
    const sheet = layer?.querySelector<HTMLElement>("[data-carry-sheet]");
    const runner = layer?.querySelector<HTMLElement>("[data-carry-runner]");
    const body = runner?.querySelector<SVGElement>("[data-carry-body]");
    const figure = body?.querySelector<SVGElement>("[data-carry-figure]");
    const root = document.documentElement;
    if (!canCarry() || !poses || !layer || !sheet || !runner || !body || !figure) {
        root.removeAttribute("data-carry");
        return;
    }

    const drawings = poses;
    const act = ACTS[turn++ % ACTS.length]!;
    const { innerWidth: width, innerHeight: height } = window;
    const unit = Math.min(1.9, height / 520, width / 330);
    const stage: Stage = { width, height, unit };
    const [from, to, grip] = [act.from(stage), act.to(stage), act.grip(stage)];
    // En una pantalla grande la hoja recorre más: algo más de tiempo, no el doble.
    const duration = Math.min(820, 540 + Math.hypot(to.x - from.x, to.y - from.y) * 0.08);

    root.setAttribute("data-carry", act.moves);
    layer.setAttribute("data-active", "");
    layer.toggleAttribute("data-rope", act.rope === true);
    // Va por delante de la hoja nueva, sobre la vieja; o detrás de la vieja, sobre la nueva.
    if (inks) {
        const [ink, paper] = act.moves === "new" ? [inks.old, inks.new] : [inks.new, inks.old];
        layer.style.setProperty("--carry-ink", ink);
        layer.style.setProperty("--carry-paper", paper);
    }
    runner.style.setProperty("--carry-unit", String(unit));
    figure.setAttribute("d", act.pose(0, drawings, 0));

    let frame = 0;
    let animations: Animation[] = [];
    // Mientras se mueve la hoja el navegador no le da los toques a nada, y se perdían. Con
    // la página ya casi puesta, tocar la deja en su sitio y el toque cae donde iba.
    const hurry = () => {
        if (Number(animations[0]?.currentTime ?? 0) > duration * HURRY) transition.skipTransition();
    };
    window.addEventListener("pointerdown", hurry, { capture: true });
    const done = () => {
        if (stop !== done) return;
        stop = null;
        window.removeEventListener("pointerdown", hurry, { capture: true });
        cancelAnimationFrame(frame);
        for (const animation of animations) animation.cancel();
        root.removeAttribute("data-carry");
        layer.removeAttribute("data-active");
        layer.style.removeProperty("--carry-ink");
        layer.style.removeProperty("--carry-paper");
    };
    stop = done;

    const start = () => {
        if (stop !== done) return;
        const timing: KeyframeAnimationOptions = { duration, easing: EASING, fill: "both" };
        const at = (point: Point, turned = 0) => `translate(${point.x}px, ${point.y}px) rotate(${turned}deg)`;
        const origin = act.tilt ? `${grip.x}px ${grip.y}px` : "0 0";
        const slide = [
            { transform: at(from), transformOrigin: origin },
            { transform: at(to, act.tilt), transformOrigin: origin },
        ];
        const beside = (point: Point) => at({ x: point.x + grip.x, y: point.y + grip.y });
        // Lo suyo —brincar, balancearse— va por tiempo, no con la curva de la hoja.
        const steps = act.sway ? 24 : 0;
        const swaying = Array.from({ length: steps + 1 }, (_, step) => {
            const { y = 0, turn: turned = 0 } = act.sway?.(steps ? step / steps : 0) ?? {};
            return { transform: `scale(${act.flip ? -unit : unit}, ${unit}) translateY(${y}px) rotate(${turned}deg)` };
        });
        if (swaying.length === 1) swaying.push(swaying[0]!);

        animations = [
            root.animate(slide, { ...timing, pseudoElement: `::view-transition-${act.moves}(root)` }),
            sheet.animate(slide, timing),
            runner.animate([{ transform: beside(from) }, { transform: beside(to) }], timing),
            body.animate(swaying, { duration, fill: "both" }),
        ];
        // Todas a la vez, aunque el navegador reparta alguna a otro hilo.
        const now = document.timeline.currentTime;
        for (const animation of animations) animation.startTime = now;

        const draw = () => {
            // Recién salida puede quedarse, por el redondeo, un pelo antes de cero.
            const elapsed = Math.max(0, Number(animations[0]?.currentTime ?? 0));
            const pose = act.pose(Math.min(1, elapsed / duration), drawings, Math.floor(elapsed / BEAT_MS));
            if (figure.getAttribute("d") !== pose) figure.setAttribute("d", pose);
            frame = requestAnimationFrame(draw);
        };
        draw();
    };

    transition.ready.then(start).catch(done);
    transition.finished.then(done, done);
}
