import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PlnvCanvas2dDirective, PlnvCanvasRenderService } from '@plnv/canvas';

@Component({
  imports:[PlnvCanvas2dDirective],
  template:'<div style="width:400px;height:200px"><canvas plnvCanvas2d [maxBitmapPixels]="20000" deferInitialSize></canvas></div>',
})
class Host {}

describe('Canvas frame scheduling', () => {
  it('coalesces requests, honors stacking order and drops destroyed work', () => {
    const raf = spyOn(window,'requestAnimationFrame').and.returnValue(0);
    const draws: string[] = [];
    function mount() {
      const service = new PlnvCanvasRenderService();
      const canvas = service.canvasElement = document.createElement('canvas');
      service.context = {};
      service.setAreaDimensions(100,100);
      for(const name of ['front','back']) {
        const node = canvas.appendChild(document.createElement('span'));
        service.addElement(node,()=>draws.push(name),()=>false);
      }
      service.changeDetection();
      return service;
    }
    const a=mount(), b=mount();
    b.ngOnDestroy();
    expect(raf).toHaveBeenCalledTimes(1);
    raf.calls.mostRecent().args[0](1);
    expect(draws).toEqual(['back','front']);
    a.renderPaused=true;
    a.mutateElementsNow();
    expect(draws.length).toBe(2);
    a.renderPaused=false;
    expect(raf).toHaveBeenCalledTimes(2);
    raf.calls.mostRecent().args[0](2);
    expect(draws.length).toBe(4);
    a.ngOnDestroy();
  });

  it('limits the initial allocation without changing layout', async () => {
    const fixture=TestBed.createComponent(Host);
    fixture.detectChanges();
    await Promise.resolve();
    const canvas=fixture.nativeElement.querySelector('canvas');
    expect(canvas.width).toBe(200);
    expect(canvas.height).toBe(100);
    expect(canvas.style.width).toBe('400px');
    fixture.destroy();
  });
});
