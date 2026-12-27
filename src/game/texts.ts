/**
 * Lo que dice el lienzo, en el idioma de la página: lo escribe `GameOverlay.astro`
 * en `data-game-texts` y llega a las escenas por el registro. Sin Phaser.
 */
export interface GameTexts {
    loading: string;
    credits: string;
    menuHint: { keys: string; touch: string };
    worldHint: { keys: string; touch: string };
    /** El nombre de cada mundo, por su `id`. */
    worlds: Record<string, string>;
}
