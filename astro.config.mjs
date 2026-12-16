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

    i18n: {
        locales: ["en", "es"],
        defaultLocale: "en",
        routing: {
            // Ambos idiomas llevan prefijo: `/` queda como redirect que resuelve
            // idioma, y así no hay dos URLs para la misma página en inglés.
            prefixDefaultLocale: true,
            redirectToDefaultLocale: false,
        },
    },

    integrations: [
        mdx(),
        // React sólo para Glisse (el Liquid Glass de Apple para la web, que no
        // existe fuera de React), de cara al rediseño. Va en islas: una página
        // que no use ningún componente de React no carga React.
        react(),
        sitemap({
            // `/` sólo redirige y `/404` no es contenido: ninguna de las dos es
            // una página que deba indexarse.
            filter: (page) => {
                const path = new URL(page).pathname;
                return path !== "/" && !path.startsWith("/404");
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
        // El teclado carga Three al entrar en Stack. Optimizarlo al arrancar
        // evita invalidar dependencias cuando esa importación llega tarde.
        optimizeDeps: { include: ["three"] },
        // Anota qué chunks llevan Phaser o Three dentro; el build falla después
        // si alguna página los pide de entrada (ver assert-bundle-budget.mjs).
        // El segundo sirve los logos de las teclas dentro del chunk del teclado
        // en vez de en el HTML, que son 10 KB gzip por visita de diferencia.
        plugins: [heavyChunksPlugin(), keycapIconsPlugin()],
    },

    build: {
        inlineStylesheets: "auto",
    },
});
