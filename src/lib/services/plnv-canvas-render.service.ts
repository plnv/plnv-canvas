import { Injectable, OnDestroy, SimpleChanges } from '@angular/core';
import { auditTime, MonoTypeOperatorFunction, BehaviorSubject } from 'rxjs';

import { enqueue, forget } from './frames';

export type RenderTask = (ctx: unknown) => void;
export type NeedRedraw = () => boolean;

export function renderAudit<T>(fps = 60): MonoTypeOperatorFunction<T> {
    return auditTime(Math.round(1000 / fps));
}

@Injectable()
export class PlnvCanvasRenderService<T> implements OnDestroy {
    public canvasElement!: HTMLCanvasElement;
    public context!: T;
    public height = 0;
    public scaleSize = 1;
    public width = 0;

    private readonly sizes = new BehaviorSubject({width: 0, height: 0});
    readonly areaDimensions$ = this.sizes.asObservable();
    private layers = new WeakMap<Node, {draw: RenderTask; animate: NeedRedraw}>();
    private tasks: {draw: RenderTask; animate: NeedRedraw}[] = [];
    private dirty = true;
    private paused = false;
    private disposed = false;

    get renderPaused() { return this.paused; }
    set renderPaused(value: boolean) {
        if (value === this.paused) return;
        this.paused = value;
        if (value) forget(this.paint);
        else this.changeDetection();
    }

    setAreaDimensions(width: number, height: number) {
        this.width = width;
        this.height = height;
        const last = this.sizes.value;
        if (last.width !== width || last.height !== height) this.sizes.next({width, height});
    }

    ngOnDestroy() {
        this.disposed = true;
        forget(this.paint);
        this.tasks = [];
        this.layers = new WeakMap();
        this.sizes.complete();
        this.canvasElement = null as unknown as HTMLCanvasElement;
        this.context = null as unknown as T;
    }

    public clearContext() {}

    // eslint-disable-next-line @typescript-eslint/no-unused-vars,@typescript-eslint/no-empty-function
    public scaleContext(dpr?: number): void {}

    // eslint-disable-next-line @typescript-eslint/no-unused-vars,@typescript-eslint/no-empty-function
    public lowMode(time: number): void {}

    public highMode() {}

    addElement(element: HTMLElement, draw: RenderTask, animate: NeedRedraw) {
        this.layers.set(element, {draw, animate});
        this.mutateElements();
    }

    removeElement(element: HTMLElement, _animate: NeedRedraw) {
        this.layers.delete(element);
        this.mutateElements();
    }

    mutateElements() {
        this.dirty = true;
        this.changeDetection();
    }

    mutateElementsNow() {
        this.dirty = true;
        forget(this.paint);
        this.paint();
    }

    changeDetection(_changes?: SimpleChanges) {
        if (this.ready()) enqueue(this.paint);
    }

    private ready() {
        return !this.disposed && !this.paused && this.context && this.width > 1 && this.height > 1;
    }

    do() {
        if (!this.ready()) return;
        if (this.dirty) {
            const next = [];
            for (let node = this.canvasElement.lastChild; node; node = node.previousSibling) {
                const layer = this.layers.get(node);
                if (layer) next.push(layer);
            }
            this.tasks = next;
            this.dirty = false;
        }
        for (const layer of this.tasks) layer.draw(this.context);
    }

    private readonly paint = () => {
        if (!this.ready()) return;
        this.clearContext();
        this.do();
        for (const layer of this.tasks) {
            if (layer.animate()) {
                this.changeDetection();
                break;
            }
        }
    };
}
