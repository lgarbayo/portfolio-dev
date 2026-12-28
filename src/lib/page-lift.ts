import { gateOpened } from "./gate";
import { prefersReducedMotion } from "./reduced-motion";

/**
 * La portada se levanta como la hoja de un cuaderno.
 *
 * La hoja está fija encima de la sección siguiente (`PageLift.astro`) y se coge
 * de la esquina de abajo a la derecha. Lo que manda es el scroll: la primera
 * pantalla de recorrido va de 0 (puesta) a 1 (levantada), así que la rueda, el
 * dedo, el teclado y los enlaces hacen lo que harían en cualquier página. Tirar
 * de la esquina lleva la hoja a mano y, al soltarla, el scroll recoge el sitio.
 *
 * La hoja no se queda a medias: si se para a mitad de camino, acaba el gesto que
 * se había empezado.
 *
 * El dibujo es el de una hoja que se enrolla en un cilindro. De la esquina y de
 * dónde está ahora salen la línea del doblez y el radio; cada punto del borde que
 * queda más allá de la línea sube por el cilindro y vuelve por encima. Con eso se
 * recorta la hoja (`clip-path`) y se pinta el dorso con sus sombras en un canvas.
 */

interface Point {
    x: number;
    y: number;
}

/** Cuánto asoma la esquina en reposo y con el puntero encima, en píxeles. */
const REST = 58;
const HOVER = 112;
/** Lo que tarda en pasar sola la hoja entera. */
const TURN_MS = 1150;
/** Sin scroll durante este rato, la hoja acaba sola lo que quedó a medias. */
const IDLE_MS = 140;
/** Cada cuánto da un tirón la esquina, para que se vea que se puede coger. */
const NUDGE_MS = 7000;
/** De qué ángulo se va la hoja al final: casi recta hacia arriba. */
const EXIT: Point = { x: 0.27, y: 0.963 };
/** Con cuántos trazos se difumina la sombra del dorso. */
const SOFTNESS = 18;

let teardown: (() => void) | null = null;

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export function initPageLift(): void {
    destroyPageLift();
    const lift = document.querySelector<HTMLElement>('[data-lift="on"]');
    const next = lift?.querySelector<HTMLElement>("[data-lift-next]");
    const hero = lift?.querySelector<HTMLElement>("[data-hero]");
    const sheet = hero?.querySelector<HTMLElement>("[data-lift-sheet]");
    const paper = sheet?.querySelector<HTMLElement>("[data-lift-page]");
    const canvas = sheet?.querySelector<HTMLCanvasElement>("[data-lift-curl]");
    const handle = sheet?.querySelector<HTMLButtonElement>("[data-lift-corner]");
    const ctx = canvas?.getContext("2d");
    if (!lift || !next || !hero || !sheet || !paper || !canvas || !handle || !ctx) return;
    if (prefersReducedMotion()) {
        // La preferencia ha cambiado con la página abierta: vuelve a ser una sección.
        lift.setAttribute("data-lift", "");
        return;
    }

    const abort = new AbortController();
    const { signal } = abort;

    let width = 0;
    let height = 0;
    let travel = 1;
    /** Dónde está ahora la esquina de la hoja. */
    let corner: Point = { x: 0, y: 0 };
    /** Dónde la lleva la mano; sin mano, la lleva el scroll. */
    let hand: Point | null = null;
    let hover = false;
    /** El tirón de vez en cuando: de 0 a 1 y vuelta. */
    let nudge = 0;
    let frame = 0;
    let last = 0;

    // Debajo del índice no hay nada: levantada del todo, la página está en su
    // tope, que con el zoom del navegador puede quedarse a una fracción de píxel.
    const progress = () => (window.scrollY + 1 >= travel ? 1 : clamp(window.scrollY / travel));

    /** El camino de la esquina: primero en diagonal y luego hacia arriba. */
    const path = (t: number): Point => {
        const peek = mix(hover ? HOVER : REST, HOVER, nudge) * clamp(width / 900, 0.72, 1);
        const start = { x: width - peek, y: height - peek * 0.88 };
        const reach = 2 * (width * EXIT.x + height * EXIT.y) + 60;
        const end = { x: width - reach * EXIT.x, y: height - reach * EXIT.y };
        const bend = { x: width * 0.3, y: height * 0.5 };
        const s = 1 - t;
        return {
            x: s * s * start.x + 2 * s * t * bend.x + t * t * end.x,
            y: s * s * start.y + 2 * s * t * bend.y + t * t * end.y,
        };
    };

    // --- El dibujo ---

    const draw = () => {
        const { front, back, n, edge, radius } = curl({ x: width, y: height }, corner, width, height);
        paper.style.clipPath = front.length > 2 ? `polygon(${front.map((p) => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(",")})` : "polygon(0 0, 0 0, 0 0)";

        ctx.clearRect(0, 0, width, height);
        if (back.length < 3) return;
        const dark = document.documentElement.dataset.theme !== "light";

        // La sombra que echa el canto sobre lo que hay debajo.
        const spread = radius * 1.6 + 26;
        const span = width + height;
        const strip = ctx.createLinearGradient(edge.x, edge.y, edge.x + n.x * spread, edge.y + n.y * spread);
        for (const [at, alpha] of [[0, 0.5], [0.25, 0.26], [0.6, 0.08], [1, 0]] as const) strip.addColorStop(at, `rgba(0, 0, 0, ${alpha})`);
        ctx.fillStyle = strip;
        ctx.beginPath();
        ctx.moveTo(edge.x - n.y * span, edge.y + n.x * span);
        ctx.lineTo(edge.x + n.y * span, edge.y - n.x * span);
        ctx.lineTo(edge.x + n.y * span + n.x * spread, edge.y - n.x * span + n.y * spread);
        ctx.lineTo(edge.x - n.y * span + n.x * spread, edge.y + n.x * span + n.y * spread);
        ctx.fill();

        const flap = new Path2D();
        back.forEach((p, i) => (i ? flap.lineTo(p.x, p.y) : flap.moveTo(p.x, p.y)));
        flap.closePath();

        // La del dorso sobre la hoja: muchos trazos casi transparentes, cada vez más
        // anchos, que sale más barato que desenfocar la pantalla entera en cada
        // fotograma. Con pocos se ven las franjas.
        ctx.lineJoin = "round";
        ctx.strokeStyle = dark ? "rgba(255, 255, 255, 0.013)" : "rgba(0, 0, 0, 0.013)";
        const halo = Math.min(76, radius * 2);
        for (let i = 1; i <= SOFTNESS; i++) {
            ctx.lineWidth = halo * (i / SOFTNESS) ** 1.6;
            ctx.stroke(flap);
        }

        // El dorso: gris en el canto, blanco donde le da la luz, y papel.
        const roll = ctx.createLinearGradient(edge.x, edge.y, edge.x - n.x * radius * 2.8, edge.y - n.y * radius * 2.8);
        const tones = dark
            ? [[0, "#050505"], [0.12, "#303030"], [0.34, "#8c8c8c"], [0.62, "#3a3a3a"], [1, "#262626"]] as const
            : [[0, "#8a8a8a"], [0.12, "#c9c9c9"], [0.34, "#ffffff"], [0.62, "#e2e2e2"], [1, "#eeeeee"]] as const;
        for (const [at, tone] of tones) roll.addColorStop(at, tone);
        ctx.fillStyle = roll;
        ctx.fill(flap);
        ctx.lineWidth = 1;
        ctx.strokeStyle = dark ? "#6a6a6a" : "#a8a8a8";
        ctx.stroke(flap);
    };

    const tick = (now: number) => {
        frame = 0;
        const elapsed = Math.min(48, now - last || 16);
        last = now;
        const at = progress();
        const target = hand ?? path(at);
        // Con la mano, pegada a ella; con el scroll, un poco por detrás: la rueda
        // va a saltos y la hoja no.
        const ease = 1 - Math.exp(-elapsed / (hand ? 28 : 72));
        corner = { x: mix(corner.x, target.x, ease), y: mix(corner.y, target.y, ease) };
        const settled = Math.hypot(corner.x - target.x, corner.y - target.y) < 0.4;
        if (settled) corner = { ...target };

        const lifted = at >= 1 && !hand && Math.hypot(corner.x - target.x, corner.y - target.y) < 40;
        sheet.toggleAttribute("data-lifted", lifted);
        if (!lifted) draw();
        if (!settled && !lifted) schedule();
    };
    const schedule = () => {
        if (frame) return;
        frame = requestAnimationFrame(tick);
    };

    const measure = () => {
        width = sheet.clientWidth;
        height = sheet.clientHeight;
        const root = document.documentElement;
        travel = Math.max(1, Math.min(hero.offsetHeight, root.scrollHeight - root.clientHeight));
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        // Ya levantada, si la ventana crece hay que bajar otro poco: si no, volvería
        // a asomar.
        if (sheet.hasAttribute("data-lifted") && window.scrollY < travel) window.scrollTo({ top: travel, behavior: "instant" });
        corner = path(progress());
        anchor();
        last = performance.now();
        cancelAnimationFrame(frame);
        frame = 0;
        tick(last);
    };

    // --- El scroll ---

    // Clavada, la sección de debajo está siempre «ya a la vista» y un enlace a
    // ella no movería nada. El margen le dice cuánto falta para levantar la hoja.
    const anchors = [...next.querySelectorAll<HTMLElement>("section[id]")];
    const anchor = () => {
        const left = Math.max(0, travel - window.scrollY);
        for (const element of anchors) element.style.scrollMarginBlockStart = left ? `${-left}px` : "";
    };

    /** El paso de página en marcha; `null` si no hay ninguno. */
    let turning = 0;
    const stopTurning = () => {
        cancelAnimationFrame(turning);
        turning = 0;
    };
    const turn = (to: 0 | 1) => {
        stopTurning();
        const from = progress();
        const began = performance.now();
        const lasts = Math.max(280, TURN_MS * Math.abs(to - from));
        const step = (now: number) => {
            const t = clamp((now - began) / lasts);
            window.scrollTo({ top: mix(from, to, smooth(t)) * travel, behavior: "instant" });
            turning = t < 1 ? requestAnimationFrame(step) : 0;
            // El último fotograma casi nunca mueve ni un píxel, y sin moverse no avisa.
            if (!turning) window.dispatchEvent(new Event("scrollend"));
        };
        turning = requestAnimationFrame(step);
    };
    // Para el navegador, cada fotograma de la hoja que pasa sola es un scroll que acaba, y
    // en cada uno el router apunta en el historial dónde se está: unas setenta veces por
    // hoja. Safari no deja más de cien en diez segundos, y desde ahí los enlaces no llevan
    // a ninguna parte. Sólo cuenta el último.
    window.addEventListener("scrollend", (event) => turning && event.stopImmediatePropagation(), { capture: true, signal });

    let previous = window.scrollY;
    let down = true;
    let touching = false;
    let idle = 0;
    const settle = () => {
        window.clearTimeout(idle);
        idle = window.setTimeout(() => {
            if (touching || hand || turning) return;
            const at = progress();
            if (at <= 0 || at >= 1) return;
            turn(down ? (at > 0.03 ? 1 : 0) : at < 0.97 ? 0 : 1);
        }, IDLE_MS);
    };

    window.addEventListener(
        "scroll",
        () => {
            const y = window.scrollY;
            const leap = Math.abs(y - previous) > travel * 0.6;
            if (y !== previous) down = y > previous;
            previous = y;
            anchor();
            // Más abajo no hay hoja que mover.
            if (y > travel && sheet.hasAttribute("data-lifted")) return;
            // Un salto —un enlace, el botón atrás— no se anima: ya trae la
            // hoja el muñeco.
            if (leap && !turning) corner = path(progress());
            schedule();
            if (!turning) settle();
        },
        { passive: true, signal },
    );
    // Cualquier gesto de quien mira manda más que el paso de página.
    const takeOver = () => {
        if (turning) {
            stopTurning();
            settle();
        }
    };
    window.addEventListener("wheel", takeOver, { passive: true, signal });
    window.addEventListener("keydown", takeOver, { signal });
    window.addEventListener("touchstart", () => ((touching = true), takeOver()), { passive: true, signal });
    for (const type of ["touchend", "touchcancel"]) {
        window.addEventListener(type, () => ((touching = false), settle()), { passive: true, signal });
    }

    // El foco que entra con el Tab en lo que está debajo levanta la hoja: si no,
    // se movería a ciegas.
    document.addEventListener(
        "focusin",
        (event) => {
            const target = event.target as HTMLElement;
            if (progress() >= 0.5 || document.documentElement.hasAttribute("data-gate")) return;
            if (!target.matches(":focus-visible")) return;
            if (next.contains(target) || target.closest(".skip-link, .header, .consent")) turn(1);
        },
        { signal },
    );

    // --- La esquina ---

    let grab: { id: number; x: number; y: number; from: Point; moved: boolean } | null = null;

    handle.addEventListener("pointerenter", () => ((hover = true), schedule()), { signal });
    handle.addEventListener("pointerleave", () => ((hover = false), schedule()), { signal });
    handle.addEventListener(
        "pointerdown",
        (event) => {
            if (event.button !== 0) return;
            stopTurning();
            handle.setPointerCapture(event.pointerId);
            grab = { id: event.pointerId, x: event.clientX, y: event.clientY, from: { ...corner }, moved: false };
        },
        { signal },
    );
    handle.addEventListener(
        "pointermove",
        (event) => {
            if (!grab || event.pointerId !== grab.id) return;
            const dx = event.clientX - grab.x;
            const dy = event.clientY - grab.y;
            if (!grab.moved && Math.hypot(dx, dy) < 6) return;
            grab.moved = true;
            // La esquina va un poco por delante del dedo: así basta con media
            // pantalla de recorrido para pasar la hoja entera.
            hand = { x: grab.from.x + dx * 1.5, y: grab.from.y + dy * 1.5 };
            schedule();
        },
        { signal },
    );
    const release = (event: PointerEvent) => {
        if (!grab || event.pointerId !== grab.id) return;
        const { moved } = grab;
        grab = null;
        if (!moved || !hand) return;
        // De la mano al scroll: se busca el punto del camino que queda más cerca
        // y desde ahí se acaba de pasar, o cae otra vez.
        const held = hand;
        let nearest = 0;
        let best = Infinity;
        for (let t = 0; t <= 1; t += 0.02) {
            const p = path(t);
            const distance = Math.hypot(p.x - held.x, p.y - held.y);
            if (distance < best) [best, nearest] = [distance, t];
        }
        hand = null;
        window.scrollTo({ top: nearest * travel, behavior: "instant" });
        previous = window.scrollY;
        turn(event.type === "pointerup" && nearest > 0.2 ? 1 : 0);
        schedule();
    };
    handle.addEventListener("pointerup", release, { signal });
    handle.addEventListener("pointercancel", release, { signal });
    let dragged = false;
    handle.addEventListener("pointerup", (event) => (dragged = hand !== null && event.pointerType === "mouse"), { signal, capture: true });
    handle.addEventListener(
        "click",
        (event) => {
            // El clic que llega al soltar después de tirar no cuenta. Con el dedo sí: tras
            // un tirón no llega, así que si llega es un toque, aunque se haya ido un poco.
            if (dragged) return void (dragged = false);
            turn(1);
            // Con el teclado, el foco sigue en la página que se destapa.
            if (event.detail === 0) {
                const section = next.querySelector<HTMLElement>("section[id]");
                section?.setAttribute("tabindex", "-1");
                section?.focus({ preventScroll: true });
            }
        },
        { signal },
    );

    // --- El tirón ---

    let nudging = 0;
    const tug = () => {
        if (progress() > 0 || hand || hover || document.hidden) return;
        const began = performance.now();
        const step = (now: number) => {
            const t = clamp((now - began) / 900);
            nudge = Math.sin(Math.PI * t) ** 2;
            schedule();
            nudging = t < 1 ? requestAnimationFrame(step) : 0;
        };
        nudging = requestAnimationFrame(step);
    };
    let nudges = 0;
    void gateOpened().then(() => {
        if (!signal.aborted) nudges = window.setInterval(tug, NUDGE_MS);
    });

    // --- La dirección ---

    // Al irse desde el índice, que la dirección lo diga. Safari, al volver atrás, salta al
    // ancla cuando acaba de cargar los estilos, con el router ya fuera: si era `#hero`, la
    // de la entrada, salía la portada.
    document.addEventListener(
        "astro:before-preparation",
        ({ navigationType }) => {
            if (navigationType === "traverse" || progress() < 1 || location.hash === "#contents") return;
            history.replaceState(history.state, "", "#contents");
        },
        { signal },
    );

    // --- Arranque ---

    const resize = new ResizeObserver(measure);
    resize.observe(sheet);
    const theme = new MutationObserver(schedule);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    measure();
    // Se entró con un enlace a algo de debajo: la hoja ya está levantada.
    const linked = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    if (linked && next.contains(linked) && window.scrollY < travel) window.scrollTo({ top: travel, behavior: "instant" });

    teardown = () => {
        abort.abort();
        resize.disconnect();
        theme.disconnect();
        stopTurning();
        cancelAnimationFrame(frame);
        cancelAnimationFrame(nudging);
        window.clearTimeout(idle);
        window.clearInterval(nudges);
    };
}

export function destroyPageLift(): void {
    teardown?.();
    teardown = null;
}

/** ¿Sigue la portada tapando la sección que tiene debajo? */
export function isCovered(section: Element): boolean {
    const lift = section.closest<HTMLElement>('[data-lift="on"]');
    return lift !== null && window.scrollY < window.innerHeight * 0.5;
}

/** Hasta dónde sube un punto por el cilindro, en vueltas de medio radio. */
const LEVELS = Array.from({ length: 17 }, (_, i) => (i / 16) * Math.PI);

/**
 * La hoja, de `0,0` a `width,height`, con la esquina `from` llevada a `to`.
 * Devuelve lo que se ve del derecho, lo que se ve del dorso, y el canto: un punto,
 * hacia dónde mira y el radio del rollo.
 */
function curl(from: Point, to: Point, width: number, height: number) {
    const dx = from.x - to.x;
    const dy = from.y - to.y;
    const pulled = Math.max(1, Math.hypot(dx, dy));
    const n = { x: dx / pulled, y: dy / pulled };
    const radius = Math.min(Math.min(width, height) * 0.13, pulled / (Math.PI * 1.3));
    // Lo que se ha comido el rollo no llega a la esquina: por eso la línea queda
    // algo más atrás que en un doblez plano.
    const line = from.x * n.x + from.y * n.y - (pulled + Math.PI * radius) / 2;

    const sheet: Array<Point & { s: number }> = [];
    const corners: Point[] = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
    corners.forEach((a, i) => {
        const b = corners[(i + 1) % 4]!;
        const sa = a.x * n.x + a.y * n.y - line;
        const sb = b.x * n.x + b.y * n.y - line;
        sheet.push({ ...a, s: sa });
        if (sa === sb) return;
        // Puntos de más sólo donde el borde se curva.
        LEVELS.map((level) => (level * radius - sa) / (sb - sa))
            .filter((t) => t > 0 && t < 1)
            .sort((p, q) => p - q)
            .forEach((t) => sheet.push({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), s: mix(sa, sb, t) }));
    });

    const over = Math.PI * radius;
    const place = ({ x, y, s }: Point & { s: number }): Point => {
        if (s <= 0) return { x, y };
        const moved = (s < over ? radius * Math.sin(s / radius) : over - s) - s;
        return { x: x + n.x * moved, y: y + n.y * moved };
    };
    const top = over / 2;
    const front = sheet.filter((p) => p.s <= top + 0.01).map(place);
    const back = sheet.filter((p) => p.s >= top - 0.01).map(place);
    const edge = { x: n.x * (line + radius), y: n.y * (line + radius) };
    return { front, back, n, edge, radius };
}
