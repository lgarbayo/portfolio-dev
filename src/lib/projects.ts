import { gateOpened } from "./gate";
import { prefersReducedMotion } from "./reduced-motion";

/**
 * Proyectos: los vídeos de la pared y el muñeco de «Más proyectos».
 *
 * Los vídeos se mueven sólo mientras se ven, y se paran con una ventana abierta;
 * el de la ventana sigue por donde iba el de su tarjeta. Encender la tarjeta que
 * se señala es cosa del CSS; donde no hay cursor, aquí se van encendiendo, de
 * arriba abajo, según se baja. Como las tarjetas no llevan texto, la barra de abajo dice cuál es.
 */

type Poses = typeof import("@/assets/contents/poses.json");

/** El muñeco: se agacha, sube, le da al «+», baja y se vuelve a agachar. */
const CROUCH_MS = 110;
const RISE_MS = 190;
const LAND_MS = 110;
const RISE = 30;
/** Lo que salta el «+» con el golpe, y lo que tardan en caer los pequeños. */
const KICK_MS = 260;
const KICK = 15;
const SPARK_MS = 760;
/** Cada cuánto salta: tranquilo, y con la tarjeta encendida. */
const REST_MS = 2600;
const LIT_MS = 420;
/** Dónde están en el dibujo (`Projects.astro`). */
const FIGURE_X = -24;
const PLUS = { x: 14, y: -174 };

let teardown: (() => void) | null = null;

export function initProjects(): void {
    destroyProjects();
    const section = document.querySelector<HTMLElement>("[data-projects]");
    if (!section) return;

    const abort = new AbortController();
    const { signal } = abort;
    const still = prefersReducedMotion();
    const cards = [...section.querySelectorAll<HTMLElement>("[data-shot]")];
    const clips = [...section.querySelectorAll<HTMLVideoElement>("[data-clip]")];

    // --- Los vídeos ---

    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    let playing = false;
    const seen = new Set<Element>();
    const sync = () => {
        const covered = section.querySelector("dialog[open]") !== null;
        for (const clip of clips) {
            if (playing && !covered && seen.has(clip)) void clip.play().catch(() => {});
            else clip.pause();
        }
    };
    const sight = new IntersectionObserver((entries) => {
        for (const { target, isIntersecting } of entries) {
            if (isIntersecting) seen.add(target);
            else seen.delete(target);
        }
        sync();
    });
    clips.forEach((clip) => sight.observe(clip));

    const showClip = (dialog: HTMLDialogElement) => {
        const clip = dialog.querySelector<HTMLVideoElement>("[data-clip-open]");
        if (!clip) return;
        if (!dialog.open) {
            clip.pause();
        } else if (still) {
            clip.controls = true;
        } else {
            clip.currentTime = clips.find((other) => other.src === clip.src)?.currentTime ?? 0;
            void clip.play().catch(() => {});
        }
    };
    const windows = new MutationObserver((records) => {
        for (const { target } of records) showClip(target as HTMLDialogElement);
        sync();
    });
    windows.observe(section, { subtree: true, attributes: true, attributeFilter: ["open"] });
    // La página puede llegar con una ventana ya abierta.
    section.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach(showClip);

    let lit: HTMLElement | null = null;

    // --- El muñeco y su «+» ---

    const more = section.querySelector<HTMLElement>("[data-more]");
    const figure = more?.querySelector<SVGElement>("[data-more-figure]");
    const plus = more?.querySelector<SVGElement>("[data-more-plus]");
    const sparks = [...(more?.querySelectorAll<SVGElement>("[data-more-sparks] path") ?? [])];
    let poses: Poses | null = null;
    let frame = 0;
    let timer = 0;
    let start = 0;
    let bright = false;
    let onScreen = false;

    const paint = (now: number) => {
        frame = 0;
        const elapsed = now - start;
        const air = elapsed - CROUCH_MS;
        const flying = air > 0 && air < 2 * RISE_MS;
        const height = flying ? RISE * (1 - (air / RISE_MS - 1) ** 2) : 0;
        const landing = air >= 2 * RISE_MS && air < 2 * RISE_MS + LAND_MS;
        const pose = flying ? poses!.up : elapsed < CROUCH_MS || landing ? poses!.crouch : poses!.idle;
        if (figure!.getAttribute("d") !== pose) figure!.setAttribute("d", pose);
        figure!.setAttribute("transform", `translate(${FIGURE_X} ${(-height).toFixed(1)})`);

        const hit = air - RISE_MS;
        const kick = hit > 0 && hit < KICK_MS ? KICK * Math.sin((Math.PI * hit) / KICK_MS) : 0;
        plus!.setAttribute("transform", `translate(${PLUS.x} ${(PLUS.y - kick).toFixed(1)})`);

        // Con la tarjeta encendida, del golpe salen los que hay dentro.
        const fall = hit / SPARK_MS;
        sparks.forEach((spark, index) => {
            const out = bright && fall > 0 && fall < 1;
            spark.setAttribute("visibility", out ? "visible" : "hidden");
            if (!out) return;
            const side = (index + 0.5) / sparks.length - 0.5;
            const x = PLUS.x + side * 190 * fall ** 0.7;
            const y = PLUS.y - (62 - Math.abs(side) * 70) * 4 * fall * (1 - fall) + 210 * fall ** 2.4;
            spark.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(side * 260 * fall).toFixed(0)})`);
        });

        if (hit < SPARK_MS) frame = requestAnimationFrame(paint);
        else timer = window.setTimeout(leap, more!.closest("[data-shot]") === lit ? LIT_MS : REST_MS);
    };
    const leap = () => {
        window.clearTimeout(timer);
        if (signal.aborted || !poses) return;
        if (!onScreen || document.hidden || section.querySelector("dialog[open]")) {
            timer = window.setTimeout(leap, REST_MS);
            return;
        }
        if (frame) return;
        bright = more!.closest("[data-shot]") === lit;
        start = performance.now();
        frame = requestAnimationFrame(paint);
    };
    const jump = figure && plus && !still ? leap : null;
    const watch = new IntersectionObserver(([entry]) => (onScreen = entry?.isIntersecting ?? false), { threshold: 0.3 });
    if (more && jump) watch.observe(more);

    // --- La que está encendida ---

    const hud = document.querySelector<HTMLElement>("[data-hud-section]");
    const place = hud?.textContent ?? "";
    const light = (card: HTMLElement | null) => {
        if (card === lit) return;
        lit = card;
        if (hud) hud.textContent = card?.dataset.name ?? place;
        if (card?.querySelector("[data-more]")) jump?.();
    };
    for (const card of cards) {
        const link = card.querySelector("a")!;
        card.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && light(card), { signal });
        card.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && lit === card && light(null), { signal });
        link.addEventListener("focus", () => link.matches(":focus-visible") && light(card), { signal });
        link.addEventListener("blur", () => lit === card && light(null), { signal });
    }

    let waiting = 0;
    if (window.matchMedia("(hover: none)").matches) {
        const wall = cards[0]!.parentElement!;
        const centre = (card: HTMLElement) => card.offsetTop + card.offsetHeight / 2;
        const order = [...cards].sort((a, b) => centre(a) - centre(b));
        const pick = () => {
            waiting = 0;
            const { bottom } = wall.getBoundingClientRect();
            const middle = window.innerHeight / 2;
            // De la primera a la última mientras el final de la pared llega al centro.
            const gone = Math.max(0, window.scrollY / (window.scrollY + bottom - middle));
            const next = bottom < middle / 2 ? null : (order[Math.min(order.length - 1, Math.floor(gone * order.length))] ?? null);
            for (const card of cards) card.toggleAttribute("data-lit", card === next);
            light(next);
        };
        const later = () => (waiting ||= requestAnimationFrame(pick));
        window.addEventListener("scroll", later, { passive: true, signal });
        window.addEventListener("resize", later, { passive: true, signal });
        pick();
    }

    // --- Arranque ---

    void gateOpened().then(async () => {
        if (signal.aborted) return;
        playing = !still && !connection?.saveData;
        sync();
        if (!jump) return;
        const file = await import("@/assets/contents/poses.json");
        if (signal.aborted) return;
        poses = file.default as unknown as Poses;
        leap();
    });

    teardown = () => {
        abort.abort();
        sight.disconnect();
        windows.disconnect();
        watch.disconnect();
        cancelAnimationFrame(frame);
        cancelAnimationFrame(waiting);
        window.clearTimeout(timer);
        clips.forEach((clip) => clip.pause());
    };
}

export function destroyProjects(): void {
    teardown?.();
    teardown = null;
}
