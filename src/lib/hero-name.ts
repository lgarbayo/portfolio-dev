import { jump, sit } from "@/assets/hero/stickman.json";
import { gateOpened } from "./gate";
import { prefersReducedMotion } from "./reduced-motion";

/**
 * La portada: el muñeco de la intro cae en su silla y se pone a teclear.
 *
 * La intro empieza con él levantándose de ese escritorio y acaba con él en el
 * aire; aquí aterriza de ese salto donde empezó y se pone a teclear a ratos.
 * El golpe corre por las letras desde la silla; se mueven, pero no cambian de
 * color. Pulsarlo repite la caída.
 *
 * El HTML ya trae el final —él sentado—, así que sin JS o con movimiento reducido
 * se ve lo mismo, quieto. Mientras no empieza, `Hero.astro` lo tiene escondido con
 * `data-pending`.
 */

/** Lo que tarda en dejarse ver la portada: la bienvenida se funde encima. */
const LEAD_MS = 420;
const FALL_MS = 620;
/** Lo que la onda tarda en pasar de una letra a la siguiente. */
const RIPPLE_MS = 60;
const KEY_MS = 85;
/** El orden de las posturas al teclear, para que no se note el bucle. */
const KEYS = [2, 0, 1, 3, 5, 4, 6, 0, 3, 1];

let current: AbortController | null = null;

/** Espera, o se rompe si entretanto se ha cortado la animación. */
const wait = (ms: number, signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(resolve, ms);
        signal.addEventListener("abort", () => (window.clearTimeout(timer), reject(signal.reason)), { once: true });
        if (signal.aborted) reject(signal.reason);
    });

export function initHeroName(): void {
    destroyHeroName();
    const hero = document.querySelector<HTMLElement>("[data-hero]");
    const figure = hero?.querySelector<SVGGElement>("[data-hero-figure]");
    const seated = figure?.querySelector<SVGPathElement>("[data-sit]");
    const airborne = figure?.querySelector<SVGPathElement>("[data-jump]");
    if (!hero || !figure || !seated || !airborne) return;

    if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
        hero.removeAttribute("data-pending");
        return;
    }

    const page = new AbortController();
    current = page;
    airborne.setAttribute("d", jump);
    // Aquí está el módulo: se quita la red de seguridad de `Hero.astro`.
    hero.setAttribute("data-pending", "armed");

    // Fuera de la vista no cae ni teclea: quien entra por `#contents` lo verá
    // llegar cuando suba.
    let onScreen = false;
    let wake: (() => void) | null = null;
    const observer = new IntersectionObserver(([entry]) => {
        onScreen = entry?.isIntersecting ?? false;
        if (onScreen) wake?.();
    });
    observer.observe(hero);
    page.signal.addEventListener("abort", () => observer.disconnect());
    const visible = () => (onScreen ? Promise.resolve() : new Promise<void>((resolve) => (wake = resolve)));

    let take: AbortController | null = null;
    const play = async (lead: number) => {
        take?.abort();
        const mine = new AbortController();
        take = mine;
        // Y con la página. `AbortSignal.any` no está en los iPhone con iOS anterior al 17.4.
        page.signal.addEventListener("abort", () => mine.abort(), { signal: mine.signal });
        const { signal } = mine;
        try {
            await gateOpened();
            await visible();
            await wait(lead, signal);
            await fall(hero, figure, airborne, signal);
            land(hero, seated);
            await wait(900, signal);
            for (let key = 0; ; ) {
                await visible();
                const burst = 8 + Math.round(Math.random() * 14);
                for (let i = 0; i < burst; i++) {
                    seated.setAttribute("d", sit[KEYS[key++ % KEYS.length]!]!);
                    await wait(KEY_MS, signal);
                }
                await wait(900 + Math.random() * 1800, signal);
            }
        } catch (reason) {
            // Cortada a propósito: otra caída o un cambio de página.
            if (!signal.aborted) throw reason;
        }
    };

    figure.addEventListener("click", () => void play(0), { signal: page.signal });
    void play(LEAD_MS);
}

/** Entra por arriba, desde fuera de la pantalla, mida lo que mida. */
async function fall(hero: HTMLElement, figure: SVGGElement, airborne: SVGPathElement, signal: AbortSignal): Promise<void> {
    hero.setAttribute("data-pending", "armed");
    figure.setAttribute("data-falling", "");

    const pixels = figure.getScreenCTM()?.a || 1;
    const above = hero.clientHeight / pixels + 60;
    const drop = airborne.animate(
        [
            { transform: `translate(${-80 - above * 0.2}px, ${-190 - above}px) rotate(-8deg)` },
            { transform: "translate(-80px, -190px) rotate(6deg)" },
        ],
        { duration: FALL_MS, easing: "cubic-bezier(0.5, 0.05, 0.9, 0.6)", fill: "forwards" },
    );
    signal.addEventListener("abort", () => drop.cancel(), { once: true });
    await wait(FALL_MS, signal);

    drop.cancel();
    figure.removeAttribute("data-falling");
    hero.removeAttribute("data-pending");
}

/** El golpe: él rebota en la silla y la onda corre por las letras. */
function land(hero: HTMLElement, seated: SVGPathElement): void {
    seated.animate([{ transform: "translateY(14px)" }, { transform: "translateY(-6px)" }, { transform: "none" }], {
        duration: 420,
        easing: "ease-out",
    });
    hero.querySelectorAll<SVGGElement>("[data-letter]").forEach((letter) => {
        const reach = Number(letter.dataset.letter);
        bounce(letter, 12 / (1 + reach * 0.3), reach * RIPPLE_MS);
    });
}

/** Abajo, un poco de rebote y a su sitio. */
function bounce(element: SVGElement, depth: number, delay: number): void {
    const y = (value: number) => `translateY(${value.toFixed(1)}px)`;
    element.animate(
        [
            { transform: y(0) },
            { transform: y(depth), offset: 0.18, easing: "ease-out" },
            { transform: y(-depth * 0.3), offset: 0.45 },
            { transform: y(depth * 0.1), offset: 0.7 },
            { transform: y(0) },
        ],
        { duration: 700, delay, easing: "ease-in-out" },
    );
}

export function destroyHeroName(): void {
    current?.abort();
    current = null;
}
