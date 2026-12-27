import { navigate } from "astro:transitions/client";
import { canCarry, playCarry, prepareCarry } from "./carry";

/**
 * El mismo muñeco que trae las páginas (`carry.ts`), para los saltos de ancla
 * dentro de una: el nombre de la cabecera, del índice a la portada.
 *
 * Aquí no cambia la página, sólo el sitio: la hoja que trae es la misma, ya en el
 * destino. El scroll normal —rueda, táctil, teclado— no se toca; esto sólo se mete
 * cuando el visitante pide ir a un sitio concreto.
 *
 * El historial lo lleva el ClientRouter de Astro (`navigate`), que es quien tiene
 * que entender luego el botón atrás. Asignar `location.hash` crea una entrada
 * sin su marca, y él las pasa por alto: volviendo del blog a una de ellas cambiaba
 * la dirección y la página no.
 */

let installed = false;

export function initSectionTransition(): void {
    // El listener vive en `document` y está delegado: sobrevive a los cambios
    // de página del router, así que se instala una sola vez por sesión.
    if (installed) return;
    installed = true;

    // En captura, y esto no es un detalle: el ClientRouter de Astro se engancha
    // a los clics de *todos* los enlaces del mismo origen, anclas incluidas, y
    // llama a `preventDefault()` en su turno. La fase de captura corre antes que
    // cualquier listener de burbuja, así que llegamos primero; Astro se
    // encuentra el evento ya prevenido y se aparta solo.
    //
    // Lo que no se hace es `stopPropagation()`: hay más quien escucha los clics en
    // enlaces (la analítica, el idioma elegido, el juego al cerrarse).
    document.addEventListener("click", onClick, { capture: true });
}

function onClick(event: MouseEvent): void {
    // Sólo el clic primario y sin modificadores: ctrl/cmd/shift abren en otra
    // pestaña o ventana, y ahí no hay nada que animar.
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const link = (event.target as Element | null)?.closest?.("a");
    if (!(link instanceof HTMLAnchorElement)) return;
    if (link.hasAttribute("download")) return;
    if (link.target && link.target !== "_self") return;
    // El salto al contenido es una ayuda de teclado: tiene que llevar donde
    // dice ya, sin medio segundo de animación por delante.
    if (link.classList.contains("skip-link")) return;

    const target = sameDocumentTarget(link);
    if (!target) return;

    event.preventDefault();
    jump(link.hash, target);
}

/**
 * El destino del enlace si apunta a un elemento de esta misma página. Un ancla
 * que además cambia de ruta es una navegación de verdad y es cosa del router.
 */
function sameDocumentTarget(link: HTMLAnchorElement): HTMLElement | null {
    if (!link.hash || link.hash === "#") return null;
    if (link.origin !== location.origin) return null;
    if (link.pathname !== location.pathname || link.search !== location.search) return null;

    const id = decodeURIComponent(link.hash.slice(1));
    return document.getElementById(id);
}

function jump(hash: string, target: HTMLElement): void {
    if (!canCarry()) {
        goTo(hash, target);
        return;
    }

    prepareCarry();
    const transition = document.startViewTransition(() => {
        goTo(hash, target);
        playCarry(transition);
    });
    // Otro cambio por medio la corta: el salto ya está hecho.
    transition.ready.catch(() => {});
}

function goTo(hash: string, target: HTMLElement): void {
    // Volver a asignar el hash que ya está puesto no mueve nada ni añade
    // historial, así que ese caso se resuelve a mano.
    if (location.hash === hash) target.scrollIntoView();
    else void navigate(hash);

    focusTarget(target);
}

/**
 * Deja el foco en la sección de destino, que es lo que habría hecho el salto de
 * ancla nativo. Sin esto el foco se queda en el enlace del header y el
 * siguiente Tab sigue por la cabecera en vez de entrar en lo que se acaba de abrir.
 */
function focusTarget(target: HTMLElement): void {
    if (!target.hasAttribute("tabindex")) {
        target.setAttribute("tabindex", "-1");
        // El tabindex prestado se devuelve: una sección no debería quedarse
        // como parada de foco para siempre.
        target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
    }

    target.focus({ preventScroll: true });
}
