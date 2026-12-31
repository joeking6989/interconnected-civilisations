export interface Choice {
  readonly title: string;
  readonly note?: string;
  readonly press: () => void;
}

const root = document.getElementById('title') as HTMLElement;
const words = root.querySelector('p') as HTMLElement;
const list = root.querySelector('nav') as HTMLElement;

/** The title screen: a line of words and a short list of things to do next. */
export function showMenu(text: string, choices: readonly Choice[]): void {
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
}

export function hideMenu(): void {
  root.classList.add('gone');
  root.inert = true;
  document.body.classList.add('playing');
}
