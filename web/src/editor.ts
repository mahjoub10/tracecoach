/** Inside an editor, a page cannot open a tab: asks the extension to open the link in the browser. */
export function openLinksInEditor(): void {
  if (window.parent === window) return;
  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[target=_blank], a[download]") : null;
    if (!link) return;
    event.preventDefault();
    // Only our extension can hold this page (see frame-ancestors in http.ts), and it only receives an address.
    window.parent.postMessage({ type: "open", url: link.href }, "*");
  });
}
