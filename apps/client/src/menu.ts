export interface Choice {
  readonly title: string;
  readonly note?: string;
  readonly press: () => void;
}

const root = document.getElementById('title') as HTMLElement;
const words = root.querySelector('p') as HTMLElement;
const list = root.querySelector('nav') as HTMLElement;

let shown = 0;

/** Whether the menu that `showMenu` returned this number for is still the one on screen. */
export const isShowing = (menu: number) => menu === shown && !root.inert;

/** The title screen: a line of words and a short list of things to do next. */
export function showMenu(text: string, choices: readonly Choice[]): number {
  words.textContent = text;
  list.replaceChildren(
    ...choices.map(({ title, note, press }) => {
      const button = document.createElement('button');
      button.type = 'button';
      const name = document.createElement('strong');
      name.textContent = title;
      button.append(name);
      if (note) {
        const small = document.createElement('small');
        small.textContent = note;
        button.append(small);
      }
      button.addEventListener('click', press);
      return button;
    }),
  );
  root.classList.remove('gone');
  root.inert = false;
  document.body.classList.remove('playing');
  return ++shown;
}

export function hideMenu(): void {
  root.classList.add('gone');
  root.inert = true;
  document.body.classList.add('playing');
}
