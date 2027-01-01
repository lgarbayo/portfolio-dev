import { dropLoading } from "./page-loading";
import { isSheetAddress, showAddress } from "./sheets";

/**
 * «Atrás» y «adelante» cuando no hay que cambiar de página.
 *
 * El router de Astro, cada vez que se pulsan, pide la página entera y la cambia. Sobra
 * en dos casos, y entonces aquí se le quita el aviso: abrir o cerrar una ventana de la
 * sección en la que se está, y volver a la página que sigue puesta porque la siguiente
 * todavía no había llegado.
 */
let installed = false;
/** La página que está puesta. */
let shown = "";

export function initHistory(): void {
    if (installed) return;
    installed = true;
    shown = location.pathname;
    document.addEventListener("astro:after-swap", () => (shown = location.pathname));

    // En captura: va antes que el del router, que está en el mismo sitio.
    window.addEventListener(
        "popstate",
        (event) => {
            const windows = isSheetAddress();
            if (!windows && location.pathname !== shown) return;
            const loading = dropLoading();
            // Ya se estaba cambiando de página: que la cambie otra vez el router.
            if (loading === "arrived") return;
            // Un ancla de la misma página es cosa suya.
            if (loading === "none" && !windows) return;

            event.stopImmediatePropagation();
            if (windows) showAddress();
            if (loading === "dropped" && history.state) scrollTo(history.state.scrollX, history.state.scrollY);
        },
        { capture: true },
    );
}
