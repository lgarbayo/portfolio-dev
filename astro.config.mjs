// @ts-check
import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import react from "@astrojs/react";
import { heavyChunksPlugin } from "./scripts/heavy-chunks-plugin.mjs";
import { keycapIconsPlugin } from "./scripts/keycap-icons-plugin.mjs";

// El `site` alimenta canonical, hreflang, sitemap y las URLs absolutas de Open
// Graph. Sin él Astro emite hosts equivocados en silencio.
export default defineConfig({
    site: "https://lgarbayo.com",

    // La barra flotante de Astro sólo existe en `astro dev` —nunca sale en el
    // build—, pero se planta encima de la esquina inferior y estorba para ver
    // la página mientras se trabaja.
    devToolbar: { enabled: false },

    // Sin `i18n` de Astro: los idiomas los lleva `src/i18n`, las rutas salen de
    // `[locale]/` y `/` elige el suyo (`pages/index.astro`). Con él puesto, en
    // local rechazaba lo que no tiene idioma delante, como `/links/`.

    integrations: [
        mdx(),
        // React sólo para Glisse (el Liquid Glass de Apple para la web, que no
        // existe fuera de React), de cara al rediseño. Va en islas: una página
        // que no use ningún componente de React no carga React.
        react(),
        sitemap({
            // `/` sólo redirige y `/404` no es contenido: ninguna de las dos es
            // una página que deba indexarse. La ventana del blog enseña la lista
            // de `/blog/`, que es la que va.
            filter: (page) => {
                const path = new URL(page).pathname;
                return path !== "/" && !path.startsWith("/404") && !path.endsWith("/press/blog/");
            },
            i18n: {
                defaultLocale: "en",
                // Los tres idiomas del sitio. Faltaba el gallego, y sin él sus
                // páginas iban al sitemap sin alternativas de idioma.
                locales: { en: "en-US", es: "es-ES", gl: "gl-ES" },
            },
        }),
    ],

    vite: {
        // Anota qué chunks llevan Phaser dentro; el build falla después si alguna
        // página los pide de entrada (ver assert-bundle-budget.mjs). El segundo
        // sirve los logos de las teclas, que se dibujan en el HTML de Stack.
        plugins: [heavyChunksPlugin(), keycapIconsPlugin()],
    },

    build: {
        inlineStylesheets: "auto",
    },
});
