import { prefersReducedMotion } from "./reduced-motion";
import { paintChrome } from "./theme";

/**
 * La pantalla de bienvenida (`Gate.astro`): un cuadro de diálogo en el que se
 * teclea «work in progress...» y, debajo, el botón para entrar.
 *
 * Quién la enseña: el guion inline de `BaseHead.astro`, antes del primer
 * pintado, marcando `<html data-gate>`. La marca sólo se pone en la primera
 * página de la sesión, en las páginas que la llevan y nunca a un buscador; sin
 * JS no se pone nunca, así que la web no queda tapada para nadie que no pueda
 * pulsar el botón. Este módulo hace el resto: el tecleo, el reflejo del cristal
 * que sigue al puntero, el bloqueo de lo de debajo mientras dura y la salida
 * (el cristal se acerca y se deshace, y debajo está la web).
 *
 * Lo que está detrás —la terminal del hero, el retrato— espera a que se entre
 * con `gateOpened()`: animarlo a escondidas sería gastarlo.
 */

/** La misma clave que lee el guion inline de `BaseHead.astro`. */
const ENTERED_KEY = "gate-entered";
const OPEN_EVENT = "gate:open";
/**
 * Lo que dura la salida en `Gate.astro` (`gate-out`, 700 ms), con margen: la
 * animación arranca en el fotograma siguiente al clic, y con 60 ms de margen la
 * red de seguridad llegaba antes que su final y cortaba el último trozo.
 */
const LEAVE_MS = 900;

let timers: number[] = [];
let entering = false;
/** Lo que se ha vuelto inerte al abrir la pantalla, para devolverlo al cerrar. */
let blocked: HTMLElement[] = [];

const wait = (ms: number) =>
    new Promise<void>((resolve) => {
        timers.push(window.setTimeout(resolve, ms));
    });

/** Ya se ha pulsado «Continuar» (aunque el cristal aún se esté yendo). */
let opened = false;
let stopStrayClicks: (() => void) | null = null;

function isGated(): boolean {
    return document.documentElement.hasAttribute("data-gate");
}

/** Resuelve cuando no hay pantalla de bienvenida o en cuanto se entra. */
export function gateOpened(): Promise<void> {
    if (opened || !isGated()) return Promise.resolve();
    return new Promise((resolve) => {
        document.addEventListener(OPEN_EVENT, () => resolve(), { once: true });
    });
}

export function initGate(): void {
    const gate = document.querySelector<HTMLElement>("[data-gate-screen]");
    if (!gate) return;
    if (!isGated()) {
        // Ya se entró en esta sesión: el marcado sobra.
        gate.remove();
        return;
    }
    // `boot()` puede volver a llamar con la pantalla ya en marcha.
    if (gate.hasAttribute("data-gate-running")) return;
    // Con la red lenta el módulo puede llegar cuando el respaldo de CSS ya ha
    // sacado la frase entera y el botón: borrarlos para teclearlos de nuevo
    // sería ver el botón irse y volver. Se dejan como están.
    const actions = gate.querySelector<HTMLElement>(".gate__actions");
    const late = actions !== null && getComputedStyle(actions).visibility === "visible";
    if (late) gate.setAttribute("data-gate-late", "");
    gate.setAttribute("data-gate-running", "");

    // Lo de debajo, fuera del alcance del teclado y del lector de pantalla
    // mientras la bienvenida está delante.
    blocked = [...document.body.children].filter(
        (element): element is HTMLElement => element instanceof HTMLElement && element !== gate && !element.inert,
    );
    for (const element of blocked) element.inert = true;

    const enter = gate.querySelector<HTMLButtonElement>("[data-gate-enter]");
    enter?.addEventListener("click", () => void open(gate));
    // Mientras se abre el círculo del cambio de tema (una View Transition), el
    // navegador manda todos los clics a `<html>`: el de «Continuar» se perdía
    // si se pulsaba justo después del interruptor. Con la bienvenida delante
    // no hay otra cosa en la que pueda caer un clic en `<html>`.
    const root = document.documentElement;
    const onStrayClick = (event: MouseEvent) => {
        if (event.target !== root || !enter || !gate.hasAttribute("data-gate-ready")) return;
        const box = enter.getBoundingClientRect();
        const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
        if (inside) void open(gate);
    };
    root.addEventListener("click", onStrayClick);
    stopStrayClicks = () => root.removeEventListener("click", onStrayClick);

    // El foco entra en el diálogo —el lector de pantalla lo anuncia— pero no
    // en el botón: con el anillo de foco puesto de entrada, el botón crema se
    // veía con un doble borde. Enter entra igual mientras el foco no esté en
    // otro control (el interruptor de tema se activa con su propio Enter).
    gate.focus({ preventScroll: true });
    gate.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || !gate.hasAttribute("data-gate-ready")) return;
        if (event.target !== gate) return;
        event.preventDefault();
        void open(gate);
    });

    follow(gate);
    void type(gate, late);
}

let stopFollowing: (() => void) | null = null;

/**
 * El reflejo del panel de cristal va hacia el puntero, y el panel se inclina
 * un poco hacia él. Sólo con ratón y con movimiento permitido.
 */
function follow(gate: HTMLElement): void {
    const glass = gate.querySelector<HTMLElement>("[data-gate-glass]");
    if (!glass || prefersReducedMotion() || !matchMedia("(any-hover: hover) and (any-pointer: fine)").matches) return;

    let frame = 0;
    const onMove = (event: PointerEvent) => {
        if (event.pointerType !== "mouse" || frame) return;
        frame = requestAnimationFrame(() => {
            frame = 0;
            const box = glass.getBoundingClientRect();
            const x = (event.clientX - box.left) / box.width;
            const y = (event.clientY - box.top) / box.height;
            glass.style.setProperty("--ec-px", `${(x * 100).toFixed(1)}%`);
            glass.style.setProperty("--ec-py", `${(y * 100).toFixed(1)}%`);
            // La inclinación, acotada: desde lejos el panel sólo se insinúa.
            const tilt = (value: number) => Math.max(-1, Math.min(1, value - 0.5)) * 5;
            glass.style.transform = `perspective(900px) rotateX(${(-tilt(y)).toFixed(2)}deg) rotateY(${tilt(x).toFixed(2)}deg)`;
        });
    };
    gate.addEventListener("pointermove", onMove, { passive: true });
    stopFollowing = () => {
        gate.removeEventListener("pointermove", onMove);
        cancelAnimationFrame(frame);
        stopFollowing = null;
    };
}

/**
 * Teclea la frase, enseña el botón y deja los puntos suspensivos latiendo.
 * `shown`: la frase y el botón ya están a la vista (ver `initGate`).
 */
async function type(gate: HTMLElement, shown = false): Promise<void> {
    const output = gate.querySelector<HTMLElement>("[data-gate-type]");
    const text = output?.dataset.text ?? "";
    const mine = timers;

    // Enter entra sin tener que llegar al botón con Tab (ver `initGate`).
    const ready = () => gate.setAttribute("data-gate-ready", "");

    if (!output || prefersReducedMotion()) {
        if (output) output.textContent = text;
        ready();
        return;
    }

    if (shown) {
        output.textContent = text;
        ready();
    } else {
        output.textContent = "";
        await wait(520);
        for (const char of text) {
            if (timers !== mine) return;
            output.textContent += char;
            // Más lento en los espacios y en los puntos, como quien teclea.
            await wait(/[ .]/.test(char) ? 140 + Math.random() * 120 : 55 + Math.random() * 65);
        }
        if (timers !== mine) return;
        await wait(220);
        ready();
    }

    // «in progress»: los puntos se borran y se vuelven a escribir, sin fin.
    const dots = text.match(/\.+$/)?.[0] ?? "";
    if (!dots) return;
    const stem = text.slice(0, -dots.length);
    for (let count = dots.length; timers === mine; count = (count + 1) % (dots.length + 1)) {
        output.textContent = stem + dots.slice(0, count);
        await wait(count === dots.length ? 900 : 380);
    }
}

async function open(gate: HTMLElement): Promise<void> {
    if (entering) return;
    entering = true;
    try {
        sessionStorage.setItem(ENTERED_KEY, "1");
    } catch {
        // Sin almacenamiento la bienvenida vuelve en la próxima carga completa.
    }

    timers.forEach((id) => window.clearTimeout(id));
    timers = [];
    stopFollowing?.();
    stopStrayClicks?.();
    stopStrayClicks = null;
    for (const element of blocked) element.inert = false;
    blocked = [];
    // Lo de debajo empieza ya —la terminal del hero tarda un poco en teclear—,
    // mientras el cristal se va.
    opened = true;
    document.dispatchEvent(new Event(OPEN_EVENT));

    if (!prefersReducedMotion()) {
        gate.setAttribute("data-gate-leaving", "");
        await new Promise<void>((resolve) => {
            const done = () => resolve();
            gate.addEventListener("animationend", (event) => event.target === gate && done());
            // Red de seguridad: si la animación no llega a terminar, se sale igual.
            window.setTimeout(done, LEAVE_MS);
        });
    }

    // El foco estaba en el botón, que ya no existe: el navegador lo devuelve al
    // `<body>`, y el primer Tab da con el enlace de saltar al contenido.
    gate.remove();
    document.documentElement.removeAttribute("data-gate");
    paintChrome();
}
