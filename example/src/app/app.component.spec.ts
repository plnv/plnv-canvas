import { Directive, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PlnvCanvasWebglDirective } from '@plnv/canvas';
import { AirLayer, LakeLayer } from './layers';
import { Breath, steering } from './breath';
import { AppComponent } from './app.component';

@Directive({ selector: '[airLayer],[lakeLayer]' })
class TestLayer {
  scene = input<unknown>();
  clock = input<unknown>();
  moving = input<boolean>();
}

describe('Weather scene controls', () => {
  function setup() {
    spyOn(Breath.prototype, 'start').and.resolveTo();
    spyOn(AppComponent.prototype, 'load').and.resolveTo();
    // Exercise the real dialog and signals on CI even without a WebGL context.
    TestBed.configureTestingModule({ imports: [AppComponent] }).overrideComponent(AppComponent, {
      add: { imports: [TestLayer] },
      remove: { imports: [PlnvCanvasWebglDirective, AirLayer, LakeLayer] },
    });
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    app.paused.set(true);
    app.webgl.set(true);
    app.choose('clear');
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    host.querySelector<HTMLButtonElement>('.configure')!.click();
    const panel = host.querySelector<HTMLDialogElement>('dialog.layers')!;
    return { fixture, app, panel };
  }

  it('lets labels and native controls toggle each layer without cancelling the click', () => {
    const { fixture, app, panel } = setup();
    const labels = panel.querySelectorAll<HTMLLabelElement>('label');
    const keys = ['mountains', 'water', 'droplets'] as const;
    expect(labels.length).toBe(keys.length);
    keys.forEach((key, index) => {
      const field = labels[index].querySelector('input')!;
      labels[index].click();
      fixture.detectChanges();
      expect(field.checked).toBeFalse();
      expect(app.scene()[key]).toBeFalse();
      expect(panel.open).toBeTrue();
      field.click();
      fixture.detectChanges();
      expect(field.checked).toBeTrue();
      expect(app.scene()[key]).toBeTrue();
    });
    panel.click();
    expect(panel.open).toBeFalse();
  });

  it('previews rain without resetting the chosen glass effect', () => {
    const { fixture, app, panel } = setup();
    panel.querySelectorAll('input')[2].click();
    panel.querySelector<HTMLButtonElement>('.preview-rain')!.click();
    fixture.detectChanges();
    expect(app.scene().weather).toBe('rain');
    expect(app.scene().droplets).toBeFalse();
    expect(panel.querySelector('.preview-rain')).toBeNull();
    expect(panel.open).toBeTrue();
  });

  it('uses the louder channel and keeps a mono fallback', () => {
    expect(steering(1, 0.1, true)).toBeLessThan(0);
    expect(steering(0.1, 1, true)).toBeGreaterThan(0);
    expect(steering(1, 1, true)).toBe(0);
    expect(steering(1, 1, false)).toBe(1);
  });
});
