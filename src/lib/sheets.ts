/**
 * Las ventanas (`Sheet.astro`) y su dirección.
 *
 * Cada ventana tiene la suya —`/es/projects/mecena/`— y es una página de verdad:
 * se puede enlazar, compartir y abrir en otra pestaña, y llega con la ventana ya
 * abierta. Quien ya está en la sección no cambia de página: se abre encima, se
 * apunta su dirección y «atrás» la cierra.
 *
 * Manda la dirección. Abrir y cerrar sólo la cambian, y `place` deja abiertas las
 * ventanas que pide. Lo que abre una ventana es un enlace, `<a data-sheet-open="<id>">`;
 * si está dentro de otra, esa otra es la que queda debajo.
 */

/** En el historial: la dirección que hay justo detrás de ésta. */
interface SheetState {
    over?: string;
}

/** Sale en `document` cuando cambia la dirección sin cambiar de página. */
export const ADDRESS_EVENT = "sheets:address";

let installed = false;
/** La página de la sección que está puesta: `/es/projects/`. Al volver, la dirección ya puede ser la de otra. */
let section = "";
/** Abiertas, de abajo arriba. */
let layers: HTMLDialogElement[] = [];
/** Se ha pedido volver atrás y aún no se ha vuelto; lo que se pulse entretanto espera. */
let returning = false;
let queued = "";

const openers = () => [...document.querySelectorAll<HTMLAnchorElement>("a[data-sheet-open]")];
/** Su enlace. Si hay varios, el de la ventana que esté abierta: es la que queda debajo. */
const openerOf = (pathname: string): HTMLAnchorElement | undefined => {
    const links = openers().filter((link) => link.pathname === pathname);
    return links.find((link) => layers.some((sheet) => sheet.open && sheet.contains(link))) ?? links[0];
};
const sheetOf = (link: HTMLAnchorElement) => document.getElementById(link.dataset.sheetOpen!) as HTMLDialogElement;

/** Si la dirección de ahora se puede enseñar sin cambiar de página. */
export function isSheetAddress(): boolean {
    const links = openers();
    return links.length > 0 && (location.pathname === section || links.some(({ pathname }) => pathname === location.pathname));
}

export function initSheets(ready: Promise<void>): void {
    if (installed) return;
    installed = true;

    // En captura: el router también escucha los clics en enlaces, y se aparta si ya
    // los ha cogido alguien.
    document.addEventListener("click", onClick, { capture: true });
    // Da igual cómo se cierre: la ✕, Escape, el fondo o el «atrás» de un Android.
    document.addEventListener("close", onClose, { capture: true });
    document.addEventListener("astro:after-swap", () => {
        layers = [];
        returning = false;
        queued = "";
        arrive();
        place();
    });

    arrive();
    // Una ventana va por encima de todo, también de la bienvenida: se abre al entrar.
    void ready.then(place);
}

function onClick(event: MouseEvent): void {
    const target = event.target as Element | null;
    const link = target?.closest?.<HTMLAnchorElement>("a[data-sheet-open]");
    if (link) {
        // Con ctrl, cmd o mayúsculas se abre en otra pestaña, como cualquier enlace.
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onClose();
        if (returning) queued = link.pathname;
        else go(link.pathname);
        return;
    }

    if (target?.closest?.("[data-sheet-close]")) target.closest("dialog")?.close();
    // Un clic en el propio `<dialog>` y no en su contenido es un clic en el
    // fondo oscurecido: se cierra, como cualquier modal.
    else if (target instanceof HTMLDialogElement && target.classList.contains("sheet")) target.close();
}

/**
 * Cerrada a mano: se va a lo que tenía debajo. Si es de donde se venía, volviendo atrás.
 * El aviso de que se ha cerrado llega un poco después; el clic en otra no lo espera.
 */
function onClose(): void {
    const sheet = layers.at(-1);
    if (!sheet || sheet.open || sheet.dataset.address !== location.pathname) return;
    layers.pop();
    const under = layers.at(-1)?.dataset.address ?? section;
    if ((history.state as SheetState | null)?.over === under) {
        returning = true;
        history.back();
    } else {
        go(under);
    }
}

/**
 * Apunta la dirección y enseña lo suyo. `index` se queda como está: es la cuenta del
 * router, que no sabe de estas entradas.
 */
function go(pathname: string): void {
    if (pathname === location.pathname) return;
    history.pushState({ index: 0, ...history.state, scrollX, scrollY, over: location.pathname }, "", pathname);
    showAddress();
}

/** La dirección ha cambiado y la página no: aquí, o con «atrás» y «adelante» (`history.ts`). */
export function showAddress(): void {
    returning = false;
    place();
    describe();

    const next = queued;
    queued = "";
    if (next) go(next);
}

/** Lo que la página dice de sí misma, como lo diría la de esa dirección. */
function describe(): void {
    const link = openerOf(location.pathname);
    const name = link ? (link.dataset.sheetName ?? sheetOf(link).querySelector("h3")?.textContent) : document.querySelector("h1")?.textContent;
    document.title = [name, document.title.split(" — ").at(-1)].join(" — ");
    // Es la dirección que comparten los móviles.
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) canonical.href = new URL(location.pathname, canonical.href).href;
    document.dispatchEvent(new Event(ADDRESS_EVENT));
}

/** Una página recién puesta. */
function arrive(): void {
    section = `${location.pathname.split("/").slice(0, 3).join("/")}/`;

    // El HTML trae abierta la ventana de su dirección, para quien no tenga JS. Aquí la abre `place`.
    for (const sheet of document.querySelectorAll("dialog.sheet[open]")) sheet.removeAttribute("open");

    // Los enlaces de cuando eran un ancla: `/es/about/#experience`.
    const anchor = location.hash.length > 1 ? document.getElementById(location.hash.slice(1)) : null;
    const moved = anchor?.querySelector<HTMLAnchorElement>(":scope > a[data-sheet-open]");
    if (!moved) return;
    history.replaceState(history.state, "", moved.pathname);
    describe();
}

/** Abre las ventanas que pide la dirección y cierra las demás. */
function place(): void {
    const link = openerOf(location.pathname);
    const chain: HTMLAnchorElement[] = [];
    for (let at = link; at; ) {
        chain.unshift(at);
        const under: Element | null = at.closest("dialog");
        at = under ? openers().find((other) => sheetOf(other) === under) : undefined;
    }

    // De las abiertas se quedan la que se pide y las de debajo, o la que tiene su enlace.
    layers = layers.filter((sheet) => sheet.open);
    while (layers.length > 0 && !(link && (layers.at(-1) === sheetOf(link) || layers.at(-1)!.contains(link)))) layers.pop();
    for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) {
        if (!layers.includes(dialog)) dialog.close();
    }

    for (const opener of layers.length > 0 ? chain.slice(-1) : chain) {
        const sheet = sheetOf(opener);
        sheet.dataset.address = opener.pathname;
        if (!sheet.open) {
            sheet.showModal();
            layers.push(sheet);
            // El iPhone sólo manda el clic de lo que le parece que se puede pulsar, y el
            // fondo no se lo parece: tiene que haber alguien escuchando en él mismo.
            sheet.onclick ??= () => {};
        }
        const part = opener.dataset.sheetPart;
        if (part) sheet.querySelector(`[data-part="${part}"]`)?.scrollIntoView({ block: "start" });
    }
}
