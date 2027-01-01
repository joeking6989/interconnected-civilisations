import type { Side } from '@holobiont/simulation';
import { hasGraduated } from './coach';
import type { Game } from './game';
import { regionsPage } from './regions';
import { hideMenu, isShowing, showMenu } from './menu';
import {
  canShare,
  joinPair,
  openBeside,
  openPair,
  readRegions,
  RemoteHost,
  savedSeat,
  type Seat,
} from './remote';

const WORLDS: Record<Side, { title: string; note: string }> = {
  coast: { title: 'Keep the lighthouse', note: 'Guide the supply boats home through the fog' },
  reef: { title: 'Keep the reef', note: 'Push air down to the homes under the sea' },
  sky: { title: 'Keep the sky', note: 'Float from garden to garden on whatever wind there is' },
  leaf: { title: 'Keep a leaf', note: 'Roll the dew to whoever lives on it' },
};

const NAMES: Record<Side, string> = { coast: 'lighthouse', reef: 'reef', sky: 'sky', leaf: 'leaf' };

const TERMS =
  "Another person's game can change the light, sea and rain in yours, and yours can change theirs. You won't be told " +
  'when, or who they are. There is no chat. The server keeps a private notebook of what your own screen showed, ' +
  'which you can turn off or wipe. You can stop whenever you like. By going on, you agree to that.';

/** Every menu, and the way from one to the next. */
export function openFrontDoor(game: Game): void {
  /** Set once the page knows whether the server behind it can share worlds. */
  let sharing = false;
  let hosted: RemoteHost | null = null;
  let homeMenu = 0;

  function play(side: Side, lessons: boolean): void {
    hideMenu();
    game.playSolo(side, lessons);
  }

  function choose(side: Side): void {
    if (!hasGraduated(side)) return play(side, true);
    game.look(side);
    showMenu('You have already done these lessons.', [
      { title: 'Start night 1', press: () => play(side, false) },
      { title: 'Do the lessons again', press: () => play(side, true) },
      { title: 'Back', press: home },
    ]);
  }

  function home(): void {
    game.stop();
    hosted = null;
    const seat = savedSeat();
    homeMenu = showMenu(
      'One sea, one sky, and somebody keeping each part of it. Pick one and keep it alive.',
      [
        { ...WORLDS.coast, press: () => choose('coast') },
        { ...WORLDS.reef, press: () => choose('reef') },
        { ...WORLDS.sky, press: () => choose('sky') },
        { ...WORLDS.leaf, press: () => choose('leaf') },
        {
          title: 'Try every side on this device',
          note: 'Swap between them and see what one does to another',
          press: () => {
            hideMenu();
            game.playEverySeat();
          },
        },
        ...(sharing && seat
          ? [{ title: `Back to your shared ${NAMES[seat.side]}`, press: () => takeSeat(seat) }]
          : []),
        ...(sharing && !seat
          ? [{ title: 'Share your weather', note: "Let someone else's game into yours", press: offer }]
          : []),
      ],
    );
  }

  function offer(): void {
    const share = async (side: Side) => {
      const opened = await openPair(side);
      if (!opened?.invite) return trouble("That didn't work. Try again in a minute.");
      const send = async (invite: string) => {
        const link = new URL(`#join=${invite}`, location.href.split('#')[0]).href;
        if (navigator.share) await navigator.share({ url: link }).catch(() => {});
        else {
          await navigator.clipboard.writeText(link);
          ready('Copied. Paste it to one person.');
        }
      };
      const { invite, also } = opened;
      const ready = (note: string) =>
        showMenu('Your world is ready. Send the invite now or later today, and start whenever you like.', [
          { title: 'Send the invite', note, press: () => void send(invite) },
          ...(also ?? []).map((place) => ({
            title: `Invite somebody for the ${NAMES[place.side]}`,
            note: "You don't have to",
            press: () => void send(place.invite),
          })),
          { title: 'Start playing', press: () => takeSeat(opened) },
        ]);
      ready('It works once and lasts a day');
    };
    showMenu(TERMS, [
      { title: 'Share my lighthouse', press: () => void share('coast') },
      { title: 'Share my reef', press: () => void share('reef') },
      { title: 'Share my sky', press: () => void share('sky') },
      { title: 'Share my leaf', press: () => void share('leaf') },
      { title: 'Other kinds of neighbour', note: 'Machines, and only machines', press: machines },
      { title: 'Back', press: home },
    ]);
  }

  function machines(): void {
    const beside = async (side: Side) => {
      const opened = await openBeside(side);
      if (opened) takeSeat(opened);
      else trouble("That didn't work. Try again in a minute.");
    };
    showMenu(
      'The world next to yours can be kept by a machine. It follows fixed rules, sees only what a person there would ' +
        'see, and never learns. You will be told it is a machine the whole time.',
      [
        { title: 'My lighthouse, its reef', press: () => void beside('coast') },
        { title: 'My reef, its lighthouse', press: () => void beside('reef') },
        { title: 'My sky, its lighthouse', press: () => void beside('sky') },
        { title: 'My leaf, its lighthouse', press: () => void beside('leaf') },
        {
          title: 'Look in on the machines',
          note: 'Worlds with no people in them',
          press: () => void lookIn(),
        },
        { title: 'Back', press: offer },
      ],
    );
  }

  async function lookIn(): Promise<void> {
    const regions = await readRegions();
    if (regions) game.showPage('Only machines', regionsPage(regions));
    else trouble("That didn't work. Try again in a minute.");
  }

  function invited(invite: string): void {
    const join = async () => {
      const joined = await joinPair(invite);
      if (joined) takeSeat(joined);
      else trouble('That invite has already been used, or it is too old. Ask for a new one.');
    };
    showMenu(`You have been invited to keep a world that shares its weather. ${TERMS}`, [
      { title: 'Join', press: () => void join() },
      { title: 'Not now', press: home },
    ]);
  }

  function showFeed(code: string): void {
    const copy = async () => {
      await navigator.clipboard.writeText(code);
      showMenu('Copied. Paste it into the other game.', [{ title: 'Keep playing', press: hideMenu }]);
    };
    showMenu(
      'This code lets one other game feel the light, rain, soil and warmth your world sends out. Anyone who has it can. ' +
        'Asking for another stops this one.',
      [
        { title: 'Copy the code', press: () => void copy() },
        { title: 'Keep playing', press: hideMenu },
      ],
    );
  }

  const trouble = (text: string) => showMenu(text, [{ title: 'Back', press: home }]);

  /** Shared worlds have no lessons, because their clock cannot stop. So offer them first. */
  function takeSeat(seat: Seat): void {
    if (hasGraduated(seat.side)) return enter(seat);
    game.look(seat.side);
    showMenu("This world's clock never stops for reading, so it helps to do the short lessons first.", [
      { title: 'Do the lessons first', press: () => play(seat.side, true) },
      { title: 'Go straight in', press: () => enter(seat) },
    ]);
  }

  function enter(seat: Seat): void {
    hideMenu();
    game.playHosted(
      seat.side,
      (session) =>
        (hosted = new RemoteHost(
          seat,
          session,
          {
            beside: () => game.besideMachine(),
            resumed: (missed) =>
              game.say(
                missed > 0 ? 'You are back. Your world sheltered while you were away.' : 'You are back.',
              ),
            lost: () => game.say('Connection lost. Your world is sheltering until you are back.', 60),
            asked: () => game.say('Asked. You will both be shown if they ask too.', 8),
            feed: (code) => (code ? showFeed(code) : game.say('No other game can feel your weather now.', 6)),
            waiting: () => game.say('Asked. If they ask too, a new season starts for you both.', 8),
            renewed: () => {
              game.renewed();
              game.say('A new season. New waters, and the same neighbour.', 8);
            },
            revealed: (reveal) => game.showReveal(reveal, (legacy) => hosted?.askForAnother(legacy)),
            left: () => game.say('Sharing has stopped. This world is yours alone now.', 8),
            over: (why) => {
              home();
              trouble(
                why === 'gone'
                  ? 'That shared world has ended.'
                  : 'Your shared world was opened somewhere else, so it has closed here.',
              );
            },
          },
          game.world.notebook,
        )),
    );
  }

  document.getElementById('leave')?.addEventListener('click', () => {
    if (!hosted) return home();
    const host = hosted;
    showMenu('Your shared world is still running.', [
      { title: 'Keep playing', press: hideMenu },
      {
        title: 'Ask for the reveal',
        note: "Shows you both everything that passed, and ends the sharing. Only if they ask too. They won't be told you did",
        press: () => {
          host.askForReveal();
          hideMenu();
        },
      },
      host.feeding
        ? {
            title: 'Stop the other game feeling it',
            press: () => {
              host.setFeed(false);
              hideMenu();
            },
          }
        : {
            title: 'Let another game feel your weather',
            note: 'Gives you a code for it. It hears what you send out and nothing about anybody else',
            press: () => host.setFeed(true),
          },
      { title: 'Leave for now', note: 'Your world shelters until you come back', press: home },
      {
        title: 'Stop sharing for good',
        note: 'You keep your world. Nothing passes between you and them again',
        press: () => {
          host.leave();
          hideMenu();
        },
      },
    ]);
  });

  // An invite is read once and taken out of the address, so it is not left in the history or passed on by accident.
  const invite = /^#join=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1];
  if (invite) history.replaceState(null, '', location.pathname + location.search);
  if (invite) invited(invite);
  else home();
  void canShare().then((can) => {
    sharing = can;
    if (can && isShowing(homeMenu)) home();
  });
}
