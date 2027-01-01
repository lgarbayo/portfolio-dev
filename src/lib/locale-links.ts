/**
 * Cambiar de idioma no debería devolverte al principio.
 *
 * Los enlaces del selector se generan en build traduciendo la ruta, y la ruta no
 * sabe por dónde vas: en el índice, pulsar EN te dejaba en la portada, con la
 * página otra vez por levantar.
 *
 * El ancla se pone por adelantado, cada vez que se pasa de la portada al índice o
 * al revés, y no en el momento del clic: en el clic competiríamos con el router de
 * Astro por leer el `href` primero, y quién gana depende del orden en que se
 * registraron los listeners.
 */

import { translatePath, type Locale } from "@/i18n/config";
import { ADDRESS_EVENT, isSheetAddress } from "./sheets";

let stop: (() => void) | null = null;

export function initLocaleLinks(): void {
    stop?.();

    const links = [...document.querySelectorAll<HTMLAnchorElement>("[data-set-locale]")];
    if (links.length === 0) return;

    // La ruta traducida sin ancla es la base; el ancla se le añade y se le quita
    // encima, así que hay que guardarla antes de tocar nada.
    let bases = links.map((link) => [link, link.getAttribute("href") ?? ""] as const);
    const write = (hash: string) => {
        for (const [link, base] of bases) link.setAttribute("href", `${base}${hash}`);
    };

    // Fuera de la home manda la dirección: el apartado de un artículo, por ejemplo.
    const cover = document.querySelector<HTMLElement>("[data-hero]");
    const fromAddress = () => write(location.hash);
    // En la home, lo que se ve: el ancla con la que se llegó al índice sigue puesta
    // aunque se haya vuelto a la portada. Cuenta lo que cruza el centro.
    const observer = new IntersectionObserver(
        ([entry]) => write(entry!.isIntersecting ? "" : "#contents"),
        { rootMargin: "-50% 0px -50% 0px" },
    );

    // Al abrir o cerrar una ventana la dirección es otra (`sheets.ts`), y el idioma también la lleva.
    const fromSheet = () => {
        bases = links.map((link) => [link, translatePath(location.pathname, link.dataset.setLocale as Locale)] as const);
        write("");
    };
    document.addEventListener(ADDRESS_EVENT, fromSheet);

    if (cover) {
        observer.observe(cover);
    } else if (isSheetAddress()) {
        fromSheet();
    } else {
        fromAddress();
        window.addEventListener("hashchange", fromAddress);
    }

    stop = () => {
        observer.disconnect();
        document.removeEventListener(ADDRESS_EVENT, fromSheet);
        window.removeEventListener("hashchange", fromAddress);
        stop = null;
    };
}
