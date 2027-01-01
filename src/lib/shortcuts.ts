/**
 * Cuándo no puede saltar un atajo de teclado.
 *
 * Los que hay, `Escape` y la `G` del modo juego, los lleva `game-mode.ts`, porque
 * dependen de si el juego está abierto.
 */

function isTypingTarget(target: EventTarget | null): boolean {
    const element = target as HTMLElement | null;
    if (!element) return false;
    return (
        element.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName)
    );
}

/**
 * ¿Hay algo que esté reclamando el teclado para sí? Quien escribe, el teclado de
 * Skills, que usa las mismas letras, y la pantalla de bienvenida: mientras
 * está delante, tampoco la G del juego.
 */
export function keyboardIsClaimed(target: EventTarget | null): boolean {
    return (
        isTypingTarget(target) ||
        document.body.hasAttribute("data-scene-keyboard") ||
        document.documentElement.hasAttribute("data-gate")
    );
}
