/**
 * Visor del CV: abre el PDF en un `<dialog>` nativo.
 *
 * Lo nativo hace el trabajo aburrido —fondo modal, Escape, foco atrapado y
 * devuelto al botón que abrió— así que aquí sólo queda decidir qué PDF entra y
 * cuándo se suelta.
 *
 * El `src` del visor se pone al abrir y se quita al cerrar. Dejarlo puesto
 * mantiene el PDF cargado en memoria por cada apertura, y en móvil eso se nota.
 */

import { track } from "./analytics";

let cleanup: (() => void) | null = null;

export function initCvViewer(): void {
    cleanup?.();

    const dialog = document.querySelector<HTMLDialogElement>("[data-cv-dialog]");
    if (!dialog) return;

    const frame = dialog.querySelector<HTMLIFrameElement>("[data-cv-frame]");
    const title = dialog.querySelector<HTMLElement>("[data-cv-title]");
    const download = dialog.querySelector<HTMLAnchorElement>("[data-cv-download]");
    const newTab = dialog.querySelector<HTMLAnchorElement>("[data-cv-tab]");
    if (!frame) return;

    // Hasta que el visor pinta el PDF, el hueco lleva la placa de carga.
    const onFrameLoad = () => frame.classList.remove("skeleton");

    const open = (href: string, label: string) => {
        // El idioma del PDF va en el evento: es la única señal de qué
        // versión del CV se pide de verdad, y hay tres.
        track("cv_open", { cv_label: label });

        // Chrome en Android no enseña un PDF dentro de la página: el visor saldría vacío.
        // Se le da directamente, y lo abre o lo descarga él.
        if (navigator.pdfViewerEnabled === false) {
            window.open(href, "_blank", "noopener");
            return;
        }

        frame.classList.add("skeleton");
        frame.src = href;
        if (title) title.textContent = label;
        download?.setAttribute("href", href);
        newTab?.setAttribute("href", href);
        // Los dos botones ya se cuentan solos con su `data-track`; lo que les
        // falta es de qué CV hablan, y eso sólo se sabe al abrir.
        if (download) download.dataset.trackCvLabel = label;
        if (newTab) newTab.dataset.trackCvLabel = label;
        dialog.showModal();
    };

    const close = () => {
        dialog.close();
    };

    const onClick = (event: Event) => {
        const trigger = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-cv-open]");
        if (trigger) {
            open(trigger.dataset.cvOpen!, trigger.dataset.cvLabel ?? "");
            return;
        }

        if ((event.target as HTMLElement | null)?.closest("[data-cv-close]")) close();
    };

    // Pinchar fuera del contenido cierra. El diálogo ocupa toda su caja, así que
    // "fuera" es el propio `<dialog>`: cualquier clic que no venga de dentro.
    const onDialogClick = (event: MouseEvent) => {
        if (event.target === dialog) close();
    };

    // Al cerrar —por Escape, por el botón o por el fondo— se suelta el PDF.
    const onClose = () => {
        frame.classList.remove("skeleton");
        frame.removeAttribute("src");
    };

    document.addEventListener("click", onClick);
    dialog.addEventListener("click", onDialogClick);
    dialog.addEventListener("close", onClose);
    frame.addEventListener("load", onFrameLoad);

    cleanup = () => {
        document.removeEventListener("click", onClick);
        dialog.removeEventListener("click", onDialogClick);
        dialog.removeEventListener("close", onClose);
        frame.removeEventListener("load", onFrameLoad);
        if (dialog.open) dialog.close();
        cleanup = null;
    };
}
