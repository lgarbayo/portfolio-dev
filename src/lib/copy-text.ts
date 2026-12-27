/**
 * Copia un texto al portapapeles y dice si lo ha conseguido.
 *
 * `navigator.clipboard` sólo existe en páginas seguras (https o `localhost`), y
 * aun ahí puede negarse: sin permiso, dentro de un marco, en navegadores
 * integrados en otras aplicaciones. Entonces se copia a la antigua, con un campo
 * que se selecciona y desaparece.
 */
export async function copyText(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return copyFromField(text);
    }
}

function copyFromField(text: string): boolean {
    const focused = document.activeElement;
    const field = document.createElement("textarea");
    field.value = text;
    // Sólo lectura, para que en el móvil no salte el teclado; y con letra de 16 px,
    // que con menos iOS acerca la página al seleccionarla.
    field.readOnly = true;
    field.style.cssText = "position:fixed;inset:0 auto auto 0;opacity:0;font-size:16px";
    document.body.append(field);
    field.select();
    field.setSelectionRange(0, text.length);
    let copied = false;
    try {
        copied = document.execCommand("copy");
    } catch {
        // Ni a la antigua: lo dice quien llama.
    }
    field.remove();
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
    return copied;
}
