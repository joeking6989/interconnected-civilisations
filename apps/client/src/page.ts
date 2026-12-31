/** A sheet of words and buttons over the world, shared by the notebook and the reveal. */
export const sheet = document.getElementById('sheet') as HTMLElement;

export function text(tag: string, words: string, className = ''): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = words;
  node.className = className;
  return node;
}

export function push(words: string, press: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = words;
  button.addEventListener('click', press);
  return button;
}

/** Fills the sheet and puts its one way out at the bottom. */
export function fill(label: string, body: readonly Node[], close: () => void): void {
  const done = push('Close', close);
  done.className = 'done';
  sheet.setAttribute('aria-label', label);
  sheet.replaceChildren(text('h2', label), ...body, done);
  sheet.hidden = false;
}
