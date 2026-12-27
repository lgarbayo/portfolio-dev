import { copyText } from "./copy-text";
import type { ContactWorld } from "./contact-world";
import { gateOpened } from "./gate";
import { pageArrived } from "./page-transition";
import { prefersReducedMotion } from "./reduced-motion";

/**
 * Contacto: copiar el correo con un clic y poner en marcha el mundo.
 *
 * El mundo ya está dibujado en el HTML; lo que lo mueve se carga al acercarse a la
 * pantalla y después de la bienvenida. Con movimiento reducido también se gira y se
 * señala, pero sin carreras: el muñeco aparece en el sitio.
 */

/** Lo que se queda puesto el «Copiado». */
const COPIED_MS = 2400;
/** Lo que se le ve de lejos antes de echar a correr. */
const READY_MS = 500;

let teardown: (() => void) | null = null;

export function initContact(): void {
    destroyContact();
    const section = document.querySelector<HTMLElement>("[data-contact]");
    if (!section) return;

    const abort = new AbortController();
    const { signal } = abort;
    let world: ContactWorld | null = null;
    let reset = 0;
    let start = 0;

    // --- Copiar el correo ---

    const button = section.querySelector<HTMLButtonElement>("[data-copy]");
    const status = button?.querySelector<HTMLElement>("[data-copy-status]");
    const address = button?.querySelector<HTMLElement>("[data-copy-text]");
    if (button && status && address) {
        const idle = status.textContent;
        const settle = () => {
            button.removeAttribute("data-state");
            status.textContent = idle;
        };
        button.addEventListener("click", async () => {
            const copied = await copyText(button.dataset.copy!);
            if (signal.aborted) return;
            window.clearTimeout(reset);
            button.dataset.state = copied ? "copied" : "failed";
            status.textContent = (copied ? status.dataset.copied : status.dataset.failed)!;
            if (copied) {
                world?.cheer();
                reset = window.setTimeout(settle, COPIED_MS);
            } else {
                // No se deja: el correo queda seleccionado, a falta de Ctrl+C.
                window.getSelection()?.selectAllChildren(address);
                button.addEventListener("blur", settle, { once: true, signal });
            }
        }, { signal });
    }

    // --- El mundo ---

    const stage = section.querySelector<HTMLElement>("[data-world]");
    const hint = section.querySelector<HTMLElement>("[data-world-hint]");
    const near = new IntersectionObserver(
        async (entries, self) => {
            if (!stage || !entries.some((entry) => entry.isIntersecting)) return;
            self.disconnect();
            await gateOpened();
            if (signal.aborted) return;
            const { createContactWorld } = await import("./contact-world");
            if (signal.aborted) return;
            world = await createContactWorld(stage, prefersReducedMotion(), signal);
            if (!world) return;
            // Ya se puede girar: deja de ser una imagen.
            stage.tabIndex = 0;
            stage.setAttribute("role", "application");
            for (const type of ["pointerdown", "keydown"]) stage.addEventListener(type, () => hint?.setAttribute("data-done", ""), { once: true, signal });
            // Mientras le traen la página no se le vería: sale cuando ya está puesta.
            await pageArrived();
            if (!signal.aborted) start = window.setTimeout(() => world?.arrive(), READY_MS);
        },
        { rootMargin: "300px" },
    );
    if (stage) near.observe(stage);

    teardown = () => {
        abort.abort();
        near.disconnect();
        window.clearTimeout(reset);
        window.clearTimeout(start);
        world?.destroy();
    };
}

export function destroyContact(): void {
    teardown?.();
    teardown = null;
}
