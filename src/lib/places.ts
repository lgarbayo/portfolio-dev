/** El punto marcado en el mundo de Contacto: de dónde soy. */
export const home = { city: "Ourense", lat: 42.34, lon: -7.86 };

/** Lo que queda en el centro al llegar: la península un poco por encima. */
export const HOME_VIEW = { lat: 24, lon: -8 };

/**
 * De dónde sale corriendo al cargar la página, cada vez de uno: Nueva York, Río,
 * Ciudad del Cabo, Nairobi y Delhi. Lejos de casa, pero a la vista.
 */
export const departures = [
    { lat: 40.71, lon: -74.01 },
    { lat: -22.91, lon: -43.17 },
    { lat: -33.92, lon: 18.42 },
    { lat: -1.29, lon: 36.82 },
    { lat: 28.61, lon: 77.21 },
] as const;

/** «42.34° N, 7.86° W» */
export const coords = (lat: number, lon: number) =>
    `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? "W" : "E"}`;
