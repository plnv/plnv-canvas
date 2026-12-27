import { Component, Input } from '@angular/core';

const paths = {
  camera: 'M3 6.5h4L9 4h6l2 2.5h4a1.5 1.5 0 0 1 1.5 1.5v10a2 2 0 0 1-2 2h-17a2 2 0 0 1-2-2V8A1.5 1.5 0 0 1 3 6.5Z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  live: 'M4.6 7.1a9 9 0 0 0 0 9.8m14.8 0a9 9 0 0 0 0-9.8M8 9.4a4.8 4.8 0 0 0 0 5.2m8 0a4.8 4.8 0 0 0 0-5.2M13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0',

  clear:
    'M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42m0-14.14-1.42 1.42m-11.3 11.3-1.42 1.42 M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  moon: 'M20.8 13A9 9 0 0 1 11 3.2 9.1 9.1 0 1 0 20.8 13Z',
  clouds: 'M6 18a4.5 4.5 0 1 1 .8-8.93A6.2 6.2 0 0 1 19 10.1 4 4 0 0 1 18 18H6Z',
  rain: 'M5 15a4.3 4.3 0 1 1 1.6-8.4 6 6 0 0 1 11.6 1A4 4 0 0 1 19 15M9 13l-2 5m6-3-2.6 6M17 13l-2 5',
  storm: 'M6 16a4.5 4.5 0 1 1 .5-8.97 6 6 0 0 1 11.7 1A4 4 0 0 1 18 16m-5-5-4 5h5l-4 6',
  snow: 'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2 3-2M9 20l3-2 3 2M3.5 10 7 9 6.5 5.5M17.5 18.5 17 15l3.5-1M6.5 18.5 7 15l-3.5-1M20.5 10 17 9l.5-3.5',
  fog: 'M2 8h12m3 0h5M5 12h14M2 16h6m3 0h11',
  wind: 'M3 9h10a3 3 0 1 0-3-3M2 13h17a2.5 2.5 0 1 0-2.5-2.5M5 17h8a2.5 2.5 0 1 1-2.5 2.5',
  drop: 'M12 2c-2 4-7 9-7 13a7 7 0 0 0 14 0c0-4-5-9-7-13Z M9 15a3 3 0 0 0 3 3',
  locate: 'M21 3 3 10.4l7.8 2.7L13.5 21 21 3Z',
  chevron: 'M6 9l6 6 6-6',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0V5ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6',
  pause: 'M8 5v14m8-14v14',
  play: 'M6 4v16l13-8Z',
  expand: 'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',
  shrink: 'M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6',
  layers: 'M2 7l10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5',
  close: 'm6 6 12 12M6 18 18 6',
  dice: 'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c1.6 0 3-1.5 4-3m4-6c1-1.5 2.4-3 4-3h3m-3-3 3 3-3 3',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  github:
    'M12 2a10.2 10.2 0 0 0-3.22 19.87c.51.1.7-.22.7-.5l-.01-1.9c-2.85.62-3.45-1.22-3.45-1.22-.46-1.2-1.14-1.52-1.14-1.52-.93-.64.07-.63.07-.63 1.03.08 1.57 1.06 1.57 1.06.91 1.56 2.4 1.11 2.98.85a2.2 2.2 0 0 1 .65-1.37c-2.28-.26-4.68-1.14-4.68-5.06 0-1.12.4-2.04 1.06-2.76-.1-.26-.46-1.3.1-2.7 0 0 .86-.27 2.82 1.06a9.73 9.73 0 0 1 5.12 0c1.96-1.33 2.81-1.06 2.81-1.06.57 1.4.21 2.44.11 2.7.66.72 1.06 1.64 1.06 2.76 0 3.93-2.4 4.8-4.69 5.05.37.32.7.94.7 1.91v2.83c0 .28.19.6.7.5A10.2 10.2 0 0 0 12 2Z',
};
@Component({
  selector: 'glyph',
  host: { 'aria-hidden': 'true' },
  template: `<svg
    viewBox="0 0 24 24"
    width="100%"
    height="100%"
    stroke-linecap="round"
    stroke-linejoin="round"
    [attr.stroke]="name === 'github' ? 'none' : 'currentColor'"
    [attr.stroke-width]="name === 'pause' ? 3 : 1.75"
    [attr.fill]="name === 'github' || name === 'play' ? 'currentColor' : 'none'"
  >
    <path [attr.d]="path()" />
  </svg>`,
  styles: [':host{display:inline-flex;flex-shrink:0;width:20px;height:20px;}'],
})
export class Glyph {
  @Input({ required: true }) name!: keyof typeof paths;
  path() {
    return paths[this.name];
  }
}
