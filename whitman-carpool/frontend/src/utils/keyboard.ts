import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

/**
 * Arrow-key handler for a photo thumbnail toolbar: Left/Right (and Home/End)
 * move to and show the neighbouring photo, keeping focus on its thumbnail.
 */
export function moveThumb(e: ReactKeyboardEvent<HTMLElement>, show: (i: number) => void) {
  const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
  const from = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (from < 0 || buttons.length < 2) return;
  const last = buttons.length - 1;
  const to =
    e.key === 'ArrowRight' ? (from + 1) % buttons.length
    : e.key === 'ArrowLeft' ? (from - 1 + buttons.length) % buttons.length
    : e.key === 'Home' ? 0
    : e.key === 'End' ? last
    : -1;
  if (to < 0) return;
  e.preventDefault();
  show(to);
  buttons[to].focus();
}
