type Job = () => void;

// One queue per JS realm. Swap buffers so invalidations during paint belong
// to the next frame, including a layer requesting another draw of itself.
let waiting = new Set<Job>();
let running = new Set<Job>();
let id: number | undefined;

export function enqueue(job: Job) {
    waiting.add(job);
    if (id !== undefined) return;
    id = requestAnimationFrame(() => {
        id = undefined;
        [running, waiting] = [waiting, running];
        for (const draw of running) {
            running.delete(draw);
            try { draw(); }
            catch (error) { queueMicrotask(() => { throw error; }); }
        }
    });
}

export function forget(job: Job) {
    running.delete(job);
    waiting.delete(job);
    if (waiting.size === 0 && id !== undefined) {
        cancelAnimationFrame(id);
        id = undefined;
    }
}

const reads = new Set<() => Job>();
export function measureLater(read: () => Job) {
    if (!reads.size) queueMicrotask(() => {
        const writes = Array.from(reads, measure => measure());
        reads.clear();
        for (const write of writes) write();
    });
    reads.add(read);
    return () => reads.delete(read);
}
