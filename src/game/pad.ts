/**
 * Mando de la consola: los botones de la carcasa que envuelve al juego.
 *
 * Este módulo no importa Phaser a propósito. Lo usan tanto las escenas como la
 * página (`lib/game-mode.ts`), y la página no puede arrastrar el motor a su
 * chunk de entrada —`scripts/assert-bundle-budget.mjs` rompe el build si pasa—.
 */

export type PadButton = "up" | "down" | "left" | "right" | "a" | "b" | "start" | "select";

export const PAD_BUTTONS: readonly PadButton[] = ["up", "down", "left", "right", "a", "b", "start", "select"];

/**
 * Evento de `game.events` que emite el host cada vez que un botón cambia de
 * estado: `(button: PadButton, pressed: boolean)`.
 */
export const PAD_EVENT = "pad";

export type PadState = Record<PadButton, boolean>;

export function createPadState(): PadState {
    return { up: false, down: false, left: false, right: false, a: false, b: false, start: false, select: false };
}

export function isPadButton(value: unknown): value is PadButton {
    return typeof value === "string" && (PAD_BUTTONS as readonly string[]).includes(value);
}
