import { byCurrentThenRecent, getLocalizedEntries, getLocalizedEntry, getPortfolioProjects, getPublishedPosts, getStackGroups } from "@/lib/content";
import type { SectionPage } from "@/lib/sections";
import { localizedPath, useTranslations, type Locale } from "@/i18n/index";

/**
 * Las ventanas que tienen página propia, por sección: cada proyecto, cada trabajo,
 * cada tarjeta. La página es la de la sección con la ventana ya abierta; de abrirla y
 * cerrarla sin cambiar de página se ocupa `sheets.ts`.
 */
export interface WindowPage {
    /** Detrás de la sección: `mecena`, `experience/dataspartan`. */
    path: string;
    /** El mismo título que lleva la ventana, que es el que pone `sheets.ts` al abrirla. */
    title: string;
    description: string;
    /** Si lo que enseña es la lista de otra página, la dirección buena es la de esa. */
    canonical?: string;
}

/** Lo que cabe en la descripción de un buscador, sin etiquetas y sin partir palabras. */
function brief(text: string): string {
    const plain = text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    return plain.length <= 160 ? plain : `${plain.slice(0, 159).replace(/[\s,;:.]+\S*$/, "")}…`;
}

export async function getWindowPages(locale: Locale, section: SectionPage): Promise<WindowPage[]> {
    const t = useTranslations(locale);

    switch (section) {
        case "about": {
            const about = await getLocalizedEntry("about", locale);
            const experience = (await getLocalizedEntries("experience", locale)).sort(byCurrentThenRecent);
            const education = (await getLocalizedEntries("education", locale)).filter(({ data }) => data.type !== "certification");
            const list = (names: string[]) => brief([...new Set(names)].join(" · "));
            return [
                { path: "bio", title: about?.data.title ?? t("about.title"), description: brief(about?.data.blocks[0]?.body ?? t("overview.lead")) },
                { path: "experience", title: t("experience.title"), description: list(experience.map(({ data }) => data.organization)) },
                { path: "education", title: t("education.title"), description: list(education.map(({ data }) => data.title)) },
                ...experience.map(({ data }) => ({
                    path: `experience/${data.slug}`,
                    title: data.role,
                    description: brief(`${data.organization}. ${data.responsibilities[0]}`),
                })),
                ...education.map(({ data }) => ({
                    path: `education/${data.slug}`,
                    title: data.title,
                    description: brief([`${data.institution}.`, data.description[0]].filter(Boolean).join(" ")),
                })),
            ];
        }
        case "projects": {
            const projects = await getPortfolioProjects(locale);
            const others = projects.filter(({ data }) => !data.featured);
            return [
                ...projects.map(({ data }) => ({ path: data.slug, title: data.title, description: brief(data.description) })),
                ...(others.length > 0
                    ? [{ path: "more", title: t("projects.others"), description: brief(others.map(({ data }) => data.title).join(" · ")) }]
                    : []),
            ];
        }
        case "stack":
            return (await getStackGroups()).map(({ id, items }) => ({
                path: id,
                title: t(`stack.category.${id}`),
                description: brief(items.map(({ name }) => name).join(", ")),
            }));
        case "press":
            return [
                { path: "articles", title: t("press.title"), description: t("press.description") },
                ...((await getPublishedPosts(locale)).length > 0
                    ? [{ path: "blog", title: t("blog.title"), description: t("blog.description"), canonical: localizedPath(locale, "blog") }]
                    : []),
            ];
        case "contact":
            return [];
    }
}
