import { GA_ID, initAnalytics, track } from "./analytics";

/**
 * Consentimiento de analítica.
 *
 * El sitio se sirve desde España, así que medir necesita un sí explícito. Hasta
 * que llega no se carga nada de Google: ni gtag ni sus pings sin cookies, que el
 * modo de consentimiento sí mandaría. El aviso dice «apagado mientras no digas
 * que sí» y tiene que ser verdad. A cambio, quien rechaza o no contesta no se
 * cuenta.
 *
 * Lo de publicidad no se pregunta porque no se usa: `ad_storage`,
 * `ad_user_data` y `ad_personalization` se quedan denegados para siempre. Un
 * banner que pide menos es un banner que se lee.
 *
 * La decisión se guarda en `localStorage` y no en una cookie a propósito: una
 * cookie propia para recordar que no quieres cookies es exactamente el chiste
 * que no queremos hacer.
 */

/** También la lee el script en línea de `ConsentBanner.astro`. */
export const CONSENT_KEY = "analytics-consent";

export type ConsentDecision = "granted" | "denied";

/** Lo que se decidió, o `null` si aún no se ha preguntado. */
export function readConsent(): ConsentDecision | null {
    try {
        const stored = localStorage.getItem(CONSENT_KEY);
        return stored === "granted" || stored === "denied" ? stored : null;
    } catch {
        // Modo privado o almacenamiento bloqueado: se pregunta cada vez, que es
        // lo conservador. Nunca se da por concedido lo que no se pudo leer.
        return null;
    }
}

function storeConsent(decision: ConsentDecision): void {
    try {
        localStorage.setItem(CONSENT_KEY, decision);
    } catch {
        // Se pierde al recargar; la decisión de esta sesión sí se respeta.
    }
}

export function setConsent(decision: ConsentDecision): void {
    storeConsent(decision);
    if (decision !== "granted") return;
    // La página en la que se acepta cuenta: la medición empieza aquí mismo.
    initAnalytics();
    track("consent_decision", { consent_decision: decision });
}

let cleanup: (() => void) | null = null;

/**
 * Cablea el banner mientras no haya decisión.
 *
 * Destaparlo ya lo ha hecho su propio script en línea (`ConsentBanner.astro`),
 * que también guarda una pulsación hecha antes de que llegue este módulo. Aquí
 * se repite para lo que aquel no cubre, y se arranca la medición al aceptar.
 */
export function initConsentBanner(): void {
    cleanup?.();

    // La comprobación del ID va primero, y el orden importa: sin él la constante
    // vale `undefined` en tiempo de compilación y el empaquetador se lleva por
    // delante todo lo que viene después. Con el `querySelector` por delante no
    // podría, y este módulo entra en el chunk de arranque de las 27 páginas.
    if (!GA_ID) return;

    const banner = document.querySelector<HTMLElement>("[data-consent-banner]");
    if (!banner) return;

    if (readConsent() !== null) {
        banner.hidden = true;
        return;
    }

    banner.hidden = false;

    const onClick = (event: Event) => {
        const button = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-consent]");
        if (!button) return;
        const decision = button.dataset.consent;
        if (decision !== "granted" && decision !== "denied") return;
        setConsent(decision);
        banner.hidden = true;
    };

    banner.addEventListener("click", onClick);

    cleanup = () => {
        banner.removeEventListener("click", onClick);
        cleanup = null;
    };
}
