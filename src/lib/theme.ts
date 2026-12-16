import { prefersReducedMotion } from "./reduced-motion";

/**
 * Tema claro / oscuro.
 *
 * La web nace oscura y el claro es opcional: sin elección guardada se queda en
 * oscuro, que es como está pensada. El estado vive en `data-theme` de `<html>`
 * y en `localStorage`; los tokens de `tokens.css` hacen el resto.
 *
 * Hay tres piezas:
 * - El guion inline de `BaseHead.astro` pone el atributo antes del primer
 *   pintado (si no, cada carga parpadearía en negro) y lo pasa de una página a
 *   la siguiente en los cambios del ClientRouter, que copia los atributos de
 *   `<html>` del documento nuevo y lo perdería.
 * - Este módulo: el interruptor y el cambio en sí.
 * - Quien pinta en canvas con colores del tema (la cortina, las junturas) los
 *   lee de los tokens en el momento de pintar, así que no necesita avisos.
 *
 * El cambio no es un corte. En el interruptor hay un eclipse: la sombra cruza
 * el astro, lo tapa entero y se enciende la corona. Justo en ese momento —la
 * totalidad— el tema nuevo se abre en un círculo desde el interruptor, con la
 * API de View Transitions. Sin esa API, el tema cambia de golpe en la
 * totalidad; con movimiento reducido, de golpe y sin eclipse.
 *
 * El interruptor no es sólo un clic: el bloque acompaña al ratón. Al pasar por
 * encima se inclina un poco hacia el puntero, y se puede coger y arrastrar de
 * un lado a otro —con el dedo también—: el eclipse avanza con él. Soltado más
 * allá de la mitad, cambia el tema; antes, vuelve a su sitio.
 */

export type Theme = "light" | "dark";

/** La misma clave que lee el guion inline de `BaseHead.astro`. */
const STORAGE_KEY = "theme";

/**
 * El fondo de cada tema, para la barra del navegador en el móvil. La
 * bienvenida va sobre blanco liso, no sobre el gris claro de la web: mientras
 * está delante, la barra va con ella (mismos valores que el guion inline de
 * `BaseHead.astro`).
 */
const CHROME: Record<Theme, string> = { dark: "#000000", light: "#f2f2f2" };
const GATE_CHROME: Record<Theme, string> = { dark: "#000000", light: "#ffffff" };

/** Pone la barra del navegador del color de lo que hay detrás. */
export function paintChrome(theme: Theme = currentTheme()): void {
    const gated = document.documentElement.hasAttribute("data-gate");
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", (gated ? GATE_CHROME : CHROME)[theme]);
}

/** Lo que dura el eclipse del interruptor (`ec.css`) y cuándo es la totalidad. */
const ECLIPSE_MS = 820;
const TOTALITY_MS = 360;
/** Lo que hay que mover el puntero para que un clic pase a ser un arrastre. */
const DRAG_THRESHOLD = 4;
/** Cuánto se inclina el bloque hacia el puntero, en fracción del recorrido. */
const LEAN = 0.12;

let installed = false;
let switching = false;

export function currentTheme(): Theme {
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

/** Pone el tema sin animación: atributo, almacenamiento y barra del navegador. */
export function applyTheme(theme: Theme): void {
    document.documentElement.dataset.theme = theme;
    paintChrome(theme);
    try {
        localStorage.setItem(STORAGE_KEY, theme);
    } catch {
        // Sin almacenamiento el tema dura lo que la pestaña.
    }
    syncSwitches(theme);
}

/**
 * Todos los interruptores de la página dicen lo mismo: puede haber más de uno.
 * `data-ready` les deja animarse a partir de aquí: el primer ajuste al cargar
 * no debe verse como un cambio.
 */
function syncSwitches(theme: Theme = currentTheme()): void {
    for (const button of document.querySelectorAll<HTMLElement>("[data-theme-switch]")) {
        button.setAttribute("aria-checked", String(theme === "light"));
    }
    requestAnimationFrame(() => {
        for (const host of document.querySelectorAll("ec-theme-switch")) host.setAttribute("data-ready", "");
    });
}

const hosts = () => [...document.querySelectorAll<HTMLElement>("ec-theme-switch")];
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const direction = (next: Theme) => (next === "light" ? "to-light" : "to-dark");

/**
 * Posición del bloque mientras el puntero lo lleva: 0 a la izquierda (el sol),
 * 1 a la derecha (la luna). Sin valor, el bloque va a donde diga el tema.
 */
function setPosition(host: HTMLElement, position: number | null): void {
    if (position === null) host.style.removeProperty("--ec-ts-p");
    else host.style.setProperty("--ec-ts-p", position.toFixed(4));
}

let animTimer: number | undefined;

/** Quita `data-anim` (y con él las animaciones del eclipse) pasado `ms`. */
function clearEclipseAfter(ms: number, targets: HTMLElement[]): void {
    window.clearTimeout(animTimer);
    animTimer = window.setTimeout(() => {
        for (const host of targets) {
            host.removeAttribute("data-anim");
            host.removeAttribute("data-settle");
        }
    }, ms + 120);
}

/** El eclipse en todos los interruptores: `data-anim` lo lanza en `ec.css`. */
function eclipse(next: Theme): void {
    const targets = hosts();
    for (const host of targets) host.removeAttribute("data-anim");
    // Un fotograma sin el atributo para que la animación vuelva a empezar si
    // se cambia otra vez antes de que acabe.
    requestAnimationFrame(() => {
        for (const host of targets) host.setAttribute("data-anim", direction(next));
    });
    clearEclipseAfter(ECLIPSE_MS, targets);
}

/**
 * Pone el tema nuevo cuando el eclipse llega a la totalidad (dentro de
 * `delay` ms): primero el eclipse, luego la luz —o la noche— que se extiende
 * por la página en un círculo desde el interruptor.
 */
async function reveal(next: Theme, origin: Element, delay: number): Promise<void> {
    const root = document.documentElement;
    const host = origin.closest<HTMLElement>("ec-theme-switch");
    try {
        if (delay > 0) await wait(delay);
        if (!document.startViewTransition || prefersReducedMotion()) {
            applyTheme(next);
            return;
        }
        const box = origin.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

        root.setAttribute("data-theme-transition", "");
        // El interruptor pulsado, en su propio grupo y en vivo: si no, se
        // quedaría congelado en la foto de la página vieja a mitad de eclipse.
        if (host) host.style.viewTransitionName = "ec-theme-switch";
        const transition = document.startViewTransition(() => applyTheme(next));
        await transition.ready;
        root.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
            { duration: 700, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" },
        );
        await transition.finished;
    } catch {
        // La transición puede saltarse (otra en marcha, pestaña oculta): el
        // tema ya está puesto por el callback, o se pone aquí.
        if (currentTheme() !== next) applyTheme(next);
    } finally {
        if (host) host.style.viewTransitionName = "";
        root.removeAttribute("data-theme-transition");
    }
}

/** Clic, Enter o Espacio: el cambio entero, con su eclipse de principio a fin. */
async function toggle(origin: Element): Promise<void> {
    // Un segundo clic con la transición a medias no debe dejar el tema a medio
    // camino: se ignora, la transición acaba en un momento.
    if (switching) return;
    switching = true;
    const next: Theme = currentTheme() === "light" ? "dark" : "light";
    const reduced = prefersReducedMotion();
    for (const host of hosts()) {
        host.removeAttribute("data-lean");
        setPosition(host, null);
        // Sin eclipse, las transiciones de la pista que esperan a la totalidad
        // sólo dejarían medio segundo el interruptor a medio cambiar. Antes de
        // tocar `aria-checked`: el retraso se fija al arrancar la transición.
        if (reduced) host.setAttribute("data-settle", "");
    }

    // El interruptor responde ya; la página, en la totalidad.
    syncSwitches(next);
    try {
        if (reduced) {
            applyTheme(next);
            clearEclipseAfter(0, hosts());
            return;
        }
        eclipse(next);
        await reveal(next, origin, TOTALITY_MS);
    } finally {
        switching = false;
    }
}

/* --- Arrastre -------------------------------------------------------------- */

interface Drag {
    button: HTMLElement;
    host: HTMLElement;
    pointerId: number;
    startX: number;
    /** El tema al coger el bloque: el arrastre lleva hacia el otro. */
    from: Theme;
    /** Recorrido del bloque en px, de un extremo a otro. */
    travel: number;
    position: number;
    moved: boolean;
    /** Las animaciones del eclipse, en pausa: el arrastre las lleva a mano. */
    animations: Animation[];
}

let drag: Drag | null = null;
/**
 * Tras un arrastre con ratón el navegador manda igual un `click`, y ése no
 * cambia nada. Con plazo: tras un arrastre con el dedo no llega ninguno, y una
 * bandera sin caducidad se comería la siguiente pulsación de Enter o Espacio.
 */
let swallowClickUntil = 0;
const SWALLOW_CLICK_MS = 500;
let leaning: HTMLElement | null = null;

const restingPosition = (theme: Theme) => (theme === "dark" ? 1 : 0);
/** Cuánto del eclipse hacia el otro tema se ha recorrido, de 0 a 1. */
const progressOf = (d: Drag) => (d.from === "dark" ? 1 - d.position : d.position);

function travelOf(host: HTMLElement): number {
    const track = host.querySelector<HTMLElement>(".ec-theme-switch__track");
    const knob = host.querySelector<HTMLElement>(".ec-theme-switch__knob");
    if (!track || !knob) return 0;
    return track.clientWidth - knob.offsetWidth - knob.offsetLeft * 2;
}

/**
 * Lo claro que está ya el interruptor según lo recorrido del eclipse: hacia el
 * claro se aclara después de la totalidad; hacia el oscuro se apaga antes.
 */
function daylight(d: Drag, progress: number): number {
    return d.from === "dark" ? clamp((progress - 0.5) / 0.4) : 1 - clamp(progress / 0.35);
}

function stopLeaning(): void {
    if (!leaning) return;
    leaning.removeAttribute("data-lean");
    if (!drag || drag.host !== leaning) setPosition(leaning, null);
    leaning = null;
}

function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || switching || drag) return;
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-theme-switch]") : null;
    const host = button?.closest<HTMLElement>("ec-theme-switch");
    if (!button || !host) return;
    swallowClickUntil = 0;
    stopLeaning();
    const from = currentTheme();
    drag = {
        button,
        host,
        pointerId: event.pointerId,
        startX: event.clientX,
        from,
        travel: travelOf(host),
        position: restingPosition(from),
        moved: false,
        animations: [],
    };
    try {
        button.setPointerCapture(event.pointerId);
    } catch {
        // Sin captura el arrastre se corta si el puntero sale del interruptor.
    }
}

/** El primer movimiento de verdad: el eclipse se prepara y se pone en pausa. */
function beginScrub(d: Drag): void {
    d.moved = true;
    // Si quedaba un eclipse anterior volviendo atrás, su limpieza no debe
    // llevarse por delante el de ahora.
    window.clearTimeout(animTimer);
    d.host.setAttribute("data-scrub", "");
    d.host.removeAttribute("data-anim");
    d.host.setAttribute("data-anim", direction(d.from === "dark" ? "light" : "dark"));
    // `getAnimations` fuerza el cálculo de estilos: las animaciones del eclipse
    // ya existen aquí, y se paran para moverlas a mano. Sólo ellas: las
    // transiciones que estén en marcha (la del bloque al cogerlo) siguen solas.
    d.animations = d.host.getAnimations({ subtree: true }).filter((animation) => animation instanceof CSSAnimation);
    for (const animation of d.animations) {
        // Cogido otra vez mientras volvía a su sitio, el atributo no cambia y
        // las animaciones son las mismas, aún marcha atrás: se les da la vuelta.
        animation.playbackRate = 1;
        animation.pause();
    }
}

function onPointerMove(event: PointerEvent): void {
    if (!drag) {
        lean(event);
        return;
    }
    if (event.pointerId !== drag.pointerId) return;
    const d = drag;
    const dx = event.clientX - d.startX;
    if (!d.moved) {
        if (Math.abs(dx) < DRAG_THRESHOLD || d.travel <= 0) return;
        beginScrub(d);
    }
    d.position = clamp(restingPosition(d.from) + dx / d.travel);
    const progress = progressOf(d);
    setPosition(d.host, d.position);
    d.host.style.setProperty("--ec-ts-day", daylight(d, progress).toFixed(3));
    for (const animation of d.animations) animation.currentTime = progress * ECLIPSE_MS;
}

async function onPointerUp(event: PointerEvent): Promise<void> {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const d = drag;
    drag = null;
    if (!d.moved) return; // Un clic: lo cambia el listener de `click`.
    swallowClickUntil = performance.now() + SWALLOW_CLICK_MS;

    const progress = progressOf(d);
    const done = event.type === "pointerup" && progress >= 0.5;
    const next: Theme = done ? (d.from === "dark" ? "light" : "dark") : d.from;

    // Sin la posición a mano, el bloque vuelve con su muelle a donde diga el
    // estado; `data-settle` quita los retrasos de las transiciones, que aquí
    // ya no tienen sentido (el eclipse va por donde lo dejó el puntero).
    d.host.setAttribute("data-settle", "");
    d.host.removeAttribute("data-scrub");
    d.host.style.removeProperty("--ec-ts-day");
    setPosition(d.host, null);

    if (!done) {
        // De vuelta: el eclipse se deshace hacia atrás.
        for (const animation of d.animations) {
            animation.playbackRate = -1.6;
            animation.play();
        }
        clearEclipseAfter((progress * ECLIPSE_MS) / 1.6, [d.host]);
        return;
    }

    switching = true;
    syncSwitches(next);
    for (const animation of d.animations) animation.play();
    clearEclipseAfter((1 - progress) * ECLIPSE_MS, [d.host]);
    try {
        if (prefersReducedMotion()) applyTheme(next);
        else await reveal(next, d.button, TOTALITY_MS - progress * ECLIPSE_MS);
    } finally {
        switching = false;
    }
}

/** Al pasar por encima, el bloque se inclina hacia el puntero. Sólo ratón. */
function lean(event: PointerEvent): void {
    if (event.pointerType !== "mouse" || switching || prefersReducedMotion()) return;
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-theme-switch]") : null;
    const host = button?.closest<HTMLElement>("ec-theme-switch");
    if (!host) {
        stopLeaning();
        return;
    }
    if (leaning !== host) stopLeaning();
    const track = host.querySelector<HTMLElement>(".ec-theme-switch__track");
    if (!track) return;
    const box = track.getBoundingClientRect();
    const resting = restingPosition(currentTheme());
    const towards = clamp((event.clientX - box.left) / box.width) - resting;
    leaning = host;
    host.setAttribute("data-lean", "");
    setPosition(host, clamp(resting + towards * LEAN * 2));
}

/**
 * Engancha los interruptores. Listeners delegados, una vez por sesión: sobreviven
 * a los cambios de página y valen para los interruptores que traiga la siguiente.
 */
export function initTheme(): void {
    syncSwitches();
    if (installed) return;
    installed = true;

    document.addEventListener("click", (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const button = target?.closest("[data-theme-switch]");
        if (!button) return;
        if (performance.now() < swallowClickUntil) {
            swallowClickUntil = 0;
            return;
        }
        void toggle(button);
    });
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerup", (event) => void onPointerUp(event));
    document.addEventListener("pointercancel", (event) => void onPointerUp(event));
    // Si el ratón sale de la ventana desde el interruptor no llega ningún
    // `pointermove` fuera de él: el bloque se quedaría inclinado.
    document.addEventListener("pointerout", (event) => {
        if (!leaning || event.pointerType !== "mouse") return;
        const to = event.relatedTarget;
        if (!(to instanceof Node) || !leaning.contains(to)) stopLeaning();
    });
    document.addEventListener("astro:before-swap", (event) => {
        drag = null;
        leaning = null;
        // Los interruptores de la página nueva vienen del servidor en oscuro: se
        // ponen en su sitio antes de que se vean, o en claro se pintarían un
        // momento del otro lado y cruzarían la pista al corregirse.
        const light = String(currentTheme() === "light");
        for (const button of event.newDocument.querySelectorAll("[data-theme-switch]")) {
            button.setAttribute("aria-checked", light);
        }
    });
}
