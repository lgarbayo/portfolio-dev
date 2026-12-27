import type Phaser from "phaser";
import type { GameTexts } from "./texts";

/** Lo que comparten las escenas al escribir encima del lienzo. */

export const textsOf = (scene: Phaser.Scene) => scene.registry.get("texts") as GameTexts;

/** Con el dedo, los mandos son los de la carcasa. La misma pregunta que hace el CSS. */
export const byTouch = () => window.matchMedia("(hover: none) and (pointer: coarse)").matches;

/**
 * Cuánto hay que agrandar un texto para que se lea: los 1280 píxeles del lienzo se
 * ven a unos 640 en un ordenador y a 300 en un móvil de pie. Nunca lo encoge.
 */
export const legible = (scene: Phaser.Scene) =>
    Math.max(1, Math.min(1.8, (scene.scale.width * 0.5) / (scene.scale.displaySize.width || scene.scale.width)));
