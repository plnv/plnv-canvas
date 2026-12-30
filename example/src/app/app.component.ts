import { Component, DestroyRef, ElementRef, NgZone, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { PlnvCanvas2dDirective, PlnvCanvasWebglDirective } from '@plnv/canvas';
import { SharedLake } from './lake';
import { Breath } from './breath';
import { Glyph } from './icons';
import { Air2D, AirLayer, Lake2D, LakeLayer, Playback } from './layers';
import { City, findCities, Language, Observation, observation, places, Weather } from './weather';
import { Scene } from './landscape';

const labels: Record<Weather | 'auto', [string, string]> = {
  auto: ['Сейчас', 'Live'],
  clear: ['Ясно', 'Clear'],
  clouds: ['Облачно', 'Clouds'],
  rain: ['Дождь', 'Rain'],
  storm: ['Гроза', 'Storm'],
  snow: ['Снег', 'Snow'],
  fog: ['Туман', 'Fog'],
};
// Temp, apparent temp, humidity, wind. Used only in explicitly labelled previews.
const samples: Record<Weather, number[]> = {
  clear: [18, 17, 52, 2],
  clouds: [12, 10, 75, 3],
  rain: [8, 5, 89, 5],
  storm: [17, 14, 92, 11],
  snow: [-4, -9, 84, 4],
  fog: [6, 5, 98, 1],
};
type Mode = keyof typeof labels;
type Result = City & { detail?: string };
const params = new URLSearchParams(location.search);

@Component({
  selector: 'app-root',
  imports: [
    Glyph,
    PlnvCanvasWebglDirective,
    PlnvCanvas2dDirective,
    LakeLayer,
    AirLayer,
    Lake2D,
    Air2D,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  readonly modes = Object.keys(labels) as Mode[];
  readonly lang = signal<Language>(params.get('lang') === 'en' ? 'en' : 'ru');
  readonly webgl = signal(
    !params.has('2d') && !!document.createElement('canvas').getContext('webgl2'),
  );
  readonly clock = new Playback();
  private resizeScene = () => {};
  readonly lake = new SharedLake(this.clock.sailing);
  @ViewChild('guest',{static:true}) guest!: ElementRef<HTMLCanvasElement>;
  voiceLabel() {
    switch(this.lake.state()) {
      case 'asking': return this.text('Отменить','Cancel');
      case 'waiting': return this.text('Ждём ответ · Отмена','Waiting · Cancel');
      case 'connecting': return this.text('Соединяем · Отмена','Connecting · Cancel');
      case 'live': return this.lake.far() ? this.text('Далеко · Завершить','Too far · Hang up') : this.text('В эфире · Завершить','Live · Hang up');
      case 'error': return this.text('Нет связи · Повторить','Voice failed · Retry');
      default: return this.lake.invited() ? this.text('Принять вызов','Answer call') : this.text('Голосом','Voice chat');
    }
  }
  private readonly preference = matchMedia('(prefers-color-scheme: dark)');
  readonly dark = signal(this.preference.matches);
  readonly mic = new Breath(this.clock);
  readonly micLabel = computed(() => {
    this.lang();
    if (this.mic.suspended()) return this.text('Включить микрофон', 'Enable microphone');
    if (this.mic.state() === 'unavailable') return this.text('Микрофон недоступен. Повторить', 'Microphone unavailable. Retry');
    if (!this.listening()) return this.text('Включить микрофон', 'Enable microphone');
    return this.text('Выключить микрофон', 'Mute microphone');
  });
  readonly listening = computed(() => ['on', 'quiet', 'asking'].includes(this.mic.state()));
  readonly city = signal<City>(places[0]);
  readonly reading = signal<Observation | null>(null);
  readonly status = signal<'loading' | 'offline' | 'online'>('loading');
  readonly now = signal(Date.now());
  readonly mode = signal<Mode>('auto');
  readonly override = signal<boolean | null>(null);
  readonly paused = signal(matchMedia('(prefers-reduced-motion: reduce)').matches);
  readonly visible = signal(!document.hidden);
  readonly playing = computed(() => this.visible() && !this.paused());
  readonly mountain = signal(true);
  readonly water = signal(true);
  readonly drops = signal(true);
  readonly seed = signal(0);
  readonly pixelScale = signal(1);
  readonly results = signal<Result[]>(places);
  readonly lookup = signal<'ready' | 'busy' | 'missing' | 'error' | 'denied'>('ready');
  private controller?: AbortController;
  private search?: AbortController;
  private lookupTimer = 0;
  private locationToken = 0;
  private attempted = 0;

  readonly scene = computed<Scene>(() => {
    const mode = this.mode(),
      current = this.reading();
    const weather = mode === 'auto' ? (current?.weather ?? 'clear') : mode;
    const wind = mode === 'auto' && current ? current.wind : samples[weather][3];
    return {
      weather,
      night: this.override() ?? this.dark(),
      water: this.water(),
      mountains: this.mountain(),
      droplets: this.drops(),
      seed: this.seed(),
      wind,
    };
  });
  readonly metrics = computed(() => {
    const observation = this.reading();
    if (this.mode() === 'auto' && observation) return observation;
    const [temp, feels, humidity, wind] = samples[this.scene().weather];
    return { temp, feels, humidity, wind };
  });
  readonly preview = computed(() => this.mode() !== 'auto' || this.override() !== null);
  readonly date = computed(() => {
    const options: Intl.DateTimeFormatOptions = {
      day: 'numeric',
      month: 'long',
      weekday: 'short',
      timeZone: this.reading()?.zone ?? this.city().zone,
    };
    return new Intl.DateTimeFormat(this.text('ru-RU', 'en-GB'), options).format(this.now());
  });

  constructor() {
    const destroy = inject(DestroyRef);
    const followTheme = () => {
      this.dark.set(this.preference.matches);
      this.override.set(null);
    };
    this.preference.addEventListener('change', followTheme);
    destroy.onDestroy(() => this.preference.removeEventListener('change', followTheme));
    effect(() => {
      const night = this.scene().night;
      document.documentElement.dataset['theme'] = night ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', night ? '#0b1a2e' : '#dae9f3');
    });

    effect(() => {
      document.documentElement.lang = this.lang();
      document.title = this.text('Погода', 'Weather') + ' · @plnv/canvas';
    });
    effect(() => this.clock.setPlaying(this.playing()));
    const resize = this.resizeScene = () => {
      // Keep the fill rate bounded even on Retina and 4K displays.
      const dpr = window.devicePixelRatio || 1;
      const scale = Math.min(
        1,
        Math.sqrt((document.querySelector('.camera[aria-pressed=true]') ? 1250000 : 2300000) / (innerWidth * innerHeight)) / dpr,
        3750 / (Math.max(innerWidth, innerHeight) * dpr),
      );
      this.pixelScale.set(scale);
    };
    const refresh = () => {
      this.visible.set(!document.hidden);
      if (document.hidden) { this.mic.stop(); this.lake.stopVoice(); }
      this.now.set(Date.now());
      const ttl = this.status() === 'offline' ? 120000 : 900000;
      if (!document.hidden && Date.now() - this.attempted >= ttl) this.load();
    };
    const disconnect = () => { this.mic.stop(); this.lake.stopVoice(); };
    window.addEventListener('pagehide', disconnect);
    const reconnect = () => this.load();
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('online', reconnect);
    document.addEventListener('visibilitychange', refresh);
    const ticker = window.setInterval(refresh, 15000);
    this.load();
    destroy.onDestroy(() => {
      clearInterval(ticker);
      window.removeEventListener('pagehide', disconnect);
      this.mic.stop();
      window.removeEventListener('resize', resize);
      window.removeEventListener('online', reconnect);
      document.removeEventListener('visibilitychange', refresh);
      this.controller?.abort();
      this.stopSearch();
    });
  }

  text(ru: string, en: string) {
    return this.lang() === 'ru' ? ru : en;
  }
  label(mode: Mode) {
    return this.text(...labels[mode]);
  }
  localTime(t: number) {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: this.reading()?.zone ?? this.city().zone,
    }).format(t);
  }
  selected(mode: Mode) {
    return this.mode() === mode && (mode !== 'auto' || this.override() === null);
  }
  choose(mode: Mode) {
    this.mode.set(mode);
    if (mode === 'auto') {
      this.override.set(null);
      if (this.status() === 'offline') this.load();
    }
  }
  shiftLight() {
    const next = !this.scene().night;
    this.override.set(next === this.dark() ? null : next);
  }
  closeOnBackdrop(event: MouseEvent, dialog: HTMLDialogElement): void {
    // Returning false from an Angular click listener also cancels nested checkbox clicks.
    if (event.target === dialog) dialog.close();
  }
  togglePause() {
    this.mic.stop();
    this.clock.sailing.grip(0,0,false,false,this.clock.time,true,this.dragId !== undefined);
    this.dragId = undefined;
    this.view.nativeElement.classList.remove('carrying');
    this.paused.update((value) => !value);
  }
  toggleMic() {
    if (this.mic.suspended()) {
      this.mic.resume();
      return;
    }
    if (this.listening()) {
      this.mic.stop();
      return;
    }
    this.paused.set(false);
    void this.mic.start();
  }
  @ViewChild('view',{static:true}) private view!: ElementRef<HTMLElement>;
  private readonly zone = inject(NgZone);
  private readonly destroy = inject(DestroyRef);
  private dragId?: number;

  ngOnInit() {
    // Movement only changes the canvas. Don't run Angular change detection
    // for every camera frame and pointer sample.
    const element = this.view.nativeElement;
    const abort = new AbortController();
    this.destroy.onDestroy(() => abort.abort());
    this.zone.runOutsideAngular(() => {
      this.lake.time=()=>this.clock.time;
      this.lake.start(this.guest.nativeElement);
      this.destroy.onDestroy(()=>this.lake.destroy());
      const camera = element.closest('main')?.querySelector('.camera');
      if (camera) {
        const observer = new MutationObserver(this.resizeScene);
        observer.observe(camera, {attributes:true, attributeFilter:['aria-pressed']});
        this.destroy.onDestroy(() => observer.disconnect());
      }
      element.addEventListener('lakepalm', e => this.palm(e), {signal: abort.signal});
      for (const event of ['pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture'] as const) {
        element.addEventListener(event, e => this.point(e), {signal: abort.signal});
      }
    });
  }

  palm(e: Event) {
    const detail = (e as CustomEvent).detail;
    const rect = this.view.nativeElement.getBoundingClientRect();
    if (!rect.height || !Number.isFinite(detail.x) || !Number.isFinite(detail.y)) return;
    if (this.dragId !== undefined || !this.clock.active) {
      detail.state = 'inactive';
      return;
    }
    const ratio = rect.width / rect.height;
    detail.state = this.clock.sailing.grip(detail.x * ratio, detail.y, detail.closed, detail.start, this.clock.time, detail.cancelled);
    this.view.nativeElement.classList.toggle('carrying', detail.state === 'held');
    if (!detail.cancelled && !detail.closed) this.clock.point(detail.x * ratio, detail.y, ratio, false);
  }

  point(e: PointerEvent) {
    const view = this.view.nativeElement;
    if (!e.isPrimary || (this.dragId !== undefined && e.pointerId !== this.dragId)) return;
    const {left, top, width, height} = view.getBoundingClientRect();
    if (!height) return;
    const x = (e.clientX-left)/height, y = (e.clientY-top)/height;
    const down = e.type === 'pointerdown' && e.button === 0;
    const moving = e.type === 'pointermove';
    if (!down && !moving) {
      if (this.dragId === undefined) return;
      this.clock.sailing.grip(x,y,false,false,this.clock.time,e.type !== 'pointerup',true);
      this.dragId = undefined;
      view.classList.remove('carrying');
      view.style.cursor = '';
      return;
    }
    if (!this.clock.active) return;
    const state = this.clock.sailing.grip(x,y,down || this.dragId !== undefined,down,this.clock.time,false,true);
    view.style.cursor = state === 'held' ? 'grabbing' : state === 'near' ? 'grab' : '';
    if (state === 'held') {
      if (down) {
        view.classList.add('carrying');
        this.dragId = e.pointerId;
        view.setPointerCapture(e.pointerId);
      }
    } else if (state !== 'inactive') this.clock.point(x,y,width/height,down);
  }
  async load() {
    this.controller?.abort();
    const c = (this.controller = new AbortController());
    this.attempted = Date.now();
    const id = setTimeout(() => c.abort(), 8500);
    if (!this.reading()) this.status.set('loading');
    try {
      const reading = await observation(this.city(), c.signal);
      if (c === this.controller) {
        this.reading.set(reading);
        this.status.set('online');
      }
    } catch {
      if (c === this.controller) this.status.set('offline');
    } finally {
      clearTimeout(id);
    }
  }

  stopSearch() {
    this.locationToken++;
    clearTimeout(this.lookupTimer);
    this.search?.abort();
    this.search = undefined;
    this.results.set(places);
    this.lookup.set('ready');
  }
  pick(city: City, dialog: HTMLDialogElement) {
    this.stopSearch();
    dialog.close();
    this.city.set(city);
    this.reading.set(null);
    this.mode.set('auto');
    this.override.set(null);
    this.load();
  }
  locate(dialog: HTMLDialogElement) {
    this.stopSearch();
    if (!navigator.geolocation) {
      this.lookup.set('denied');
      return;
    }
    this.lookup.set('busy');
    const token = this.locationToken;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (token !== this.locationToken || !dialog.open) return;
        this.pick(
          {
            ru: 'Моё место',
            en: 'My location',
            zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            lat: +coords.latitude.toFixed(2),
            lon: +coords.longitude.toFixed(2),
          },
          dialog,
        );
      },
      () => {
        if (token === this.locationToken) this.lookup.set('denied');
      },
      { timeout: 8000, maximumAge: 300000 },
    );
  }
  query(value: string) {
    this.stopSearch();
    if (value.trim().length < 2) return;
    this.lookup.set('busy');
    this.results.set([]);
    const c = (this.search = new AbortController());
    this.lookupTimer = window.setTimeout(async () => {
      const id = setTimeout(() => c.abort(), 7000);
      try {
        const cities = await findCities(value.trim(), this.lang(), c.signal);
        if (c === this.search && !c.signal.aborted) {
          this.results.set(cities);
          this.lookup.set(cities.length ? 'ready' : 'missing');
        }
      } catch {
        if (c === this.search) this.lookup.set('error');
      } finally {
        clearTimeout(id);
      }
    }, 350);
  }
}
