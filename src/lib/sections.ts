// De `config` y no de `index`: este fichero también llega al navegador, y los
// textos de los tres idiomas no tienen que ir con él.
import { localizedPath, type Locale } from "@/i18n/config";
import type { StringKey } from "@/i18n/index";

/**
 * Las secciones de la web, en orden. Una sola lista para las páginas y el
 * nombre que sale en la barra de abajo.
 *
 * Las dos primeras son la home: la portada y, debajo, el índice. Las demás son
 * páginas aparte (`[locale]/[section]/`) a las que se entra desde él.
 *
 * Experiencia y Formación no están: viven dentro de «Sobre mí», como paneles, y
 * conservan su `id`. El blog, igual: va en la misma página que la prensa.
 */
export const SECTION_PAGES = ["about", "projects", "skills", "press", "contact"] as const;
export type SectionPage = (typeof SECTION_PAGES)[number];
export type SectionId = "hero" | "contents" | SectionPage;

export function siteSections(showBlog: boolean): Array<{ id: SectionId; label: StringKey }> {
    return [
        { id: "hero", label: "nav.home" },
        { id: "contents", label: "nav.contents" },
        { id: "about", label: "nav.about" },
        { id: "projects", label: "nav.projects" },
        { id: "skills", label: "nav.skills" },
        { id: "press", label: showBlog ? "nav.pressBlog" : "nav.press" },
        { id: "contact", label: "nav.contact" },
    ];
}

const isPage = (id: SectionId): id is SectionPage => (SECTION_PAGES as readonly string[]).includes(id);

/** Dónde está una sección: su página, o su ancla si es de la home. */
export function sectionHref(locale: Locale, id: SectionId): string {
    return isPage(id) ? localizedPath(locale, id) : `${localizedPath(locale)}#${id}`;
}

/** La dirección de una ventana de la sección (`lib/windows.ts`): `/es/projects/mecena/`. */
export function sheetHref(locale: Locale, section: SectionPage, path: string): string {
    return localizedPath(locale, `${section}/${path}`);
}

/**
 * Las anclas de cuando todo era una sola página larga, y dónde está ahora cada
 * cosa: los enlaces que ya andan por ahí tienen que seguir llegando.
 */
export function movedAnchors(locale: Locale): Record<string, string> {
    return {
        ...Object.fromEntries(SECTION_PAGES.map((id) => [id, sectionHref(locale, id)])),
        stack: sectionHref(locale, "skills"),
        experience: sheetHref(locale, "about", "experience"),
        education: sheetHref(locale, "about", "education"),
        blog: sheetHref(locale, "press", "blog"),
    };
}
