import { track } from "./analytics";
import { gateOpened } from "./gate";
import { loadSoundPreference, playKeySound, setSoundEnabled, soundEnabled } from "./key-sound";
import { box, drawKey, drawPlate, layOut, paintOrder, stand, TRAVEL, type Spot, type View } from "./keyboard";
import { prefersReducedMotion } from "./reduced-motion";

/**
 * Stack: el muñeco va por el teclado, de tecla en tecla.
 *
 * A su aire anda de una a otra; si se señala una —con el ratón, tocándola, con el
 * foco o pulsando su letra—, va a ella a saltos por las que haya en medio, y cada
 * una se hunde al pisarla. El dibujo ya viene en el HTML (`Stack.astro`) y las
 * cuentas son de `keyboard.ts`; aquí se vuelve a trazar sólo lo que se mueve, y
 * sólo mientras se mueve. Arrastrando se gira; con doble clic vuelve a su sitio.
 */

type Poses = typeof import("@/assets/contents/poses.json");

/** El muelle de las teclas: bajo de `DAMPING`, rebotan al soltarlas. */
const STIFFNESS = 260;
const DAMPING = 15;
/** Un salto a la tecla de al lado: lo que dura y lo que sube, en teclas de cien. */
const HOP_MS = 250;
const HOP_HEIGHT = 44;
/** Más largo que esto entre centros ya no es la de al lado. */
const REACH = 150;
/** Agachado antes del primero y al caer del último. */
const CROUCH_MS = 90;
/** Lo que se para en cada sitio cuando va a su aire. */
const REST_MS = 2300;
/** Lo que espera donde se le ha llamado con un toque o con una letra. */
const CALLED_MS = 5000;

const DRAG_SPEED = 0.005;
/** Lo que hay que alejarse para que sea un giro y no un clic: con el ratón, y con el dedo, que tiembla. */
const DRAG_THRESHOLD = 5;
const TOUCH_THRESHOLD = 12;
/** Topes: más girado, las teclas se taparían unas a otras. */
const YAW_MAX = 0.75;
const PITCH_RANGE = [0.45, 1.25] as const;
const SPIN_DECAY = 5;

interface Key {
    spot: Spot;
    name: string;
    group: string;
    letter: string | undefined;
    drawing: SVGElement;
    button: HTMLButtonElement;
    sunk: number;
    speed: number;
    /** El dedo o el botón del ratón, encima. */
    held: boolean;
}

let teardown: (() => void) | null = null;

export function initStack(): void {
    destroyStack();
    const section = document.querySelector<HTMLElement>("[data-stack]");
    if (!section) return;
    const shapes = [...section.querySelectorAll<SVGSVGElement>("[data-board]")];
    const buttons = [...section.querySelectorAll<HTMLButtonElement>("[data-press]")];
    if (shapes.length === 0 || buttons.length === 0) return;

    const still = prefersReducedMotion();
    const abort = new AbortController();
    const { signal } = abort;

    // --- El dibujo: el que se ve de los dos ---

    let svg = shapes[0]!;
    let board = layOut(buttons.length, 1);
    let keys: Key[] = [];
    let home: View = { yaw: 0, pitch: 1 };
    let view: View = home;
    let scale = 1;
    const part = <T extends Element = SVGElement>(name: string) => svg.querySelector<T>(`[data-${name}]`)!;

    const trace = (drawing: SVGElement, spot: Spot, sunk: number) => {
        const { body, top, face } = drawKey(spot, sunk, view);
        drawing.children[0]!.setAttribute("d", body);
        drawing.children[1]!.setAttribute("d", top);
        drawing.children[2]!.setAttribute("transform", face);
    };
    /** Girado abulta más: la caja se agranda lo justo para que siga cabiendo. */
    const fit = () => {
        const [, , w, h] = box(board, home, 100 * scale);
        const [x, y, width, height] = box(board, view, 100 * scale);
        const [wide, tall] = [Math.max(w, width), Math.max(h, height)];
        svg.setAttribute("viewBox", [x - (wide - width) / 2, y - (tall - height) / 2, wide, tall].map((n) => n.toFixed(1)).join(" "));
    };
    const traceAll = () => {
        fit();
        const plate = drawPlate(board, view);
        part("plate").children[0]!.setAttribute("d", plate.body);
        part("plate").children[1]!.setAttribute("d", plate.top);
        trace(part("sound"), board.sound, 0);
        trace(part("space"), board.space, 0);
        for (const key of keys) trace(key.drawing, key.spot, key.sunk);
        paintFigure();
    };
    /** Al pasar el giro de un lado al otro cambia quién tapa a quién. */
    const restack = () => part("keys").append(...paintOrder(board, view).map((index) => keys[index]!.drawing));

    // --- El muñeco ---

    let poses: Poses | null = null;
    let at = Number(section.querySelector<HTMLElement>("[data-key][data-lit]")?.dataset.key ?? 0);
    let hop: { from: number; to: number; start: number } | null = null;
    /** Por dónde va: las teclas que le quedan. */
    let path: number[] = [];
    let crouch = 0;
    let facing = 1;
    let steps = 0;
    let now = 0;

    const paintFigure = () => {
        const figure = part("figure");
        const pose = figure.firstElementChild!;
        let [x, y] = stand(keys[at]!.spot, keys[at]!.sunk, 0, view);
        let shape = pointed === at ? poses?.wave : poses?.idle;
        if (hop) {
            const t = Math.min(1, (now - hop.start) / HOP_MS);
            const [from, to] = [keys[hop.from]!, keys[hop.to]!];
            const mix = (a: number, b: number) => a + (b - a) * t;
            [x, y] = stand(
                { x: mix(from.spot.x, to.spot.x), z: mix(from.spot.z, to.spot.z) },
                mix(from.sunk, to.sunk),
                HOP_HEIGHT * 4 * t * (1 - t),
                view,
            );
            // De un tirón va corriendo; el último salto, con los brazos arriba.
            shape = path.length > 0 ? poses?.run[(steps * 3 + Math.floor(t * 4)) % poses.run.length] : poses?.up;
        } else if (crouch > now) {
            shape = poses?.crouch;
        }
        figure.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${facing * scale} ${scale})`);
        if (shape && pose.getAttribute("d") !== shape) pose.setAttribute("d", shape);
    };

    /** El camino más corto de una tecla a otra, saltando a las de al lado. */
    const route = (from: number, to: number): number[] => {
        const came = new Map<number, number>([[from, from]]);
        const queue = [from];
        for (let current = queue.shift(); current !== undefined && current !== to; current = queue.shift()) {
            const { x, z } = keys[current]!.spot;
            keys.forEach(({ spot }, index) => {
                if (came.has(index) || Math.hypot(spot.x - x, spot.z - z) > REACH) return;
                came.set(index, current!);
                queue.push(index);
            });
        }
        const steps: number[] = [];
        for (let step = to; step !== from; step = came.get(step)!) steps.unshift(step);
        return steps;
    };

    const leap = () => {
        const to = path.shift();
        if (to === undefined) return;
        const across = stand(keys[to]!.spot, 0, 0, view)[0] - stand(keys[at]!.spot, 0, 0, view)[0];
        if (Math.abs(across) > 1) facing = Math.sign(across);
        hop = { from: at, to, start: now };
        steps += 1;
        light();
    };

    const land = () => {
        at = hop!.to;
        hop = null;
        keys[at]!.speed += 260;
        playKeySound(at);
        light();
        if (path.length > 0) leap();
        else {
            crouch = now + CROUCH_MS;
            rest();
        }
    };

    const go = (to: number) => {
        window.clearTimeout(timer);
        if (still || !poses) {
            // Sin moverse: aparece en ella.
            at = to;
            for (const [index, key] of keys.entries()) key.sunk = index === at ? TRAVEL : 0;
            light();
            traceAll();
            return;
        }
        const from = hop ? hop.to : at;
        path = route(from, to);
        if (!hop && path.length === 0) rest();
        else if (!hop && crouch <= now) crouch = performance.now() + CROUCH_MS;
        wake();
    };

    // --- A su aire ---

    let timer = 0;
    let pointed = -1;
    const rest = () => {
        window.clearTimeout(timer);
        if (!still && pointed < 0) timer = window.setTimeout(wander, REST_MS);
    };
    const wander = () => {
        if (signal.aborted || pointed >= 0 || !poses) return;
        if (document.hidden || document.querySelector("dialog[open]") || dragging) return rest();
        const near = keys.map((_, index) => index).filter((index) => index !== at && route(at, index).length <= 3);
        go(near[Math.floor(Math.random() * near.length)] ?? at);
    };

    // --- Lo que está encendido ---

    const groups = [...section.querySelectorAll<HTMLElement>("[data-group-button]")];
    let shown = "";
    const light = () => {
        keys.forEach((key, index) => {
            key.drawing.toggleAttribute("data-lit", index === pointed || key.group === shown || (index === at && !hop));
        });
        const { name, group } = keys[pointed >= 0 ? pointed : at]!;
        const label = part("name");
        if (label.textContent !== name) label.textContent = name;
        for (const button of groups) button.toggleAttribute("data-on", button.dataset.groupButton === group);
    };

    const point = (index: number) => {
        if (index === pointed) return;
        pointed = index;
        light();
        go(index);
    };
    const leave = (index = pointed) => {
        if (index !== pointed) return;
        pointed = -1;
        light();
        wake();
        rest();
    };
    let used = false;
    /** Llamado con un toque o con una letra: no hay cursor que se vaya. */
    const call = (index: number) => {
        point(index);
        section.querySelector("[data-said]")!.textContent = keys[index]!.name;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => leave(index), CALLED_MS);
        if (used) return;
        // Sólo la primera: interesa cuánta gente toca el teclado, no cuántas teclas.
        used = true;
        track("stack_scene_interact", { technology: keys[index]!.name });
    };

    // --- Fotogramas ---

    let frame = 0;
    let last = 0;
    let spin = { yaw: 0, pitch: 0 };
    let returning = false;
    let dragging = false;

    const wake = () => {
        if (frame || signal.aborted) return;
        last = performance.now();
        frame = requestAnimationFrame(tick);
    };
    const turn = (yaw: number, pitch: number) => {
        const side = view.yaw < 0;
        view = {
            yaw: Math.min(YAW_MAX, Math.max(-YAW_MAX, yaw)),
            pitch: Math.min(PITCH_RANGE[1], Math.max(PITCH_RANGE[0], pitch)),
        };
        if (view.yaw < 0 !== side) restack();
    };
    const tick = (time: number) => {
        frame = 0;
        const seconds = Math.min(1 / 30, (time - last) / 1000);
        last = now = time;

        let turned = dragging;
        if (!dragging && returning) {
            const pull = 1 - 0.0005 ** seconds;
            turn(view.yaw + (home.yaw - view.yaw) * pull, view.pitch + (home.pitch - view.pitch) * pull);
            returning = Math.hypot(home.yaw - view.yaw, home.pitch - view.pitch) > 0.002;
            turned = true;
        } else if (!dragging && Math.hypot(spin.yaw, spin.pitch) > 0.02) {
            turn(view.yaw + spin.yaw * seconds, view.pitch + spin.pitch * seconds);
            const decay = Math.exp(-SPIN_DECAY * seconds);
            spin = { yaw: spin.yaw * decay, pitch: spin.pitch * decay };
            turned = true;
        }

        let moving = turned;
        keys.forEach((key, index) => {
            const goal = key.held || (index === at && !hop) ? TRAVEL : 0;
            if (Math.abs(key.sunk - goal) < 0.05 && Math.abs(key.speed) < 1) {
                if (key.sunk === goal) return;
                [key.sunk, key.speed] = [goal, 0];
            } else {
                key.speed += (-STIFFNESS * (key.sunk - goal) - DAMPING * key.speed) * seconds;
                // Por abajo hace tope en la placa.
                key.sunk = Math.min(TRAVEL + 6, key.sunk + key.speed * seconds);
                moving = true;
            }
            if (!turned) trace(key.drawing, key.spot, key.sunk);
        });

        if (hop && now - hop.start >= HOP_MS) land();
        else if (!hop && path.length > 0 && now >= crouch) leap();
        if (turned) traceAll();
        else paintFigure();

        if (moving || hop || path.length > 0 || crouch > now) frame = requestAnimationFrame(tick);
    };

    // --- El que toca según la pantalla ---

    const choose = () => {
        const next = shapes.find((shape) => getComputedStyle(shape).display !== "none");
        if (!next || (next === svg && keys.length > 0)) return;
        svg = next;
        const { yaw, pitch, columns } = svg.dataset;
        board = layOut(buttons.length, Number(columns));
        home = view = { yaw: Number(yaw), pitch: Number(pitch) };
        scale = Number(svg.dataset.scale);
        [hop, path, spin, returning] = [null, [], { yaw: 0, pitch: 0 }, false];
        keys = buttons.map((button, index) => ({
            spot: board.keys[index]!,
            name: button.textContent!.trim(),
            group: button.dataset.group!,
            letter: button.dataset.letter,
            drawing: svg.querySelector<SVGElement>(`[data-key="${index}"]`)!,
            button,
            sunk: index === at ? TRAVEL : 0,
            speed: 0,
            held: false,
        }));
        light();
        restack();
        traceAll();
        // Si el cambio lo pilla en el aire, vuelve a la suya y sigue desde ahí.
        if (!poses) return;
        if (pointed >= 0) go(pointed);
        else rest();
    };

    // --- Señalar, tocar y girar ---

    const keyAt = (event: Event) => {
        const key = (event.target as Element).closest<SVGElement>("[data-key]");
        return key ? Number(key.dataset.key) : -1;
    };
    let start = { x: 0, y: 0 };
    let from = start;
    /** Lo más que se ha alejado de donde empezó, y desde cuánto es un giro. */
    let moved = 0;
    let slack = DRAG_THRESHOLD;
    const release = () => {
        for (const key of keys) key.held = false;
        wake();
    };

    for (const shape of shapes) {
        shape.addEventListener(
            "pointerdown",
            (event) => {
                if (event.button !== 0) return;
                start = from = { x: event.clientX, y: event.clientY };
                moved = 0;
                slack = event.pointerType === "mouse" ? DRAG_THRESHOLD : TOUCH_THRESHOLD;
                pressing = event.pointerId;
                const index = keyAt(event);
                if (index >= 0 && !still) {
                    keys[index]!.held = true;
                    wake();
                }
            },
            { signal },
        );
        shape.addEventListener(
            "pointermove",
            (event) => {
                if (pressing !== event.pointerId) {
                    if (event.pointerType !== "mouse") return;
                    const index = keyAt(event);
                    if (index >= 0) point(index);
                    else leave();
                    return;
                }
                const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
                from = { x: event.clientX, y: event.clientY };
                moved = Math.max(moved, Math.hypot(event.clientX - start.x, event.clientY - start.y));
                if (moved < slack) return;
                if (!dragging) {
                    dragging = true;
                    shape.setPointerCapture(event.pointerId);
                    shape.style.cursor = "grabbing";
                    release();
                    leave();
                }
                returning = false;
                // Con el dedo sólo se gira de lado: de arriba abajo es el scroll.
                const lift = event.pointerType === "mouse" ? dy : 0;
                turn(view.yaw + dx * DRAG_SPEED, view.pitch + lift * DRAG_SPEED);
                spin = still ? spin : { yaw: dx * DRAG_SPEED * 14, pitch: lift * DRAG_SPEED * 14 };
                wake();
            },
            { signal },
        );
        shape.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && !dragging && leave(), { signal });
        shape.addEventListener(
            "click",
            (event) => {
                if (moved >= slack) return;
                if ((event.target as Element).closest("[data-sound]")) return toggleSound();
                const index = keyAt(event);
                if (index < 0) return;
                playKeySound(index);
                call(index);
            },
            { signal },
        );
        shape.addEventListener("dblclick", (event) => (event.target as Element).closest(".key") || ((returning = true), wake()), { signal });
    }
    let pressing = -1;
    const drop = () => {
        if (pressing < 0) return;
        pressing = -1;
        svg.style.cursor = "";
        dragging = false;
        release();
    };
    window.addEventListener("pointerup", drop, { signal });
    window.addEventListener("pointercancel", drop, { signal });

    // --- Los botones: tabulador, flechas y lector de pantalla ---

    const stop = (index: number) => {
        const next = (index + buttons.length) % buttons.length;
        buttons.forEach((button, i) => (button.tabIndex = i === next ? 0 : -1));
        buttons[next]!.focus();
    };
    const ARROWS: Record<string, (index: number) => number> = {
        ArrowRight: (index) => index + 1,
        ArrowLeft: (index) => index - 1,
        ArrowDown: (index) => below(index, 1),
        ArrowUp: (index) => below(index, -1),
        Home: () => 0,
        End: () => buttons.length - 1,
    };
    /** La más cercana de la fila de abajo, o de la de arriba. */
    const below = (index: number, side: number) => {
        const { x, z } = keys[index]!.spot;
        const row = keys.map(({ spot }, i) => ({ i, away: Math.abs(spot.x - x), dz: (spot.z - z) * side })).filter(({ dz }) => dz > 50 && dz < 150);
        return row.sort((a, b) => a.away - b.away)[0]?.i ?? index;
    };
    buttons.forEach((button, index) => {
        button.addEventListener("focus", () => point(index), { signal });
        button.addEventListener("blur", () => leave(index), { signal });
        button.addEventListener("click", () => call(index), { signal });
        button.addEventListener(
            "keydown",
            (event) => {
                const move = ARROWS[event.key];
                if (!move) return;
                event.preventDefault();
                stop(move(index));
            },
            { signal },
        );
    });

    // Con la letra de cada una: mientras se está aquí, las letras son del teclado y
    // no de los atajos de la página (`shortcuts.ts`).
    window.addEventListener(
        "keydown",
        (event) => {
            if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || document.querySelector("dialog[open]")) return;
            const index = keys.findIndex(({ letter }) => letter === event.key.toLowerCase());
            if (index < 0 || !document.body.hasAttribute("data-scene-keyboard")) return;
            event.preventDefault();
            call(index);
        },
        { signal },
    );

    // --- Los grupos: encienden las suyas y abren la lista por ellos ---

    for (const button of groups) {
        const { groupButton: group } = button.dataset;
        const show = (on: boolean) => {
            if (!on && shown !== group) return;
            shown = on ? group! : "";
            light();
        };
        button.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && show(true), { signal });
        button.addEventListener("pointerleave", () => show(false), { signal });
        button.addEventListener("focus", () => button.matches(":focus-visible") && show(true), { signal });
        button.addEventListener("blur", () => show(false), { signal });
        // `sheets.ts` abre la ventana en este mismo clic; cuando le toca, ya está.
        button.addEventListener(
            "click",
            () => requestAnimationFrame(() => section.querySelector(`[data-group-list="${group}"]`)?.scrollIntoView({ block: "nearest" })),
            { signal },
        );
    }

    // --- El sonido ---

    const speaker = section.querySelector<HTMLButtonElement>("[data-sound-button]");
    const showSound = () => {
        speaker?.setAttribute("aria-pressed", String(soundEnabled()));
        speaker?.setAttribute("aria-label", (soundEnabled() ? speaker.dataset.labelMute : speaker.dataset.labelUnmute) ?? "");
    };
    const toggleSound = () => {
        setSoundEnabled(!soundEnabled());
        showSound();
        playKeySound(0);
    };
    speaker?.addEventListener("click", toggleSound, { signal });
    loadSoundPreference();
    showSound();

    // --- Arranque ---

    choose();
    const resize = new ResizeObserver(choose);
    resize.observe(section);

    void gateOpened().then(async () => {
        if (signal.aborted) return;
        document.body.setAttribute("data-scene-keyboard", "");
        track("stack_scene", { scene_status: still ? "skipped_environment" : "ready" });
        if (still) return;
        const file = await import("@/assets/contents/poses.json");
        if (signal.aborted) return;
        poses = file.default as unknown as Poses;
        if (pointed >= 0) go(pointed);
        else rest();
    });

    teardown = () => {
        abort.abort();
        resize.disconnect();
        cancelAnimationFrame(frame);
        window.clearTimeout(timer);
        document.body.removeAttribute("data-scene-keyboard");
    };
}

export function destroyStack(): void {
    teardown?.();
    teardown = null;
}
