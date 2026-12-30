import poses from "@/assets/favicon/poses.json";
import { prefersReducedMotion } from "./reduced-motion";

/**
 * El favicon animado: el muñeco de la web, que corre en el sitio, se para a
 * saludar y sigue. En blanco sobre una baldosa negra con el morado abajo: los
 * tres colores de la web, copiados de `tokens.css`.
 *
 * Ningún navegador anima ya un favicon de imagen —ni SVG, ni GIF, ni APNG:
 * probado en Chrome, Edge y Firefox, todos enseñan el primer fotograma—, así
 * que se anima a mano: cada fotograma es un PNG pequeño que se pone como `data:`
 * en un `<link rel="icon">` propio, quitando los estáticos para que el
 * navegador no elija otro. Los fotogramas se pintan una sola vez y se
 * reutilizan en cada vuelta: Firefox iba a tirones cuando cada uno era un PNG
 * nuevo que descodificar, y con las mismas direcciones tira de su caché.
 * Safari no cambia el favicon desde JS: se queda con el muñeco quieto.
 *
 * El dibujo es éste; el SVG, el ICO y los PNG estáticos lo copian. Si cambia,
 * hay que rehacerlos: salen de `drawFavicon` con `t = 0`.
 *
 * En una pestaña de fondo los temporizadores se frenan (un fotograma por
 * segundo como mucho): cada fotograma se calcula a partir de la hora y no del
 * anterior, así que el ciclo es el mismo, sólo que a saltos.
 */

/** Lado del dibujo: las coordenadas de `drawFavicon` van sobre 64 × 64. */
export const FAVICON_SIZE = 64;
/**
 * Lo que dura cada postura. Ningún navegador repinta el favicon tan deprisa como
 * se le cambia: medido en las pestañas de verdad, Edge lo hace unas 4 veces por
 * segundo y Firefox unas 6. Se le cambia algo más rápido que eso, para que
 * cuando repinte coja siempre la postura de ese instante, y no mucho más, para
 * que en cada zancada le dé tiempo a enseñar varias.
 */
const FRAME_MS = 120;

/** Un ciclo entero: cuatro vueltas de carrera y el saludo. */
const RUN_MS = poses.run.length * FRAME_MS * 4;
const WAVE_MS = FRAME_MS * 12;
export const FAVICON_LOOP = RUN_MS + WAVE_MS;

/** Del muñeco, que mide 100 con los pies en `y = 0`, a la baldosa. */
const SCALE = 0.54;
const FLOOR = 60;
/** Un contorno del mismo blanco: a 16 px, sin él, las piernas se pierden. */
const WEIGHT = 3;
/** El centro de cada postura: corriendo se va hacia atrás; saludando, adelante. */
const RUN_CENTER = -14;
const WAVE_CENTER = 10;

interface DrawOptions {
    /** Radio de las esquinas de la baldosa, en px del canvas de 64. */
    radius?: number;
}

/**
 * Pinta el fotograma del instante `t` (ms dentro del ciclo) en un canvas de
 * `FAVICON_SIZE`. Con `radius: 0` sale a sangre y con más aire alrededor, para
 * el icono de iOS, que pone sus propias esquinas.
 */
export function drawFavicon(ctx: CanvasRenderingContext2D, t: number, { radius = 14 }: DrawOptions = {}): void {
    const s = FAVICON_SIZE;
    ctx.clearRect(0, 0, s, s);
    const shape = new Path2D();
    shape.roundRect(0, 0, s, s, radius);
    ctx.save();
    ctx.clip(shape);

    // La baldosa: negra, con el morado abajo a la derecha.
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, s, s);
    const glow = ctx.createRadialGradient(s * 0.85, s * 1.05, 0, s * 0.85, s * 1.05, s * 0.7);
    glow.addColorStop(0, "rgba(135, 87, 239, 1)");
    glow.addColorStop(1, "rgba(135, 87, 239, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, s, s);

    const running = t < RUN_MS;
    const figure = new Path2D(running ? poses.run[Math.floor(t / FRAME_MS) % poses.run.length] : poses.wave);
    if (radius === 0) {
        ctx.translate(s * 0.08, s * 0.08);
        ctx.scale(0.84, 0.84);
    }
    ctx.translate(s / 2 - (running ? RUN_CENTER : WAVE_CENTER) * SCALE, FLOOR);
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = "#ffffff";
    ctx.fill(figure);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = WEIGHT;
    ctx.lineJoin = "round";
    ctx.stroke(figure);

    ctx.restore();
    // El filo: sin él, en una barra de pestañas oscura la baldosa no se ve.
    if (radius > 0) {
        ctx.strokeStyle = "#8757ef";
        ctx.lineWidth = 2;
        ctx.stroke(shape);
    }
}

/* --- En la página ---------------------------------------------------------- */

/** Lado del canvas en la página: lo que pide una pestaña en una pantalla densa. */
const LIVE_SIZE = 32;
const LIVE = "link[data-favicon-live]";
/** Los iconos quietos de `Icons.astro` (no el de iOS: `apple-touch-icon` es otra palabra). */
const STATIC = 'link[rel~="icon"]:not([data-favicon-live])';

let running = false;

/**
 * Safari no cambia el favicon desde JS: ahí no merece la pena pintar nada. Y los
 * buscadores ejecutan la página: si les quitara los iconos quietos, no tendrían
 * ninguna dirección de la que coger el suyo.
 */
function canAnimate(): boolean {
    const ua = navigator.userAgent;
    if (/bot|crawl|spider|google-inspectiontool/i.test(ua)) return false;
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
            // Fotogramas iguales, la misma cadena: el saludo no cambia nada.
            frames[index] = frames.find((known) => known === url) ?? url;
        }
        return frames[index]!;
    };

    const start = performance.now();
    let last = "";
    const tick = () => {
        const index = Math.floor(((performance.now() - start) % FAVICON_LOOP) / FRAME_MS);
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
