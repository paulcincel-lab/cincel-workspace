/**
 * Keeps the page's scrollbar gutter reserved while `/tareas` is mounted (#1306).
 *
 * Opening a task (dialog or panel) locks the page scroll: Base UI's scroll
 * lock sets `scrollbar-gutter: stable` on `<html>` and `overflow: hidden` on
 * `<body>`, and clears both on close. A change to `<html>`'s
 * `scrollbar-gutter` re-lays out the whole document: with the Analítico
 * tables (~19k nodes) that measured ~180 ms on open and again on close,
 * plus ~390 ms for the lock's measuring pass. With the gutter already
 * stable, the same writes change nothing and take ~2–7 ms.
 *
 * Rendered in the server HTML, so it applies from the first paint at no
 * cost; it goes away with the page. The visible difference: on a page
 * shorter than the window, systems with classic scrollbars show an empty
 * gutter where the scrollbar would be (the same as while a task is open).
 */
export const STABLE_SCROLLBAR_GUTTER_CSS = "html{scrollbar-gutter:stable}";

export function StableScrollbarGutter() {
  return <style data-slot="stable-scrollbar-gutter">{STABLE_SCROLLBAR_GUTTER_CSS}</style>;
}
