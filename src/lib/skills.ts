export const SKILL_GROUPS = ["ai", "build", "people"] as const;
export type SkillGroup = (typeof SKILL_GROUPS)[number];

export interface Skill {
    id: string;
    key: string;
    /** Lo que lleva pintado: un dibujo a línea, de -23 a 23, o letras. */
    sign?: string;
    keycap?: string;
    proof: Record<string, number | true | null> | "hackathons" | "posts";
}

/**
 * Las teclas de Skills, fila a fila: cómo se usa la IA, lo que se construye y lo que
 * se hace con la gente.
 *
 * El nombre va en `i18n` (`skills.<grupo>.<id>`). Lo que prueba cada una sale de lo que
 * la web ya cuenta: la clave de `proof` es la dirección —`projects/mecena`,
 * `experience/histora`, `education/celga-4`, `blog/…`— y el valor, la frase que se enseña:
 *
 *   - un número: cuál de los `highlights` del proyecto, o de las `responsibilities` del
 *     trabajo, contando desde cero. Están en el mismo orden en los tres idiomas.
 *   - `true`: una propia, en `skills.<grupo>.<id>.<slug>`.
 *   - `null`: ninguna, que ya lo dice el título.
 *
 * `key` es la tecla física: cada fila cae en la suya del teclado de verdad.
 */
export const SKILLS: Record<SkillGroup, Skill[]> = {
    ai: [
        {
            id: "plan",
            key: "1",
            sign: "M-21 -15h5M-7 -15H21M-21 0h5M-7 0H21M-21 15h5M-7 15H21",
            proof: { "projects/mecena": true, "projects/payperphase": true, "projects/product-walkthrough-video": 0 },
        },
        {
            id: "agents",
            key: "2",
            sign: "M-6 -21H6V-10H-6ZM0 -10V0M-17 9V0H17V9M0 0V9M-22 9h10v11h-10ZM-5 9h10v11h-10ZM12 9h10v11h-10Z",
            proof: {
                "projects/mecena": true,
                "projects/agentic-smart-health": 0,
                "projects/jeicob": 0,
                "projects/payperphase": 2,
                "projects/warehouse": 0,
            },
        },
        {
            id: "tools",
            key: "3",
            sign: "M-8 -22V-10M8 -22V-10M-17 -10H17V0L8 10H-8L-17 0ZM0 10V22",
            proof: { "projects/agentic-smart-health": 3, "projects/mecena": 3, "projects/jeicob": 1 },
        },
        {
            id: "sources",
            key: "4",
            keycap: "[1]",
            proof: { "projects/meigasearch": 0, "projects/mecena": 1, "projects/pepon-bot": 3 },
        },
        {
            id: "code",
            key: "5",
            keycap: "{}",
            proof: { "projects/mecena": true, "projects/payperphase": 1, "projects/taiafox": 0 },
        },
        {
            id: "tests",
            key: "6",
            sign: "M-20 1L-6 15L20 -14",
            proof: { "projects/mecena": true, "projects/payperphase": 4, "projects/product-walkthrough-video": 3, "projects/taiafox": 4 },
        },
        {
            id: "local",
            key: "7",
            sign: "M-21 0L0 -20L21 0M-15 -4V19H15V-4M-4 19V7H4V19",
            proof: { "projects/pepon-bot": 2, "projects/mecena": 3 },
        },
    ],
    build: [
        {
            id: "web",
            key: "q",
            sign: "M-22 -18H22V18H-22ZM-22 -8H22M-16 -13h5M-7 -13h5",
            proof: { "projects/gdg-gal": 1, "projects/payperphase": 3, "projects/taiafox": 3, "experience/dataspartan": 0 },
        },
        {
            id: "voice",
            key: "w",
            sign: "M-7 -15a7 7 0 0 1 14 0V-2a7 7 0 0 1 -14 0ZM-15 -3a15 14 0 0 0 30 0M0 11V21M-9 21H9",
            proof: { "projects/mecena": 0, "projects/taiafox": 1, "projects/pepon-bot": 2, "projects/product-walkthrough-video": 2 },
        },
        {
            id: "vision",
            key: "e",
            sign: "M-23 0Q0 -29 23 0Q0 29 -23 0ZM-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0Z",
            proof: {
                "projects/pepon-bot": 1,
                "projects/agentic-smart-health": 1,
                "projects/meigasearch": 2,
                "blog/tooth-numbering-is-a-counting-problem": null,
            },
        },
        {
            id: "search",
            key: "r",
            sign: "M-19 -5a14 14 0 1 0 28 0a14 14 0 1 0 -28 0ZM5 5L20 20",
            proof: { "projects/meigasearch": 1, "projects/mecena": 1, "projects/jeicob": 3 },
        },
        {
            id: "data",
            key: "t",
            sign: "M-22 20H22M-17 20V4h8V20M-4 20V-8h8V20M9 20V-20h8V20",
            proof: {
                "projects/seed-algorithm": 0,
                "projects/agentic-smart-health": 2,
                "blog/tooth-movement-needs-a-null-control": null,
            },
        },
        {
            id: "clinical",
            key: "y",
            sign: "M0 -14C-7 -21 -20 -19 -19 -5C-18 4 -14 6 -13 14C-12 23 -6 23 -5 15C-4 6 4 6 5 15C6 23 12 23 13 14C14 6 18 4 19 -5C20 -19 7 -21 0 -14Z",
            proof: {
                "experience/histora": true,
                "experience/anfaia": true,
                "projects/agentic-smart-health": 1,
                "projects/payperphase": 0,
            },
        },
    ],
    people: [
        {
            id: "teach",
            key: "a",
            sign: "M-23 -7L0 -18L23 -7L0 4ZM-13 -2V11Q0 20 13 11V-2M23 -7V9",
            proof: { "experience/academia-jorge-juan": 0, "experience/stem-tutor": true, "experience/pat-anae-mentor": true },
        },
        {
            id: "community",
            key: "s",
            sign: "M-17 -12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0ZM5 -12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0ZM-22 18V11a11 9 0 0 1 22 0V18M0 11a11 9 0 0 1 22 0V18",
            proof: { "experience/gdg-ourense": true, "experience/galicia-developers-group": true, "projects/gdg-gal": 2 },
        },
        {
            id: "hackathons",
            key: "d",
            sign: "M-16 5a16 16 0 1 0 32 0a16 16 0 1 0 -32 0ZM0 5V-5M-6 -21H6M0 -21V-11M14 -12L18 -16",
            proof: "hackathons",
        },
        {
            id: "team",
            key: "f",
            sign: "M-18 -8H-9a6.5 6.5 0 1 1 10 0H10V1a6.5 6.5 0 1 1 0 10V20H-18Z",
            proof: {
                "experience/galicia-developers-group": true,
                "experience/histora": true,
                "projects/mecena": true,
                "blog/anfaia-summer-grant-2026": null,
            },
        },
        {
            id: "write",
            key: "g",
            sign: "M-20 20L-16 6L9 -19L19 -9L-6 16ZM3 -13L13 -3",
            proof: "posts",
        },
        {
            id: "video",
            key: "h",
            sign: "M-23 -13H8V13H-23ZM8 -4L23 -12V12L8 4",
            proof: { "experience/galicia-developers-group": true, "projects/product-walkthrough-video": 1 },
        },
        {
            id: "languages",
            key: "j",
            keycap: "Ñ",
            proof: { "projects/gdg-gal": 4, "projects/breogan": true, "education/celga-4": null, "education/cambridge-b2-first": null },
        },
    ],
};
