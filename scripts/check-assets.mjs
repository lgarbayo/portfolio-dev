// Avisos de assets que el sitio espera pero todavía no están.
//
// No rompe el build: el sitio funciona sin ellos —la imagen social cae en el
// genérico— pero conviene que se vea,
// o se despliega con un hueco y nadie se entera hasta que alguien lo mira.
import { existsSync } from "node:fs";
import { join } from "node:path";

const expected = [
    { path: "cv-en.pdf", why: "el CV en inglés del visor de Contacto" },
    { path: "cv-es.pdf", why: "el CV en castellano del visor de Contacto" },
    // Se rehace a mano cuando cambia la portada: una captura del hero en en/ a
    // 1920x1008 —la proporción de la tarjeta, pero grande, porque a 1200x630 la
    // columna del saludo ocupa tanto alto que las fichas se le montan encima—
    // reducida a 1200x630. En JPEG y no en PNG: es una imagen fotográfica, y
    // así son 50 KB en vez de 300, que es el umbral donde algunos clientes
    // dejan de generar la vista previa.
    //
    // En en/ y no en es/ porque el idioma por defecto es el inglés: tanto la
    // raíz como el canonical llevan ahí, así que el título y la descripción que
    // acompañan a la tarjeta salen en inglés y la imagen tiene que ir a juego.
    { path: "og-image.jpg", why: "imagen de previsualización al compartir enlaces" },
    { path: "favicon-32.png", why: "el icono de la pestaña" },
    { path: "favicon-96.png", why: "el icono que enseñan los buscadores" },
    { path: "favicon.ico", why: "el icono para quien lo pide sin mirar la página" },
    { path: "fonts/departure-mono.woff2", why: "la fuente pixelada de títulos y etiquetas" },
    { path: "assets/ui/gate-intro.mp4", why: "la intro que se ve entre la bienvenida y la portada" },
    { path: "assets/ui/gate-intro-dark.mp4", why: "la misma intro en negativo, para el tema oscuro" },
    { path: "assets/ui/luis-bn.webp", why: "la foto en blanco y negro de «Sobre mí»" },
    ...[
        "agentic-smart-health",
        "gdg-gal",
        "mecena",
        "payperphase",
        "pepon-bot",
        "product-walkthrough-video",
        "seed-algorithm",
        "taiafox",
    ].map((slug) => ({ path: `assets/projects/clips/${slug}.mp4`, why: "el vídeo de su tarjeta en Proyectos" })),
    { path: "assets/ui/links-qr.svg", why: "el QR de la cabecera; se genera con scripts/make-links-qr.mjs" },
];

const missing = expected.filter(({ path }) => !existsSync(join("public", path)));

if (missing.length === 0) {
    console.log("check-assets: todos los assets esperados están.");
} else {
    console.log("\ncheck-assets: faltan assets (el sitio funciona igual)\n");
    for (const { path, why } of missing) {
        console.log(`  · public/${path} — ${why}`);
    }
    console.log("");
}
