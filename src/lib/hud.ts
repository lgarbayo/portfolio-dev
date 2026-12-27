/** La hora de Madrid en la barra de abajo. Lo demás ya viene en el HTML (`Hud.astro`). */

let clock = 0;

const timeFormat = new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Madrid",
});

export function initHud(): void {
    destroyHud();
    const clockEl = document.querySelector<HTMLElement>("[data-hud-clock]");
    if (!clockEl) return;

    const tick = () => {
        clockEl.textContent = timeFormat.format(new Date());
    };
    tick();
    clock = window.setInterval(tick, 30_000);
}

export function destroyHud(): void {
    window.clearInterval(clock);
    clock = 0;
}
