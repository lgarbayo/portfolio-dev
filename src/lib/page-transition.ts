import { canCarry, loadCarry, playCarry, prepareCarry } from "./carry";

/**
 * El muñeco que trae la página, enganchado al ClientRouter de Astro.
 *
 * El router ya cambia de página dentro de una View Transition: aquí sólo se le
 * dice cómo se anima (`carry.ts`). Con la red lenta, mientras llega la nueva se ve su
 * silueta (`page-loading.ts`), y él sale entonces.
 */

let installed = false;
let arrival: Promise<unknown> = Promise.resolve();

/** Resuelve cuando la página ya está puesta: él ha acabado de traerla, o no ha hecho falta. */
export const pageArrived = () => arrival;

export function initPageTransition(): void {
    // Los listeners del router son globales y sobreviven a los cambios de
    // página: una sola instalación por sesión.
    if (installed) return;
    installed = true;

    // Los dibujos, cuando no estorben: hacen falta en el primer cambio.
    if ("requestIdleCallback" in window) requestIdleCallback(() => void loadCarry(), { timeout: 2000 });
    else setTimeout(() => void loadCarry(), 600);

    // Llega la página nueva y está a punto de cambiarse por la vieja.
    document.addEventListener("astro:after-preparation", prepareCarry);

    let transition: ViewTransition | null = null;
    document.addEventListener("astro:before-swap", (event) => {
        // Sin la API, el router pasa un objeto suyo que se le parece.
        const { viewTransition } = event;
        arrival = viewTransition.finished.catch(() => {});
        transition = canCarry() && viewTransition instanceof ViewTransition ? viewTransition : null;
    });
    document.addEventListener("astro:after-swap", () => {
        if (transition) playCarry(transition);
        transition = null;
    });
}
