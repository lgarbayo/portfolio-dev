import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

/**
 * Punto único de entrada a GSAP.
 *
 * Sólo core y ScrollTrigger (decisión D15): es todo lo que necesita este sitio.
 *
 * Registrar el plugin una sola vez y en un módulo compartido evita que dos islas
 * lo registren por su cuenta y que GSAP entre dos veces en el bundle.
 */

gsap.registerPlugin(ScrollTrigger);

export { gsap, ScrollTrigger };
