/**
 * Priority scheduler for audio preparation work (neural speech generation, model warm-up).
 *
 * Why it exists: the neural engine runs one inference at a time and a running inference
 * cannot be interrupted. Before this, every card change queued generation for four phrases
 * (two cards, both sides) in arrival order, so a student's click on the speaker could wait
 * behind work for cards they had already left. Here the click is P0 and is served first
 * among everything not yet started; work nobody wants any more never starts.
 *
 *   P0 playback the user asked for      P4 audio of the next cards
 *   P1 the current card                 P5 secondary prefetch / warm-up
 *   P2 glossary that is visible         P6 everything else
 *   P3 the next cards' data
 *
 * Guarantees:
 *  - one job per key: asking again joins the existing job (and promotes it if the new
 *    request is more urgent) instead of repeating the work;
 *  - a job that nobody is waiting for any more (every requester aborted) is dropped if it
 *    has not started, and its result is ignored by those requesters if it has;
 *  - a requester's own abort rejects only that requester, never the shared job;
 *  - the queue is bounded: when full, the least urgent queued job is dropped.
 */

export type AudioPriority = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export class AudioJobDropped extends Error {
  constructor(message = "audio-job-dropped") {
    super(message);
    this.name = "AudioJobDropped";
  }
}

export function isAbortLike(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || error.name === "AudioJobDropped");
}

interface Waiter<T> {
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
  signal?: AbortSignal;
  onAbort?: () => void;
  done: boolean;
}

interface Job<T> {
  key: string;
  priority: number;
  sequence: number;
  run: () => Promise<T>;
  waiters: Set<Waiter<T>>;
  started: boolean;
}

export interface SchedulerOptions {
  /** Jobs allowed to run at once. */
  concurrency: number;
  /** Jobs allowed to wait. When exceeded, the least urgent queued job is dropped. */
  maxQueued: number;
}

export interface ScheduleRequest<T> {
  key: string;
  priority: AudioPriority;
  run: () => Promise<T>;
  signal?: AbortSignal;
}

export interface SchedulerStats {
  queued: number;
  running: number;
  started: number;
  dropped: number;
  deduplicated: number;
}

function abortError(): Error {
  const error = new Error("The operation was aborted");
  error.name = "AbortError";
  return error;
}

export class AudioWorkScheduler {
  private readonly options: SchedulerOptions;
  private readonly jobs = new Map<string, Job<unknown>>();
  private queue: Array<Job<unknown>> = [];
  private running = 0;
  private sequence = 0;
  private counters = { started: 0, dropped: 0, deduplicated: 0 };

  constructor(options: SchedulerOptions) {
    this.options = options;
  }

  schedule<T>(request: ScheduleRequest<T>): Promise<T> {
    if (request.signal?.aborted) return Promise.reject(abortError());

    let job = this.jobs.get(request.key) as Job<T> | undefined;
    if (job) {
      this.counters.deduplicated += 1;
      // A more urgent requester promotes a job that has not started.
      if (!job.started && request.priority < job.priority) {
        job.priority = request.priority;
        this.sortQueue();
      }
    } else {
      job = { key: request.key, priority: request.priority, sequence: this.sequence++, run: request.run, waiters: new Set(), started: false };
      this.jobs.set(request.key, job as Job<unknown>);
      this.queue.push(job as Job<unknown>);
      this.sortQueue();
      this.enforceBound();
    }

    const owner = job;
    const promise = new Promise<T>((resolve, reject) => {
      const waiter: Waiter<T> = { resolve, reject, signal: request.signal, done: false };
      if (request.signal) {
        waiter.onAbort = () => {
          if (waiter.done) return;
          waiter.done = true;
          owner.waiters.delete(waiter);
          reject(abortError());
          // Nobody wants it any more: do not start it.
          if (!owner.started && owner.waiters.size === 0) this.remove(owner);
        };
        request.signal.addEventListener("abort", waiter.onAbort, { once: true });
      }
      owner.waiters.add(waiter);
    });
    // The job may have been dropped by enforceBound() just now (this very request was the
    // least urgent); its waiters were rejected there.
    queueMicrotask(() => this.pump());
    return promise;
  }

  stats(): SchedulerStats {
    return { queued: this.queue.length, running: this.running, ...this.counters };
  }

  /** Drops every job that has not started. Running jobs finish. */
  clearQueued(): void {
    for (const job of [...this.queue]) this.drop(job);
  }

  private sortQueue(): void {
    this.queue.sort((a, b) => a.priority - b.priority || a.sequence - b.sequence);
  }

  private enforceBound(): void {
    while (this.queue.length > this.options.maxQueued) {
      // Least urgent = last in the sorted queue.
      this.drop(this.queue[this.queue.length - 1]);
    }
  }

  private remove(job: Job<unknown>): void {
    this.queue = this.queue.filter((candidate) => candidate !== job);
    if (this.jobs.get(job.key) === job) this.jobs.delete(job.key);
  }

  private drop(job: Job<unknown>): void {
    this.remove(job);
    this.counters.dropped += 1;
    for (const waiter of job.waiters) this.settle(waiter, () => waiter.reject(new AudioJobDropped()));
    job.waiters.clear();
  }

  private settle<T>(waiter: Waiter<T>, action: () => void): void {
    if (waiter.done) return;
    waiter.done = true;
    if (waiter.signal && waiter.onAbort) waiter.signal.removeEventListener("abort", waiter.onAbort);
    action();
  }

  private pump(): void {
    while (this.running < this.options.concurrency && this.queue.length > 0) {
      const job = this.queue.shift() as Job<unknown>;
      if (job.waiters.size === 0) {
        if (this.jobs.get(job.key) === job) this.jobs.delete(job.key);
        continue;
      }
      job.started = true;
      this.running += 1;
      this.counters.started += 1;
      void job.run().then(
        (value) => {
          for (const waiter of job.waiters) this.settle(waiter, () => waiter.resolve(value));
        },
        (error) => {
          for (const waiter of job.waiters) this.settle(waiter, () => waiter.reject(error));
        },
      ).finally(() => {
        job.waiters.clear();
        if (this.jobs.get(job.key) === job) this.jobs.delete(job.key);
        this.running -= 1;
        this.pump();
      });
    }
  }
}
