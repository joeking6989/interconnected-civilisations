import type { Reveal } from '@holobiont/reveal';
import { HOME_GUIDE, type Guide } from '@holobiont/scientist';
import { tideFamily } from '@holobiont/rules';
import { SIDES, type Legacy, type Side } from '@holobiont/simulation';
import { feel, Sound } from './audio';
import { Coach } from './coach';
import { CoastWorld } from './coast/world';
import { EverySeatHost, type Host } from './host';
import { Hud } from './hud';
import { fill, focusWorld, sheet, text } from './page';
import { ReefWorld } from './reef/world';
import { revealPage } from './reveal';
import { LeafWorld } from './leaf/world';
import { SkyWorld } from './sky/world';
import { Screen } from './scene/screen';
import type { Action, Readout } from './readout';
import type { Listener, Session, WorldEvent } from './session';
import { handOnPage, type Bequest } from './season';
import { townAction, townPage, type TownDesk } from './town';
import type { World } from './world';

/** What to try from each seat when one visitor is playing them all. */
const TRY = {
  coast:
    'You keep them all. Hold the light on the dark water at either edge, then go to the reef and watch the kelp.',
  reef: 'Press below a tall vent and drag up into it. Hold it there, then go to the lighthouse and watch the sky.',
  sky: 'Drop water on one side, then go to the lighthouse. Or float over a side while the lamp there is cooling.',
  leaf: 'Keep four drops on the leaf for a while, then go to the lighthouse and watch the lamp oil.',
};

const SEAT: Record<Side, string> = { coast: 'lighthouse', reef: 'reef', sky: 'sky', leaf: 'leaf' };

/** Runs whichever world is on screen, and whatever is keeping its time. */
export class Game implements Listener {
  world: World;
  coach: Coach;
  private readonly screen: Screen;
  private readonly hud = new Hud();
  private readonly worlds: { coast?: CoastWorld; reef?: ReefWorld; sky?: SkyWorld; leaf?: LeafWorld } = {};
  private host: Host | null = null;
  private sound: Sound | undefined;
  /** Lessons and cards belong to solo play. Shared time cannot stop for one reader. */
  private solo = true;
  /** Seats that have already had their opening hint. */
  private readonly told = new Set<Side>();

  private guide: Guide = HOME_GUIDE;
  /** Said after the night in the heading for as long as a machine is next door. */
  private company = '';
  /** The mark to keep if another season begins. */
  private keeping: number | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly seed: string,
  ) {
    this.screen = new Screen(canvas);
    this.world = this.open('coast');
    this.coach = new Coach(this.world);
  }

  private open(side: Side): World {
    // Each scene is built the first time it is needed, so opening the page stays quick.
    const world = this[side];
    this.screen.show(world.stage);
    return world;
  }

  private get coast(): CoastWorld {
    return (this.worlds.coast ??= new CoastWorld(this.seed));
  }
  private get reef(): ReefWorld {
    return (this.worlds.reef ??= new ReefWorld(this.seed));
  }
  private get sky(): SkyWorld {
    return (this.worlds.sky ??= new SkyWorld(this.seed));
  }
  private get leaf(): LeafWorld {
    return (this.worlds.leaf ??= new LeafWorld(this.seed));
  }

  /** Opens a page from a menu, with no world waiting behind it. */
  showPage(label: string, body: readonly Node[]): void {
    fill(label, body, () => this.putAway());
  }

  /** Opens something to read. A solo world waits while it is open. A shared one cannot. */
  private read(show: (close: () => void) => void): void {
    this.world.session.paused = this.solo;
    this.world.session.drop();
    show(() => this.putAway());
  }

  private putAway(): void {
    if (sheet.hidden) return;
    sheet.hidden = true;
    focusWorld();
    this.world.session.paused = false;
  }

  /** The reveal, and after it the offer of another season when there is somebody to play it with. */
  showReveal(reveal: Reveal, again?: (legacy: Legacy | null) => void): void {
    const { side, notebook, desk } = this.world;
    this.read((close) => {
      const more = again
        ? [
            text('h3', 'Another season'),
            text(
              'p',
              this.company === ''
                ? "If they ask for one too, you will share your weather again. You won't be told if they don't."
                : 'The machine will always have another.',
            ),
            ...handOnPage(side, desk, notebook.journal, ({ legacy, mark }) => {
              this.keeping = mark;
              again(legacy);
              close();
            }),
          ]
        : [];
      fill('What passed between', [...revealPage(reveal), ...more], close);
    });
  }

  /** Says for the rest of the visit that a machine keeps the world next door. */
  besideMachine(): void {
    this.company = ', beside a machine';
  }

  /** The other keeper asked as well, so a new pair of worlds is opening. */
  renewed(): void {
    this.world.notebook.handOn(this.keeping);
    this.keeping = null;
  }

  private get retiring(): Pick<TownDesk, 'retire'> {
    const { session, side, notebook, desk, solo } = this.world;
    if (!this.solo || !desk || session.state.nights < tideFamily.town.seasonNights) return {};
    const choose = ({ legacy, mark }: Bequest) => {
      this.putAway();
      solo.handOn(legacy);
      notebook.handOn(mark);
      this.coach.welcome(session.state.season);
    };
    return {
      retire: () =>
        this.read((close) => fill('Handing it on', handOnPage(side, desk, notebook.journal, choose), close)),
    };
  }

  /** Puts a world on screen and starts listening to it. */
  look(side: Side): void {
    this.putAway();
    this.world.session.drop();
    this.hud.clear();
    this.world = this.open(side);
    this.world.notebook.adopt(this.guide);
    this.coach = new Coach(this.world);
    for (const world of Object.values(this.worlds) as World[]) world.session.listener = null;
    this.world.session.listener = this;
  }

  playSolo(side: Side, lessons: boolean): void {
    this.solo = true;
    this.look(side);
    this.host = this.world.solo;
    this.coach.begin(lessons);
  }

  playEverySeat(): void {
    this.solo = false;
    this.host = new EverySeatHost(this.seed, {
      coast: this.coast.session,
      reef: this.reef.session,
      sky: this.sky.session,
      leaf: this.leaf.session,
    });
    this.sit('coast');
  }

  private sit(side: Side): void {
    this.look(side);
    if (this.told.has(side)) return;
    this.told.add(side);
    this.hud.say(TRY[side], 10);
  }

  /** Gives both scientists the newest field guide. */
  adopt(guide: Guide): void {
    this.guide = guide;
    this.world.notebook.adopt(guide);
  }

  playHosted(side: Side, host: (session: Session) => Host): void {
    this.solo = false;
    this.look(side);
    this.host = host(this.world.session);
  }

  /** Leaves whatever is being played. The world stays on screen behind the menu. */
  stop(): void {
    this.company = '';
    this.putAway();
    this.host?.stop?.();
    this.host = null;
    this.coach.dismiss();
    this.world.session.drop();
    this.hud.clear();
  }

  say(words: string, seconds?: number): void {
    this.hud.say(words, seconds);
  }

  /** One beat has landed in the world on screen. */
  hear(events: readonly WorldEvent[], refused: readonly string[]): void {
    const { world } = this;
    for (const event of events) {
      const news = world.news(event);
      if (news) this.hud.say(news);
      const cue = world.cue(event);
      if (cue) {
        this.sound?.play(cue);
        feel(cue);
      }
      if (!this.solo && event.kind === 'tide-turned') this.hud.say(world.script.report(event).title, 8);
    }
    // Any news worth seeing brings time back to its normal pace.
    if (events.length > 0) world.session.speed = 1;
    for (const reason of refused) {
      const words =
        reason === 'stale' ? 'That took too long to get through. Press it again.' : world.refusal(reason);
      if (words) this.hud.say(words, 3);
    }
    if (!this.solo) return;
    this.coach.tell(events);
    if (world.session.paused) this.hud.hush();
  }

  /** Free of the finger's exact timing: the world hears about it on its next beat. */
  press(x: number, y: number): void {
    const place = this.host && this.world.stage.pick(x, y);
    if (place) this.world.session.press(place);
  }
  drag(x: number, y: number): void {
    const place = this.world.session.touch && this.world.stage.pick(x, y);
    if (place) this.world.session.drag(place);
  }
  lift(): void {
    this.world.session.lift();
  }

  get cost() {
    return this.screen.cost;
  }

  setSound(on: boolean): void {
    if (on) this.sound ??= new Sound();
    this.sound?.setPlaying(on);
  }

  resize(): void {
    this.screen.resize();
  }
  frame(top: number, bottom: number): void {
    this.screen.frame(top, bottom);
  }

  private actions({ actions }: Readout): Action[] {
    const { notebook, desk } = this.world;
    const pages = desk
      ? [
          townAction(desk, () =>
            this.read((close) => fill('The town', townPage({ ...desk, ...this.retiring }), close)),
          ),
          notebook.action(() => this.read((close) => notebook.show(close))),
        ]
      : [];
    if (this.solo) return [...actions, ...pages];
    // Time shared with another world cannot be hurried.
    const list = [...actions.filter(({ key }) => key !== 'rest'), ...pages];
    const { host } = this;
    if (host instanceof EverySeatHost) {
      for (const other of SIDES.filter((side) => side !== this.world.side)) {
        const press = () => this.sit(other);
        list.push({
          key: `seat-${other}`,
          title: `Go to the ${SEAT[other]}`,
          note: 'You keep it too',
          ready: true,
          press,
        });
      }
      const show = () => this.showReveal(host.reveal());
      list.push({
        key: 'reveal',
        title: 'See what passed',
        note: 'Everything that crossed',
        ready: true,
        press: show,
      });
    }
    return list;
  }

  update(milliseconds: number): void {
    const { world, coach, host } = this;
    host?.advance(milliseconds);
    if (this.solo) coach.update();
    const guide = host && this.solo ? coach.guide : null;
    world.draw(guide, milliseconds);
    if (host) {
      const readout = world.readout(guide);
      this.hud.update(
        world.session.state,
        { ...readout, title: readout.title + this.company, actions: this.actions(readout) },
        !coach.reading,
      );
      const hint = world.session.paused ? null : world.hint();
      if (hint) this.hud.murmur(hint);
    }
    this.sound?.follow(world.sound());
    this.screen.render(milliseconds);
  }
}
