import {
    axesOf,
    countryAt,
    dot,
    leanAt,
    project,
    readWorld,
    toVector,
    toView,
    traceLand,
    traceLines,
    unproject,
    type Axes,
    type Vector,
    type View,
    type WorldFile,
} from "./globe";
import { coords, departures, home as homeAt, HOME_VIEW } from "./places";

/**
 * El mundo de Contacto, vivo: se gira arrastrándolo (o con las flechas) y el
 * muñeco corre a donde se le señale. Con el dedo, a donde se toque.
 *
 * Al cargar sale de lejos y corre hasta casa, que es el punto marcado: Ourense.
 * Cuando nadie le señala nada vuelve a ella, y el mundo gira con él. Se pinta en un
 * lienzo sólo mientras algo se mueve; el muñeco va aparte, en SVG, y se mete por
 * detrás del mundo si le toca.
 */

type Poses = typeof import("@/assets/contents/poses.json");

/** Correr: píxeles por segundo, más cuanto más lejos esté, y sin pasar de aquí (radianes por segundo). */
const SPEED = 230;
const HURRY = 2;
const FASTEST = 2.6;
/** La primera carrera, hasta casa: más tranquila, que se le vea llegar (radianes por segundo). */
const ARRIVAL = 0.8;
/** Lo que avanza con cada dibujo de la carrera, y lo más deprisa que mueve las piernas. */
const STRIDE = 20;
const LEGS = 420;
/** Lo que espera sin que le señalen nada antes de volver a casa. */
const HOMESICK_MS = 4200;
/** El rastro: lo que mide como mucho y lo que tarda en borrarse al parar (radianes). */
const TRAIL = 1.3;
const TRAIL_STEP = 0.02;
const TRAIL_FADE = 1.6;
/** Girar: la inercia al soltar, lo que gira cada flecha y hasta dónde se inclina. */
const GLIDE = 3.2;
const ARROW = 15;
const STEEPEST = 78;
/** Un toque es un toque si el dedo no se mueve más que esto (píxeles). */
const TAP = 12;
/** El punto de casa y su aro (píxeles). */
const MARK = 4;
const MARK_RING = 9;
/** El salto de alegría al llegar a casa y al copiar el correo. */
const HOP_MS = 460;
const HOP = 46;

const clampLat = (lat: number) => Math.max(-STEEPEST, Math.min(STEEPEST, lat));
/** La diferencia entre dos longitudes por el camino corto. */
const turn = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

export interface ContactWorld {
    /** Que eche a correr hacia casa. Hasta entonces espera donde ha salido. */
    arrive: () => void;
    cheer: () => void;
    destroy: () => void;
}

export async function createContactWorld(stage: HTMLElement, still: boolean, signal: AbortSignal): Promise<ContactWorld | null> {
    const canvas = stage.querySelector<HTMLCanvasElement>("[data-world-canvas]");
    const walker = stage.querySelector<HTMLElement>("[data-walker]");
    const figure = walker?.querySelector<SVGElement>("[data-walker-figure]");
    const caption = document.querySelector<HTMLElement>("[data-world-place]");
    const ink = canvas?.getContext("2d");
    if (!canvas || !walker || !figure || !ink) return null;

    const [file, posesFile] = await Promise.all([import("@/assets/contact/world.json"), import("@/assets/contents/poses.json")]);
    if (signal.aborted) return null;
    const world = readWorld(file.default as WorldFile);
    const poses = posesFile.default as unknown as Poses;
    const names = new Intl.DisplayNames([document.documentElement.lang || "es"], { type: "region" });

    const home = toVector(homeAt);

    // --- El dibujo ---

    let view: View = { ...HOME_VIEW };
    let axes: Axes = axesOf(view);
    let radius = 1;
    let dirty = true;
    let paint = { paper: "", line: "", land: "", grid: "" };
    const trail: Vector[] = [];

    const colors = () => {
        const styles = getComputedStyle(stage);
        const token = (name: string) => styles.getPropertyValue(name).trim();
        paint = { paper: token("--color-bg"), line: token("--color-text"), land: token("--world-land"), grid: token("--world-grid") };
        dirty = true;
        wake();
    };

    const draw = () => {
        dirty = false;
        const size = canvas.width;
        const density = size / canvas.clientWidth || 1;
        const line = 2 * density;
        const r = size / 2 - line / 2;
        ink.setTransform(1, 0, 0, 1, 0, 0);
        ink.clearRect(0, 0, size, size);
        ink.setTransform(1, 0, 0, 1, size / 2, size / 2);
        ink.lineJoin = "round";
        ink.lineCap = "round";
        const disc = () => {
            ink.moveTo(r, 0);
            ink.arc(0, 0, r, 0, Math.PI * 2);
        };
        ink.beginPath();
        disc();
        ink.fillStyle = paint.paper;
        ink.fill();

        ink.beginPath();
        traceLines(ink, world.grid, axes, r);
        ink.lineWidth = density;
        ink.strokeStyle = paint.grid;
        ink.stroke();

        ink.beginPath();
        if (traceLand(ink, world, axes, r)) disc();
        ink.fillStyle = paint.land;
        ink.fill("evenodd");

        ink.beginPath();
        traceLines(ink, world.coasts, axes, r);
        ink.lineWidth = 1.5 * density;
        ink.strokeStyle = paint.line;
        ink.stroke();

        const [x, y, depth] = project(axes, home);
        if (depth > 0) {
            const dab = (size: number) => {
                ink.beginPath();
                ink.arc(x * r, -y * r, size * density, 0, Math.PI * 2);
            };
            dab(MARK_RING);
            ink.fillStyle = paint.paper;
            ink.fill();
            ink.stroke();
            dab(MARK);
            ink.fillStyle = paint.line;
            ink.fill();
        }

        if (trail.length > 1) {
            ink.beginPath();
            traceLines(ink, [{ points: Float32Array.from(trail.flat()) }], axes, r);
            ink.lineWidth = line;
            ink.setLineDash([0.1 * density, 7 * density]);
            ink.stroke();
            ink.setLineDash([]);
        }

        ink.beginPath();
        disc();
        ink.lineWidth = line;
        ink.stroke();
    };

    const resize = new ResizeObserver(() => {
        const side = canvas.clientWidth;
        if (!side) return;
        radius = side / 2;
        canvas.width = canvas.height = Math.round(side * Math.min(2, window.devicePixelRatio || 1));
        dirty = true;
        wake();
    });

    // --- El muñeco ---

    /** Aún no ha llegado a casa por primera vez: el mundo le espera quieto. */
    let arriving = !still;
    let at: Vector = still ? home : toVector(departures[Math.floor(Math.random() * departures.length)]!);
    /** A dónde va, y si es porque se lo han señalado. */
    let goal: Vector = at;
    let sent = false;
    /** Ha salido ya de donde empezaba. */
    let off = still;
    let since = performance.now();
    let gone = 0;
    let facing = 1;
    let hopped = -HOP_MS;

    const place = (now: number) => {
        const [x, y, depth] = project(axes, at);
        const running = dot(at, goal) < 0.999999;
        const jump = (now - hopped) / HOP_MS;
        const jumping = jump >= 0 && jump < 1;
        const lift = jumping ? HOP * 4 * jump * (1 - jump) : 0;
        walker.style.setProperty("--x", (x / 2 + 0.5).toFixed(4));
        walker.style.setProperty("--y", (0.5 - y / 2).toFixed(4));
        walker.style.setProperty("--lean", `${leanAt(x, y).toFixed(1)}deg`);
        walker.toggleAttribute("data-behind", depth < 0);
        figure.setAttribute("transform", `translate(0 ${-lift.toFixed(1)}) scale(${facing} 1)`);
        const pose = jumping
            ? poses.up
            : running
              ? poses.run[Math.floor(gone / STRIDE) % poses.run.length]!
              : sent || !arriving
                ? poses.wave
                : poses.idle;
        if (figure.getAttribute("d") !== pose) figure.setAttribute("d", pose);
        return jumping;
    };

    let told = "";
    const tell = () => {
        if (!caption) return;
        const here = toView(at);
        const back = Math.hypot(homeAt.lat - here.lat, (homeAt.lon - here.lon) * 0.75) < 0.4;
        const code = back ? "" : countryAt(world, here);
        const text = back
            ? [homeAt.city, coords(homeAt.lat, homeAt.lon)]
            : [code ? names.of(code)! : caption.dataset.sea!, coords(here.lat, here.lon)];
        if (text.join() === told) return;
        told = text.join();
        [...caption.children].forEach((line, i) => (line.textContent = text[i]!));
    };

    /** Un paso hacia donde va, por el camino más corto. Devuelve si aún no ha llegado. */
    const walk = (seconds: number): boolean => {
        const left = Math.acos(Math.max(-1, Math.min(1, dot(at, goal))));
        if (left < 0.0015) {
            at = goal;
            return false;
        }
        const pace = arriving && !sent ? ARRIVAL : Math.min(FASTEST, Math.max(SPEED / radius, left * HURRY));
        const move = Math.min(left, pace * seconds);
        const before = project(axes, at);
        // Lo que falta, repartido entre donde está y donde va. En la otra punta del
        // mundo cualquier camino vale: por el norte.
        const [a, b] = [Math.sin(left - move) / Math.sin(left), Math.sin(move) / Math.sin(left)];
        let next = at.map((value, i) => a * value + b * goal[i]!) as Vector;
        if (left > 3.13) next = [at[0], at[1], at[2] + move] as Vector;
        const size = Math.hypot(...next);
        at = next.map((value) => value / size) as Vector;
        const [x] = project(axes, at);
        if (Math.abs(x - before[0]) * radius > 0.25) facing = Math.sign(x - before[0]);
        gone += Math.min(move * radius, LEGS * seconds);
        if (!trail.length || dot(trail.at(-1)!, at) < Math.cos(TRAIL_STEP)) trail.push(at);
        while (trail.length * TRAIL_STEP > TRAIL) trail.shift();
        return true;
    };

    // --- El mundo gira ---

    let grab: { id: number; x: number; y: number; from: [number, number]; touch: boolean; moved: boolean } | null = null;
    let pointer: { x: number; y: number } | null = null;
    let glide = { lat: 0, lon: 0 };
    let ask: View | null = null;
    let looked = -HOMESICK_MS;
    /** Cuándo se movió por última vez el puntero que arrastra. */
    let moment = 0;

    const look = (lat: number, lon: number) => {
        view = { lat: clampLat(lat), lon: turn(0, lon) };
        axes = axesOf(view);
        dirty = true;
    };

    /** Devuelve si el mundo sigue moviéndose. */
    const spin = (seconds: number, now: number): boolean => {
        if (grab) return false;
        if (Math.hypot(glide.lat, glide.lon) > 0.6) {
            look(view.lat + glide.lat * seconds, view.lon + glide.lon * seconds);
            const left = Math.exp(-GLIDE * seconds);
            glide = { lat: glide.lat * left, lon: glide.lon * left };
            return true;
        }
        // Sin nadie al mando, la vista acompaña al muñeco.
        let to = ask;
        if (!to) {
            if (arriving || sent || pointer || now - looked < HOMESICK_MS) return false;
            const here = toView(at);
            const north = HOME_VIEW.lat / homeAt.lat;
            to = { lat: clampLat(here.lat * north), lon: here.lon };
        }
        const away = { lat: to.lat - view.lat, lon: turn(view.lon, to.lon) };
        if (Math.hypot(away.lat, away.lon) < (ask ? 0.2 : 0.4)) {
            ask = null;
            return false;
        }
        const part = 1 - Math.exp(-(ask ? 7 : 2.4) * seconds);
        look(view.lat + away.lat * part, view.lon + away.lon * part);
        return true;
    };

    // --- El reloj ---

    let frame = 0;
    let last = 0;
    let timer = 0;
    let onScreen = false;

    const tick = (time: number) => {
        frame = 0;
        // El primer fotograma lleva la hora en que empezó, que puede ser antes de `wake`.
        const now = Math.max(time, last);
        const seconds = Math.min(0.05, (now - last) / 1000);
        last = now;
        const turning = spin(seconds, now);
        // El sitio señalado es el que hay bajo el cursor, también si el mundo gira debajo.
        if (pointer) goal = unproject(axes, pointer.x, pointer.y);
        let going = false;
        if (still) at = goal;
        else going = walk(seconds);
        if (going) since = now;
        else if (off && arriving) {
            arriving = false;
            if (!sent) hopped = now;
        }
        if (!going && trail.length) trail.splice(0, Math.ceil((TRAIL_FADE / TRAIL_STEP) * seconds));
        if (going || trail.length) dirty = true;
        const jumping = place(now);
        tell();
        if (dirty) draw();
        if (onScreen && (going || turning || jumping || trail.length || grab)) frame = requestAnimationFrame(tick);
        else rest(now);
    };
    const wake = () => {
        window.clearTimeout(timer);
        if (frame || signal.aborted || !onScreen) return;
        last = performance.now();
        frame = requestAnimationFrame(tick);
    };
    /** Quieto: si le han mandado lejos o han girado el mundo, a la espera de volver a casa. */
    const rest = (now: number) => {
        window.clearTimeout(timer);
        if (still || !onScreen || pointer || !off || !(sent || looked > 0)) return;
        timer = window.setTimeout(() => {
            sent = false;
            looked = -HOMESICK_MS;
            goal = home;
            wake();
        }, Math.max(60, Math.max(since, looked) + HOMESICK_MS - now));
    };

    // --- Señalar y arrastrar ---

    /** Dónde del disco está el puntero (de -1 a 1), o nada si está fuera. */
    const spot = ({ clientX, clientY }: PointerEvent) => {
        const { left, top, width } = canvas.getBoundingClientRect();
        const [x, y] = [((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / width) * 2];
        return Math.hypot(x, y) <= 1 ? { x, y } : null;
    };
    const send = (to: Vector) => {
        goal = to;
        sent = true;
        since = performance.now();
        wake();
    };
    const release = () => {
        if (!pointer) return;
        pointer = null;
        since = looked = performance.now();
        wake();
    };

    stage.addEventListener("pointermove", (event) => {
        const over = spot(event);
        stage.toggleAttribute("data-over", over !== null);
        if (grab?.id === event.pointerId) {
            const [dx, dy] = [event.clientX - grab.x, event.clientY - grab.y];
            if (!grab.moved && Math.hypot(event.clientX - grab.from[0], event.clientY - grab.from[1]) < TAP) return;
            const degrees = 180 / Math.PI / radius;
            const step = { lat: dy * degrees, lon: (-dx * degrees) / Math.max(0.35, Math.cos((view.lat * Math.PI) / 180)) };
            // Lo que se movía al soltar, suavizado: es la inercia.
            const elapsed = Math.max(0.008, (event.timeStamp - moment) / 1000);
            moment = event.timeStamp;
            glide = { lat: glide.lat * 0.6 + (step.lat / elapsed) * 0.4, lon: glide.lon * 0.6 + (step.lon / elapsed) * 0.4 };
            grab = { ...grab, x: event.clientX, y: event.clientY, moved: true };
            look(view.lat + step.lat, view.lon + step.lon);
            looked = event.timeStamp;
            wake();
        }
        if (event.pointerType !== "mouse" || still) return;
        if (over) {
            pointer = over;
            sent = true;
            wake();
        } else if (!grab) release();
    }, { signal });

    stage.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !spot(event)) return;
        const { clientX: x, clientY: y, pointerId: id } = event;
        grab = { id, x, y, from: [x, y], touch: event.pointerType !== "mouse", moved: false };
        moment = event.timeStamp;
        glide = { lat: 0, lon: 0 };
        ask = null;
        stage.setPointerCapture(id);
        stage.setAttribute("data-grabbed", "");
    }, { signal });

    const drop = (event: PointerEvent) => {
        if (grab?.id !== event.pointerId) return;
        const { moved, touch } = grab;
        grab = null;
        stage.removeAttribute("data-grabbed");
        // Se queda quieto un momento antes de soltar: no hay inercia.
        if (event.timeStamp - moment > 90 || still) glide = { lat: 0, lon: 0 };
        const over = spot(event);
        if (event.type === "pointercancel") glide = { lat: 0, lon: 0 };
        else if (!moved && over) send(unproject(axes, over.x, over.y));
        else if (touch || still) stay();
        if (!over) release();
        wake();
    };
    stage.addEventListener("pointerup", drop, { signal });
    stage.addEventListener("pointercancel", drop, { signal });
    stage.addEventListener("pointerleave", () => !grab && release(), { signal });

    /** Tras girar el mundo sin señalar nada: si se ha quedado por detrás, da la vuelta. */
    const stay = () => {
        looked = performance.now();
        if (project(axes, at)[2] < 0.25) send(unproject(axes, 0, 0.2));
    };

    const ARROWS: Record<string, View> = {
        ArrowLeft: { lat: 0, lon: -ARROW },
        ArrowRight: { lat: 0, lon: ARROW },
        ArrowUp: { lat: ARROW, lon: 0 },
        ArrowDown: { lat: -ARROW, lon: 0 },
    };
    stage.addEventListener("keydown", (event) => {
        const by = ARROWS[event.key];
        if (!by || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        const from = ask ?? view;
        ask = { lat: clampLat(from.lat + by.lat), lon: from.lon + by.lon };
        if (still) look(ask.lat, ask.lon);
        looked = performance.now();
        send(toVector({ ...ask, lat: clampLat(ask.lat + 10) }));
    }, { signal });

    // --- Arranque ---

    const theme = new MutationObserver(colors);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    resize.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => {
        onScreen = entry?.isIntersecting ?? false;
        if (onScreen) wake();
    });
    seen.observe(stage);
    since = performance.now();
    colors();
    // Colocado antes de enseñarlo: en el HTML está ya en casa.
    place(since);
    tell();
    stage.setAttribute("data-live", "");

    return {
        arrive() {
            if (off) return;
            off = true;
            if (!sent) goal = home;
            wake();
        },
        cheer() {
            if (still) return;
            hopped = performance.now();
            wake();
        },
        destroy() {
            theme.disconnect();
            resize.disconnect();
            seen.disconnect();
            cancelAnimationFrame(frame);
            window.clearTimeout(timer);
            stage.removeAttribute("data-live");
        },
    };
}
