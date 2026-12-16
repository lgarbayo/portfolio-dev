import { prefersReducedMotion } from "./reduced-motion";

/**
 * El favicon animado: una «L» que una luna tapa y destapa, el mismo eclipse del
 * interruptor de tema (`styles/ec.css`). La L, la baldosa de cristal oscuro con
 * el bronce abajo, la luna que la cruza, la corona en la totalidad y la L que
 * vuelve a salir.
 *
 * Ningún navegador anima ya un favicon de imagen —ni SVG, ni GIF, ni APNG:
 * probado en Chrome, Edge y Firefox, todos enseñan el primer fotograma—, así
 * que se anima a mano: cada fotograma es un PNG pequeño que se pone como `data:`
 * en un `<link rel="icon">` propio, quitando los estáticos para que el
 * navegador no elija otro. Los fotogramas se pintan una sola vez y se
 * reutilizan en cada vuelta: Firefox iba a tirones cuando cada uno era un PNG
 * nuevo que descodificar, y con las mismas direcciones tira de su caché.
 * Safari no cambia el favicon desde JS: se queda con la L quieta.
 *
 * El dibujo es éste; el SVG y los PNG estáticos lo copian. Si cambia, hay que
 * rehacerlos: salen de `drawFavicon` con `t = 0`, pintado a 64 y reducido.
 *
 * En una pestaña de fondo los temporizadores se frenan (un fotograma por
 * segundo como mucho): cada fotograma se calcula a partir de la hora y no del
 * anterior, así que el ciclo es el mismo, sólo que a saltos.
 */

/** Lado del dibujo: las coordenadas de `drawFavicon` van sobre 64 × 64. */
export const FAVICON_SIZE = 64;
/**
 * Ningún navegador repinta el favicon tan deprisa como se le cambia: medido en
 * las pestañas de verdad, Edge lo hace unas 4 veces por segundo y Firefox unas
 * 6, pase lo que pase. Se le cambia cada 80 ms, más rápido que eso, para que
 * cuando repinte coja siempre el fotograma de ese instante: el eclipse va a su
 * velocidad, a los pasos que enseñe cada uno. (Ir más despacio lo empeora: a
 * 240 ms, Edge se quedaba en 2 por segundo.)
 */
const FRAME_MS = 80;

/** Un ciclo entero, y sus tiempos: reposo, entra la luna, totalidad, sale. */
export const ECLIPSE_LOOP = 4400;
const ENTER = [1500, 2300] as const;
const CORONA_IN = [2150, 2400] as const;
const CORONA_OUT = [2800, 3050] as const;
const LEAVE = [2900, 3700] as const;

const MOON_R = 24;
// Empieza y acaba del todo fuera de la baldosa: ni una esquina de luna en reposo.
const MOON_FROM = { x: -24, y: 88 };
const MOON_MID = { x: 33, y: 32 };
const MOON_TO = { x: 90, y: -24 };

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** Avance de 0 a 1 entre `from` y `to`. */
const span = (t: number, [from, to]: readonly [number, number]) => clamp((t - from) / (to - from));

interface DrawOptions {
    /** Radio de las esquinas de la baldosa, en px del canvas de 64. */
    radius?: number;
}

/**
 * Pinta el fotograma del instante `t` (ms dentro del ciclo) en un canvas de
 * `FAVICON_SIZE`. Con `radius: 0` sale a sangre, para el icono de iOS, que
 * pone sus propias esquinas.
 */
export function drawFavicon(ctx: CanvasRenderingContext2D, t: number, { radius = 14 }: DrawOptions = {}): void {
    const s = FAVICON_SIZE;
    ctx.clearRect(0, 0, s, s);
    const shape = new Path2D();
    shape.roundRect(0, 0, s, s, radius);
    ctx.save();
    ctx.clip(shape);

    // El cielo: negro cálido, con el bronce del cristal abajo a la derecha.
    const sky = ctx.createLinearGradient(0, 0, 0, s);
    sky.addColorStop(0, "#23201d");
    sky.addColorStop(1, "#0b0a09");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, s, s);
    const glow = ctx.createRadialGradient(s * 0.85, s * 1.05, 0, s * 0.85, s * 1.05, s * 0.7);
    glow.addColorStop(0, "rgba(170, 146, 116, 0.45)");
    glow.addColorStop(1, "rgba(170, 146, 116, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, s, s);

    // La L: el asta y el pie, con las proporciones de la Inter semibold.
    ctx.fillStyle = "#f3efe9";
    ctx.fillRect(20, 13, 11, 38);
    ctx.fillRect(20, 40, 26, 11);

    // La luna: entra por abajo a la izquierda, se para en la totalidad y sale
    // por arriba a la derecha.
    const enter = ease(span(t, ENTER));
    const leave = ease(span(t, LEAVE));
    if (enter > 0 && leave < 1) {
        const [from, to, k] = leave > 0 ? [MOON_MID, MOON_TO, leave] : [MOON_FROM, MOON_MID, enter];
        const x = from.x + (to.x - from.x) * k;
        const y = from.y + (to.y - from.y) * k;

        const corona = span(t, CORONA_IN) * (1 - span(t, CORONA_OUT));
        if (corona > 0) {
            ctx.save();
            ctx.shadowColor = `rgba(255, 196, 120, ${0.9 * corona})`;
            ctx.shadowBlur = 10;
            ctx.strokeStyle = `rgba(255, 227, 176, ${corona})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(x, y, MOON_R + 0.5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

        const moon = ctx.createRadialGradient(x - 8, y - 8, 2, x, y, MOON_R);
        moon.addColorStop(0, "#1a1816");
        moon.addColorStop(1, "#050404");
        ctx.fillStyle = moon;
        ctx.beginPath();
        ctx.arc(x, y, MOON_R, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.restore();
    // El filo del cristal.
    if (radius > 0) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
        ctx.lineWidth = 2;
        ctx.stroke(shape);
    }
}

/* --- En la página ---------------------------------------------------------- */

/** Lado del canvas en la página: lo que pide una pestaña en una pantalla densa. */
const LIVE_SIZE = 32;
const LIVE = "link[data-favicon-live]";
/** Los iconos quietos de `BaseHead.astro` (no el de iOS: `apple-touch-icon` es otra palabra). */
const STATIC = 'link[rel~="icon"]:not([data-favicon-live])';

let running = false;

/** Safari no cambia el favicon desde JS: ahí no merece la pena pintar nada. */
function canAnimate(): boolean {
    const ua = navigator.userAgent;
    return !(/safari/i.test(ua) && !/chrome|chromium|crios|edg|firefox|fxios/i.test(ua));
}

/**
 * Los navegadores eligen entre los iconos de la página con sus propias reglas
 * —Chrome y Edge, el que mejor encaja de tamaño, que es el SVG quieto—: mientras
 * estén los estáticos, el vivo puede no verse. Se quitan, también de cada página
 * nueva que traiga el ClientRouter.
 */
function clearStatic(): void {
    for (const link of document.head.querySelectorAll(STATIC)) link.remove();
}

/**
 * Pone un fotograma. Un `<link>` nuevo en lugar del anterior y no sólo otro
 * `href`: Edge no siempre repinta la pestaña si el elemento es el mismo.
 */
function show(href: string): void {
    const previous = [...document.head.querySelectorAll(LIVE)];
    const link = document.createElement("link");
    link.rel = "icon";
    link.type = "image/png";
    link.setAttribute("data-favicon-live", "");
    link.href = href;
    document.head.append(link);
    for (const old of previous) old.remove();
}

export function initFavicon(): void {
    if (running || prefersReducedMotion() || !canAnimate()) return;
    const canvas = document.createElement("canvas");
    canvas.width = LIVE_SIZE;
    canvas.height = LIVE_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof Path2D === "undefined" || !("roundRect" in Path2D.prototype)) return;
    running = true;
    // El dibujo está pensado a 64: se pinta a la mitad.
    ctx.scale(LIVE_SIZE / FAVICON_SIZE, LIVE_SIZE / FAVICON_SIZE);
    clearStatic();

    // Un fotograma por paso de FRAME_MS, pintado la primera vez que toca y
    // guardado: a partir de la segunda vuelta no se pinta nada.
    const frames: string[] = [];
    const frameAt = (index: number) => {
        if (frames[index] === undefined) {
            drawFavicon(ctx, index * FRAME_MS);
            const url = canvas.toDataURL("image/png");
            // Fotogramas iguales, la misma cadena: el reposo no cambia nada.
            frames[index] = frames.find((known) => known === url) ?? url;
        }
        return frames[index]!;
    };

    const start = performance.now();
    let last = "";
    const tick = () => {
        const index = Math.floor(((performance.now() - start) % ECLIPSE_LOOP) / FRAME_MS);
        const frame = frameAt(index);
        if (frame !== last) {
            show(frame);
            last = frame;
        }
        window.setTimeout(tick, FRAME_MS);
    };
    tick();

    document.addEventListener("astro:after-swap", () => {
        clearStatic();
        if (last) show(last);
    });
}
