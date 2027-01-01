import { keyboardIsClaimed } from "./shortcuts";
import { track } from "./analytics";
import type { GameHandle } from "@/game/host";
import { isPadButton, type PadButton } from "@/game/pad";
import type { GameTexts } from "@/game/texts";

/**
 * Teclas que, además de mover el juego (eso lo hace Phaser por su cuenta), hunden
 * en la carcasa el botón equivalente. Es sólo eco visual, y sólo para teclas que
 * hacen lo mismo que su botón en todas las escenas (Enter, por ejemplo, empieza
 * en el menú pero no vuelve desde un mundo, como sí hace START).
 */
const KEY_TO_PAD: Record<string, PadButton> = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
    b: "b",
    B: "b",
};

/** Zona muerta de la cruceta, en fracción del radio. */
const DPAD_DEADZONE = 0.28;

/**
 * Modo juego: launcher, overlay y ciclo de vida de la instancia.
 *
 * Phaser NO se importa aquí arriba. Entra por `await import()` dentro del
 * handler del clic, que es lo que mantiene el motor fuera del arranque de la
 * página — el objetivo entero de la migración. `scripts/assert-bundle-budget.mjs`
 * rompe el build si algún import estático lo devuelve al chunk de entrada.
 */

let handle: GameHandle | null = null;
/** El número de la última apertura: un juego que se pidió para otra ya no se monta. */
let lastOpening = 0;
let lastFocused: HTMLElement | null = null;
let cleanup: (() => void) | null = null;

export function initGameMode(): void {
    cleanup?.();

    const overlay = document.querySelector<HTMLElement>("[data-game-overlay]");
    const stage = document.querySelector<HTMLElement>("[data-game-stage]");
    const closeButton = document.querySelector<HTMLElement>("[data-game-close]");
    if (!overlay || !stage || !closeButton) return;

    const loadingEl = overlay.querySelector<HTMLElement>("[data-game-loading]");
    const errorEl = overlay.querySelector<HTMLElement>("[data-game-error]");
    const retryButton = overlay.querySelector<HTMLElement>("[data-game-retry]");

    const isOpen = () => overlay.hasAttribute("data-open");

    // --- Mando de la carcasa ---

    const dpad = overlay.querySelector<HTMLElement>("[data-pad-dpad]");
    const padButtons = new Map<PadButton, HTMLElement>();
    overlay.querySelectorAll<HTMLElement>("[data-pad]").forEach((element) => {
        const button = element.dataset.pad;
        if (isPadButton(button)) padButtons.set(button, element);
    });

    // Qué fuentes mantienen pulsado cada botón: un puntero, una tecla o ambos.
    // Hay dos cuentas: `holders` decide lo que se ve hundido en la carcasa y
    // `gameHolders` lo que recibe el juego (sólo punteros; el teclado ya llega a
    // Phaser por su lado). Mezcladas en una sola, soltar un ratón mientras la
    // tecla seguía pulsada dejaba el botón pegado dentro del juego.
    const holders = new Map<PadButton, Set<string>>();
    const gameHolders = new Map<PadButton, Set<string>>();

    const sourcesOf = (map: Map<PadButton, Set<string>>, button: PadButton) => {
        let set = map.get(button);
        if (!set) map.set(button, (set = new Set()));
        return set;
    };

    const renderDpad = () => {
        if (!dpad) return;
        const held = (button: PadButton) => (holders.get(button)?.size ?? 0) > 0;
        const h = held("left") ? "left" : held("right") ? "right" : "";
        const v = held("up") ? "up" : held("down") ? "down" : "";
        h ? dpad.setAttribute("data-h", h) : dpad.removeAttribute("data-h");
        v ? dpad.setAttribute("data-v", v) : dpad.removeAttribute("data-v");
    };

    const setHeld = (button: PadButton, source: string, held: boolean, { toGame = true } = {}) => {
        const shown = sourcesOf(holders, button);
        const wasShown = shown.size > 0;
        held ? shown.add(source) : shown.delete(source);
        if (wasShown !== shown.size > 0) {
            padButtons.get(button)?.toggleAttribute("data-pressed", shown.size > 0);
            renderDpad();
        }

        const sent = sourcesOf(gameHolders, button);
        const wasSent = sent.size > 0;
        if (held && toGame) sent.add(source);
        else if (!held) sent.delete(source);
        if (wasSent !== sent.size > 0) handle?.setPadButton(button, sent.size > 0);
    };

    const releaseAll = () => {
        holders.forEach((sources, button) => {
            sources.clear();
            padButtons.get(button)?.removeAttribute("data-pressed");
        });
        gameHolders.forEach((sources, button) => {
            if (sources.size > 0) handle?.setPadButton(button, false);
            sources.clear();
        });
        renderDpad();
    };

    // Capturar el puntero hace que soltar fuera del botón también lo suelte. Si
    // el puntero ya no está activo (se levantó en el mismo frame), no pasa nada.
    const capture = (element: HTMLElement, event: PointerEvent) => {
        try {
            element.setPointerCapture(event.pointerId);
        } catch {
            /* puntero ya inactivo */
        }
    };

    const buzz = (event: PointerEvent) => {
        if (event.pointerType === "touch") navigator.vibrate?.(8);
    };

    // --- Cuadros de diálogo de cada mundo (GameModals) ---

    const openModal = () => document.querySelector<HTMLElement>(".portfolio-modal.open");

    /** Cierra el cuadro y, si el foco estaba dentro, lo devuelve a la consola. */
    const closeModal = (modal: HTMLElement | null) => {
        if (!modal) return;
        const hadFocus = modal.contains(document.activeElement);
        modal.classList.remove("open");
        if (hadFocus && isOpen()) closeButton.focus({ preventScroll: true });
    };

    /** Cerrados no bajan ni su foto ni su letra: se piden con el juego, para que
        estén cuando salga el primero. */
    const warmModals = () => {
        overlay
            .querySelectorAll<HTMLImageElement>(".portfolio-modal img")
            .forEach((image) => (image.loading = "eager"));
        document.fonts.load("1em Inter").catch(() => {});
    };

    // El juego abre los cuadros añadiendo `.open` desde la escena; aquí se
    // observa para llevar el foco dentro (lector de pantalla, y Enter cierra).
    const modalObserver = new MutationObserver((records) => {
        handle?.setKeyboardCapture(!openModal());
        for (const record of records) {
            const modal = record.target as HTMLElement;
            const opened = modal.classList.contains("open") && !(record.oldValue ?? "").split(" ").includes("open");
            if (opened) modal.querySelector<HTMLElement>("[data-close]")?.focus({ preventScroll: true });
        }
    });
    overlay.querySelectorAll(".portfolio-modal").forEach((modal) =>
        modalObserver.observe(modal, { attributes: true, attributeFilter: ["class"], attributeOldValue: true }),
    );

    // Botones sueltos (A, B, START, SELECT): el puntero se captura al pulsar, de
    // modo que soltar fuera del botón también lo suelta.
    const onButtonDown = (event: PointerEvent) => {
        const element = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-pad]");
        const button = element?.dataset.pad;
        if (!element || !isPadButton(button) || element.closest("[data-pad-dpad]")) return;
        event.preventDefault();
        capture(element, event);
        buzz(event);

        const modal = openModal();
        if (modal && (button === "a" || button === "b" || button === "start")) {
            // Se hunde en la carcasa, pero la pulsación es del cuadro, no del
            // juego: si no, el A que lo cierra haría además saltar al personaje.
            setHeld(button, `pointer:${event.pointerId}`, true, { toGame: false });
            closeModal(modal);
            return;
        }

        setHeld(button, `pointer:${event.pointerId}`, true);
    };

    const onButtonUp = (event: PointerEvent) => {
        const element = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-pad]");
        const button = element?.dataset.pad;
        if (!element || !isPadButton(button) || element.closest("[data-pad-dpad]")) return;
        setHeld(button, `pointer:${event.pointerId}`, false);
    };

    // Cruceta: una sola superficie. La dirección sale de dónde está el dedo
    // respecto al centro, así se puede deslizar de un lado a otro sin levantarlo
    // y las diagonales (correr y saltar) funcionan.
    const dpadPointers = new Set<number>();

    const dpadDirections = (event: PointerEvent): PadButton[] => {
        if (!dpad) return [];
        const rect = dpad.getBoundingClientRect();
        const radius = rect.width / 2;
        const x = (event.clientX - rect.left - radius) / radius;
        const y = (event.clientY - rect.top - rect.height / 2) / radius;
        const directions: PadButton[] = [];
        if (Math.abs(x) > DPAD_DEADZONE && Math.abs(x) > Math.abs(y) * 0.45) directions.push(x < 0 ? "left" : "right");
        if (Math.abs(y) > DPAD_DEADZONE && Math.abs(y) > Math.abs(x) * 0.45) directions.push(y < 0 ? "up" : "down");
        return directions;
    };

    const applyDpad = (event: PointerEvent) => {
        const source = `pointer:${event.pointerId}`;
        const active = dpadPointers.has(event.pointerId) ? dpadDirections(event) : [];
        (["up", "down", "left", "right"] as const).forEach((direction) =>
            setHeld(direction, source, active.includes(direction)),
        );
    };

    const onDpadDown = (event: PointerEvent) => {
        if (!dpad) return;
        event.preventDefault();
        capture(dpad, event);
        dpadPointers.add(event.pointerId);
        buzz(event);
        applyDpad(event);
    };

    const onDpadMove = (event: PointerEvent) => {
        if (dpadPointers.has(event.pointerId)) applyDpad(event);
    };

    const onDpadUp = (event: PointerEvent) => {
        if (!dpadPointers.delete(event.pointerId)) return;
        applyDpad(event);
    };

    // Una pulsación larga en móvil no debe abrir el menú contextual ni
    // seleccionar texto de la carcasa.
    const onContextMenu = (event: Event) => {
        if ((event.target as HTMLElement | null)?.closest("[data-console]")) event.preventDefault();
    };

    // Eco del teclado en la carcasa.
    const onKeyEcho = (event: KeyboardEvent) => {
        const button = KEY_TO_PAD[event.key];
        if (!button) return;
        const pressed = event.type === "keydown" && isOpen();
        if (pressed && openModal()) return;
        setHeld(button, `key:${event.key.toLowerCase()}`, pressed, { toGame: false });
    };

    const showOverlay = () => {
        overlay.setAttribute("data-open", "");
        overlay.setAttribute("aria-hidden", "false");
        document.body.setAttribute("data-scroll-locked", "");
        closeButton.focus();
    };

    const hideOverlay = ({ restoreFocus = true } = {}) => {
        overlay.removeAttribute("data-open");
        overlay.setAttribute("aria-hidden", "true");
        document.body.removeAttribute("data-scroll-locked");

        releaseAll();
        overlay.removeAttribute("data-game-state");
        handle?.destroy();
        handle = null;
        track("game_close");

        // Cualquier panel que el juego dejara abierto se cierra con él.
        document
            .querySelectorAll(".portfolio-modal.open")
            .forEach((modal) => modal.classList.remove("open"));

        // El foco vuelve a donde estaba: quien abrió con teclado no debe
        // aparecer al principio del documento al cerrar.
        if (restoreFocus) lastFocused?.focus();
        lastFocused = null;
    };

    const open = async ({ trigger = "pointer" } = {}) => {
        if (isOpen()) return;
        const opening = ++lastOpening;

        // Se cuenta la apertura y, aparte, cuánto tardó en estar jugable:
        // Phaser entra por import dinámico y es el bulto más grande del
        // sitio, así que ese tiempo es el que decide si alguien espera.
        track("game_open", { game_trigger: trigger });
        const started = performance.now();

        lastFocused = document.activeElement as HTMLElement | null;
        errorEl && (errorEl.hidden = true);
        loadingEl && (loadingEl.hidden = false);
        overlay.setAttribute("data-game-state", "loading");
        showOverlay();

        try {
            const { mountGame } = await import("@/game/host");
            // Se ha cerrado mientras llegaba: montarlo ahora lo dejaría andando sin que se
            // vea, y la próxima vez habría dos.
            if (opening !== lastOpening || !isOpen()) return;
            const texts = JSON.parse(overlay.dataset.gameTexts!) as GameTexts;
            handle = mountGame(stage, { texts });
            overlay.setAttribute("data-game-state", "ready");
            warmModals();
            track("game_ready", { load_ms: Math.round(performance.now() - started) });
        } catch (error) {
            if (opening !== lastOpening || !isOpen()) return;
            console.error("No se pudo cargar el juego:", error);
            track("game_error");
            overlay.setAttribute("data-game-state", "error");
            // La página de debajo sigue entera: sólo falló esta capa.
            errorEl && (errorEl.hidden = false);
        }
        loadingEl && (loadingEl.hidden = true);
    };

    /**
     * Cerrar respeta la jerarquía del propio juego: de un mundo se vuelve al
     * menú, y sólo desde el menú se cierra el overlay.
     */
    const closeOrReturn = () => {
        if (handle?.returnToMenu()) return;
        hideOverlay();
    };

    // --- Aperturas ---

    const onOpenClick = (event: Event) => {
        const trigger = (event.target as HTMLElement | null)?.closest("[data-open-game]");
        if (!trigger) return;
        event.preventDefault();
        void open();
    };

    const onKeydown = (event: KeyboardEvent) => {
        if (isOpen()) {
            if (event.key === "Escape") {
                // Si hay un panel de información abierto, Escape lo cierra a él
                // primero: siempre se cierra la capa de más arriba.
                const modal = openModal();
                if (modal) {
                    closeModal(modal);
                    return;
                }
                event.preventDefault();
                closeOrReturn();
            }
            return;
        }

        // `G` abre el juego desde cualquier punto de la página, salvo mientras
        // se escribe en un campo.
        if (event.key.toLowerCase() === "g" && !keyboardIsClaimed(event.target)) {
            event.preventDefault();
            void open({ trigger: "keyboard" });
        }
    };

    // Enter, aparte del clic que el navegador saca de él: así consta que se abrió
    // con el teclado. Si se queda pulsado, el menú descarta la repetición.
    const onEnterDown = (event: KeyboardEvent) => {
        if (event.key !== "Enter" || isOpen() || keyboardIsClaimed(event.target)) return;
        const trigger = (event.target as HTMLElement | null)?.closest("[data-open-game]");
        if (!trigger) return;
        event.preventDefault();
        void open({ trigger: "keyboard" });
    };

    // --- Cierre ---

    // Un toque que empieza en la ✕ no puede acabar en el juego. Se bloquea la
    // entrada del juego desde `pointerdown` y se suelta un poco después del
    // `pointerup`, ya procesado el clic.
    const onClosePointerDown = (event: Event) => {
        event.stopPropagation();
        event.preventDefault();
        handle?.setInputBlocked(true);
    };

    const releaseBlock = (event: Event) => {
        event.stopPropagation();
        setTimeout(() => handle?.setInputBlocked(false), 50);
    };

    const onCloseClick = (event: Event) => {
        event.stopPropagation();
        const modal = openModal();
        if (modal) closeModal(modal);
        else closeOrReturn();
        setTimeout(() => handle?.setInputBlocked(false), 50);
    };

    const onRetry = () => {
        errorEl && (errorEl.hidden = true);
        hideOverlay();
        void open();
    };

    // --- Panel de información: cerrar ---

    const onModalClose = (event: Event) => {
        const target = event.target as HTMLElement | null;

        // «Ver la sección en la web»: se sale del juego y el enlace sigue su
        // curso hasta la página de la sección.
        if (target?.closest("[data-game-exit]")) {
            hideOverlay({ restoreFocus: false });
            return;
        }

        const button = target?.closest<HTMLElement>("[data-close]");
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        closeModal(document.getElementById(button.dataset.close!));
    };

    document.addEventListener("click", onOpenClick);
    document.addEventListener("keydown", onKeydown);
    document.addEventListener("keydown", onEnterDown);
    closeButton.addEventListener("pointerdown", onClosePointerDown);
    closeButton.addEventListener("pointerup", releaseBlock);
    closeButton.addEventListener("pointercancel", releaseBlock);
    closeButton.addEventListener("click", onCloseClick);
    retryButton?.addEventListener("click", onRetry);
    overlay.addEventListener("click", onModalClose);
    overlay.addEventListener("pointerdown", onButtonDown);
    overlay.addEventListener("pointerup", onButtonUp);
    overlay.addEventListener("pointercancel", onButtonUp);
    overlay.addEventListener("contextmenu", onContextMenu);
    dpad?.addEventListener("pointerdown", onDpadDown);
    dpad?.addEventListener("pointermove", onDpadMove);
    dpad?.addEventListener("pointerup", onDpadUp);
    dpad?.addEventListener("pointercancel", onDpadUp);
    document.addEventListener("keydown", onKeyEcho);
    document.addEventListener("keyup", onKeyEcho);
    window.addEventListener("blur", releaseAll);

    cleanup = () => {
        document.removeEventListener("click", onOpenClick);
        document.removeEventListener("keydown", onKeydown);
        document.removeEventListener("keydown", onEnterDown);
        closeButton.removeEventListener("pointerdown", onClosePointerDown);
        closeButton.removeEventListener("pointerup", releaseBlock);
        closeButton.removeEventListener("pointercancel", releaseBlock);
        closeButton.removeEventListener("click", onCloseClick);
        retryButton?.removeEventListener("click", onRetry);
        overlay.removeEventListener("click", onModalClose);
        overlay.removeEventListener("pointerdown", onButtonDown);
        overlay.removeEventListener("pointerup", onButtonUp);
        overlay.removeEventListener("pointercancel", onButtonUp);
        overlay.removeEventListener("contextmenu", onContextMenu);
        dpad?.removeEventListener("pointerdown", onDpadDown);
        dpad?.removeEventListener("pointermove", onDpadMove);
        dpad?.removeEventListener("pointerup", onDpadUp);
        dpad?.removeEventListener("pointercancel", onDpadUp);
        document.removeEventListener("keydown", onKeyEcho);
        document.removeEventListener("keyup", onKeyEcho);
        window.removeEventListener("blur", releaseAll);
        modalObserver.disconnect();
        lastOpening++;
        handle?.destroy();
        handle = null;
        cleanup = null;
    };
}
