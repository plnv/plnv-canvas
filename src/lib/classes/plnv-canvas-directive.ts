import { ElementRef, inject, Directive, Input, booleanAttribute, numberAttribute, Injector, OnDestroy, OnInit } from '@angular/core';
import { PlnvCanvasRenderService } from '../services/plnv-canvas-render.service';

export type ContextType = CanvasRenderingContext2D | WebGL2RenderingContext;

import { measureLater } from '../services/frames';

@Directive()
export abstract class PlnvCanvasHostBase<T = ContextType> implements OnInit, OnDestroy {
    @Input({transform: numberAttribute}) maxDpr = Infinity;
    @Input({transform: numberAttribute}) maxBitmapPixels = Infinity;
    @Input({transform: booleanAttribute}) deferInitialSize = false;
    @Input({transform: booleanAttribute}) set renderPaused(value: boolean) {
        this.renderService.renderPaused = value;
    }
    private cancelRead?: () => void;

    get dpr() {
        const budget = this.maxBitmapPixels >= 1 ? this.maxBitmapPixels : Infinity;
        return Math.min(window.devicePixelRatio || 1, this.maxDpr > 0 ? this.maxDpr : Infinity,
            Math.sqrt(budget / Math.max(1, this.width * this.height)));
    }
    public readonly injector = inject(Injector);

    public drawAll = () => {
        this.renderService.mutateElementsNow();
    };
    public height = 0;
    public width = 0;

    protected context!: T;
    protected canvasElement: HTMLCanvasElement;
    protected abstract readonly contextId: '2d' | 'webgl2';
    protected readonly renderService: PlnvCanvasRenderService<T> = inject(PlnvCanvasRenderService);

    private readonly elementRef: ElementRef<HTMLCanvasElement> = inject(ElementRef);
    private readonly resizeObserver: ResizeObserver;

    constructor() {
        this.canvasElement = this.elementRef.nativeElement;
        this.canvasElement.style.position = 'absolute';
        this.canvasElement.style.imageRendering = 'pixelated';

        this.resizeObserver = new ResizeObserver(([entry]) =>
            this.onResize(entry.contentRect.width, entry.contentRect.height),
        );
    }

    protected abstract get isPerformanceMode(): boolean;

    protected notifyPlnvCanvasRedraw(): void {
        this.renderService?.mutateElementsNow();
    }

    ngOnInit() {
        const parentElement = this.canvasElement.parentElement;
        if (!parentElement) {
            return;
        }
        this.context = this.canvasElement.getContext(this.contextId) as T;

        this.renderService.canvasElement = this.canvasElement;
        this.renderService.context = this.context;

        this.renderService.clearContext = () => this.clearContext();
        this.renderService.scaleContext = scale => this.scaleContext(scale);

        if (this.isPerformanceMode) {
            this.renderService.lowMode = (value) => this.lowMode(value);
            this.renderService.highMode = () => this.highMode();
        } else {
            this.renderService.lowMode = () => this.clearContext();
        }

        const measure = () => {
            const { clientWidth, clientHeight } = parentElement;
            return () => {
                if (!this.canvasElement) return;
                this.onResize(clientWidth, clientHeight);
                this.resizeObserver.observe(parentElement);
            };
        };
        if (this.deferInitialSize) this.cancelRead = measureLater(measure);
        else measure()();
    }

    ngOnDestroy() {
        this.cancelRead?.();
        this.resizeObserver.disconnect();
        this.setCanvasSize(0, 0, 0);
        this.canvasElement = null as unknown as HTMLCanvasElement;
        this.context = null as unknown as T;
    }

    protected abstract scaleContext(dpr?: number): void;
    protected abstract clearContext(): void;

    ngOnChanges() {
        if (this.context && this.width && this.height) this.onResize(this.width, this.height);
    }

    private onResize(width: number, height: number) {
        if (!this.context) return;
        width = Math.floor(width);
        height = Math.floor(height);
        if (this.width === width && this.height === height &&
            this.canvasElement.width === Math.floor(width * this.dpr) &&
            this.canvasElement.height === Math.floor(height * this.dpr)) return;
        this.width = width;
        this.height = height;
        this.highMode();
        this.renderService.changeDetection();
    }

    private lowMode(time: number): void {
        const oneToFloor = 1 - Math.floor(time / 50) * 0.1;
        const scale = Math.min(this.dpr, Math.max(oneToFloor, 0.6));
        this.setCanvasSize(this.width, this.height, scale);
        this.scaleContext(1);
        this.setServiceSize(this.width * scale, this.height * scale);
        this.renderService.scaleSize = scale;
    }

    private highMode(): void {
        const scale = this.dpr;
        this.setCanvasSize(this.width, this.height, scale);
        this.scaleContext(scale);
        this.setServiceSize();
        this.renderService.scaleSize = 1;
    }

    private setCanvasSize(width: number, height: number, scale: number, element = this.canvasElement): void {
        const w = Math.floor(width * scale), h = Math.floor(height * scale);
        // Shrink before growing to avoid an oversized intermediate allocation.
        if (element.width > w) element.width = w;
        if (element.height !== h) element.height = h;
        if (element.width !== w) element.width = w;
        element.style.width = this.width + 'px';
        element.style.height = this.height + 'px';
    }

    private setServiceSize(width: number = this.width, height: number = this.height): void {
        this.renderService.setAreaDimensions(Math.floor(width), Math.floor(height));
    }
}
