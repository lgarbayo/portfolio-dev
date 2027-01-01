import { getCollection, type CollectionEntry, type CollectionKey } from "astro:content";
import { sheetHref } from "./sections";
import { SKILL_GROUPS, SKILLS, type Skill, type SkillGroup } from "./skills";
import { defaultLocale, type Locale } from "@/i18n/config";
import { localizedPath, useTranslations } from "@/i18n/index";

/**
 * Resolución de contenido por idioma.
 *
 * La regla, decidida en el diseño (D5), no es la misma para todo:
 *
 *  - El contenido del portfolio (about, proyectos, experiencia, formación) cae
 *    al idioma por defecto cuando falta la traducción. Una sección en blanco es
 *    peor que una sección en inglés.
 *
 *  - Los posts del blog NO caen. Un artículo a medio traducir es peor que un
 *    artículo ausente, así que sólo aparece en los idiomas en los que existe.
 */

type LocalizedEntry = { data: { locale: Locale; slug: string } };

/** Entradas que faltan por idioma, para el informe de cobertura del build. */
const missingTranslations = new Map<string, Set<string>>();

function recordMissing(collection: string, locale: Locale, slug: string) {
    const key = `${collection}:${locale}`;
    if (!missingTranslations.has(key)) missingTranslations.set(key, new Set());
    missingTranslations.get(key)!.add(slug);
}

export function getMissingTranslations(): Record<string, string[]> {
    return Object.fromEntries(
        [...missingTranslations.entries()].map(([key, slugs]) => [key, [...slugs].sort()]),
    );
}

/**
 * Entradas de una colección en el idioma pedido, cayendo al idioma por defecto
 * cuando falta la traducción.
 *
 * Devuelve además `isFallback` para que la interfaz pueda marcar lo que se está
 * mostrando en otro idioma, en vez de hacerlo pasar por traducido.
 */
export async function getLocalizedEntries<C extends CollectionKey>(
    collection: C,
    locale: Locale,
): Promise<Array<CollectionEntry<C> & { isFallback: boolean }>> {
    const all = (await getCollection(collection)) as Array<CollectionEntry<C> & LocalizedEntry>;

    const bySlug = new Map<string, Map<Locale, (typeof all)[number]>>();
    for (const entry of all) {
        if (!bySlug.has(entry.data.slug)) bySlug.set(entry.data.slug, new Map());
        bySlug.get(entry.data.slug)!.set(entry.data.locale, entry);
    }

    const resolved: Array<CollectionEntry<C> & { isFallback: boolean }> = [];

    for (const [slug, versions] of bySlug) {
        const translated = versions.get(locale);
        if (translated) {
            resolved.push({ ...translated, isFallback: false });
            continue;
        }

        const fallback = versions.get(defaultLocale);
        if (!fallback) continue;

        recordMissing(collection, locale, slug);
        resolved.push({ ...fallback, isFallback: true });
    }

    return resolved;
}

/** Igual que el anterior pero para colecciones de una sola entrada (hero, about). */
export async function getLocalizedEntry<C extends CollectionKey>(
    collection: C,
    locale: Locale,
): Promise<(CollectionEntry<C> & { isFallback: boolean }) | undefined> {
    const entries = await getLocalizedEntries(collection, locale);
    return entries[0];
}

/**
 * Cabeza de la sección de proyectos, colocada a mano. Lo que no está aquí va
 * detrás, ordenado por destacado, año y slug. Antes esto era un intercambio
 * suelto entre Taiafox y MeigaSearch; con cada hackathon nuevo el orden
 * alfabético barajaba la cabeza, así que mejor decirlo una vez y entero.
 */
const PROJECT_ORDER = [
    "agentic-smart-health",
    "mecena",
    "gdg-gal",
    "payperphase",
    "product-walkthrough-video",
    "taiafox",
    "pepon-bot",
    "seed-algorithm",
];

/**
 * Cola de «Más proyectos», también a mano: los que fueron destacados y dejaron
 * de serlo van al final, por detrás de todo lo demás.
 */
const PROJECT_TAIL = ["meigasearch", "breogan"];

/** Selección y orden de proyectos compartidos por la web y Game Mode. */
export async function getPortfolioProjects(locale: Locale) {
    const rank = (slug: string) => {
        const index = PROJECT_ORDER.indexOf(slug);
        if (index !== -1) return index;
        const tail = PROJECT_TAIL.indexOf(slug);
        return tail === -1 ? PROJECT_ORDER.length : PROJECT_ORDER.length + 1 + tail;
    };
    const projects = (await getLocalizedEntries("projects", locale)).sort((a, b) => {
        const byRank = rank(a.data.slug) - rank(b.data.slug);
        if (byRank !== 0) return byRank;
        if (a.data.featured !== b.data.featured) return a.data.featured ? -1 : 1;
        return (b.data.year ?? 0) - (a.data.year ?? 0) || a.data.slug.localeCompare(b.data.slug);
    });
    return projects.filter((project) => !project.data.slug.endsWith("-api"));
}

/**
 * Posts visibles en un idioma: los escritos en él, más los del idioma por
 * defecto que todavía no estén traducidos.
 *
 * Antes no había fallback, con el argumento de que un artículo a medio traducir
 * es peor que uno ausente. El argumento sigue siendo bueno para una traducción
 * chapucera, pero el efecto real era otro: como se escribe en inglés, el blog
 * existía sólo en inglés y en los otros dos idiomas no aparecía ni el enlace.
 * Un artículo entero en inglés, marcado como tal, es mejor que un blog que se
 * esconde en dos de los tres idiomas.
 *
 * Cada post conserva su propio `locale`, que es lo que usan la lista y el feed
 * para enlazar a la URL donde ese artículo existe de verdad.
 */
export async function getPublishedPosts(locale: Locale) {
    const posts = await getCollection("posts");
    const published = posts.filter((post) => import.meta.env.DEV || !post.data.draft);

    const translated = new Set(
        published.filter((post) => post.data.locale === locale).map((post) => post.data.slug),
    );

    return published
        .filter(
            (post) =>
                post.data.locale === locale ||
                (post.data.locale === defaultLocale && !translated.has(post.data.slug)),
        )
        .sort((a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime());
}

/** ¿Este idioma tiene algo que enseñar en el blog? Decide si el enlace aparece. */
export async function hasPublishedPosts(locale: Locale): Promise<boolean> {
    return (await getPublishedPosts(locale)).length > 0;
}

/**
 * Orden de la experiencia: primero lo que sigue en curso, y lo cerrado detrás.
 *
 * Sin esto mandaba sólo la fecha de inicio, y un trabajo terminado hace meses
 * podía colarse por delante de algo que todavía se está haciendo. Dentro de cada
 * grupo se ordena por lo más reciente: por fecha de inicio lo que sigue abierto,
 * y por fecha de fin lo cerrado — de dos trabajos acabados, el que terminó
 * después es el que cuenta primero, aunque empezara más tarde.
 *
 * Lo usan la sección de la web y el panel del juego: la misma información en dos
 * órdenes distintos se lee como un fallo.
 */
type Dated = { data: { startDate?: Date; endDate?: Date; order: number } };

export function byCurrentThenRecent(a: Dated, b: Dated): number {
    // El `order` manda sobre las fechas: lo que se coloca a mano se coloca.
    if (a.data.order !== b.data.order) return a.data.order - b.data.order;

    // Sin fecha de inicio no hay cronología que respetar: esas van detrás de las
    // fechadas de su mismo grupo.
    if (!a.data.startDate || !b.data.startDate) {
        return Number(!a.data.startDate) - Number(!b.data.startDate);
    }

    const aOpen = a.data.endDate === undefined;
    const bOpen = b.data.endDate === undefined;
    if (aOpen !== bOpen) return aOpen ? -1 : 1;

    if (!aOpen && !bOpen) {
        const byEnd = b.data.endDate!.getTime() - a.data.endDate!.getTime();
        if (byEnd !== 0) return byEnd;
    }

    return b.data.startDate.getTime() - a.data.startDate.getTime();
}

const STACK_GROUPS = ["languages", "backend", "frontend", "data", "devops"] as const;

/** El stack por grupos, en orden y sin los vacíos. */
export async function getStackGroups() {
    const stack = await getCollection("stack");
    return STACK_GROUPS.map((id) => ({
        id,
        items: stack
            .filter((entry) => entry.data.category === id)
            .sort((a, b) => a.data.order - b.data.order || a.data.name.localeCompare(b.data.name))
            .map((entry) => entry.data),
    })).filter((group) => group.items.length > 0);
}

/** Lo que enseña la ventana de una tecla: dónde se ve, con una frase de las suyas. */
export interface Proof {
    href: string;
    title: string;
    lang?: Locale;
    line?: string;
    when?: string;
}

export interface SkillKey {
    /** Su dirección, detrás de la de Skills: `voice`, `agents`. */
    slug: string;
    name: string;
    group: SkillGroup;
    /** Sólo las de la IA: lo que se hace, en una frase. */
    text?: string;
    /** La tecla física, y lo que lleva pintado: un dibujo a línea o letras. */
    key: string;
    sign?: string;
    keycap?: string;
    proof: Proof[];
}

/**
 * Las teclas del teclado, en orden. Lo que las prueba se busca en los proyectos, los
 * trabajos, los estudios y el blog: si algo no está, el build se rompe.
 */
export async function getSkillKeys(locale: Locale): Promise<SkillKey[]> {
    const t = useTranslations(locale);
    const own = (key: string) => t(key as Parameters<typeof t>[0]);
    const [projects, experience, education, posts] = await Promise.all([
        getPortfolioProjects(locale),
        getLocalizedEntries("experience", locale),
        getLocalizedEntries("education", locale),
        getPublishedPosts(locale),
    ]);
    const now = new Date();
    const years = (start?: Date, end?: Date) => {
        if (!start) return undefined;
        if (!end || end > now) return t("experience.present");
        return [...new Set([start.getFullYear(), end.getFullYear()])].join(" – ");
    };

    /** Qué es y qué frases tiene lo que hay en una dirección. */
    const find = (address: string): (Proof & { lines: string[] }) | undefined => {
        const [kind, slug] = address.split("/");
        switch (kind) {
            case "projects": {
                const data = projects.find((entry) => entry.data.slug === slug)?.data;
                return data && { href: sheetHref(locale, "projects", data.slug), title: data.title, when: data.year?.toString(), lines: data.highlights };
            }
            case "experience": {
                const data = experience.find((entry) => entry.data.slug === slug)?.data;
                return data && { href: sheetHref(locale, "about", address), title: data.displayName ?? data.organization, when: years(data.startDate, data.endDate), lines: data.responsibilities };
            }
            case "education": {
                const data = education.find((entry) => entry.data.slug === slug)?.data;
                // Un certificado no tiene ventana: está en la lista.
                return data && { href: sheetHref(locale, "about", data.type === "certification" ? kind : address), title: data.title, when: years(data.startDate, data.startDate), lines: [] };
            }
            default: {
                const data = posts.find((entry) => entry.data.slug === slug)?.data;
                return data && { href: localizedPath(data.locale, `blog/${data.slug}`), title: data.title, lang: data.locale, when: data.pubDate.getFullYear().toString(), lines: [] };
            }
        }
    };
    const prove = (group: SkillGroup, { id, proof }: Skill): Proof[] => {
        if (proof === "posts") proof = Object.fromEntries(posts.map(({ data }) => [`blog/${data.slug}`, null]));
        if (proof === "hackathons") {
            return projects
                .filter(({ data }) => data.category === "hackathon")
                .map(({ data }) => ({ ...find(`projects/${data.slug}`)!, line: data.context, when: undefined }));
        }
        return Object.entries(proof).map(([address, which]) => {
            const found = find(address);
            const line = which === true ? own(`skills.${group}.${id}.${address.split("/")[1]}`) : found?.lines[which ?? -1];
            if (!found || (which !== null && !line)) throw new Error(`La tecla «${id}» de Skills pide algo que no existe en «${address}».`);
            return { ...found, line };
        });
    };

    return SKILL_GROUPS.flatMap((group) =>
        SKILLS[group].map((skill) => ({
            slug: skill.id,
            name: own(`skills.${group}.${skill.id}`),
            group,
            text: group === "ai" ? own(`skills.ai.${skill.id}.text`) : undefined,
            key: skill.key,
            sign: skill.sign,
            keycap: skill.keycap,
            proof: prove(group, skill),
        })),
    );
}
