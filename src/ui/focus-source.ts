/**
 * Focus rings only after keyboard navigation. DoJo is played with shortcuts, and a ring left on a fader
 * or knob after clicking it says nothing useful, so the ring shows once Tab moves focus and hides again
 * at the next pointer press. Sets `data-focus="keys"` on the document element while Tab is in use.
 */
export function trackFocusSource(doc: Document = document): () => void {
  const html = doc.documentElement;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab') html.dataset.focus = 'keys';
  };
  const onPointer = () => {
    delete html.dataset.focus;
  };
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('pointerdown', onPointer, true);
  return () => {
    doc.removeEventListener('keydown', onKey, true);
    doc.removeEventListener('pointerdown', onPointer, true);
    delete html.dataset.focus;
  };
}
