import { WebGLGpuTimer } from '../../src/webgl/index.js';
/** Optional render-only measurements. Never waits for the GPU or owns time. */
export class ShipMetrics {
  #timer: WebGLGpuTimer;
  #mode = '';
  #start = 0;
  #cpu: number[] = [];
  constructor(
    readonly gl: WebGL2RenderingContext,
    readonly now: () => number = () => performance.now(),
  ) {
    this.#timer = new WebGLGpuTimer(gl);
  }
  begin(mode: string): void {
    if (mode !== this.#mode) {
      this.#timer.dispose();
      this.#timer = new WebGLGpuTimer(this.gl);
      this.#mode = mode;
      this.#cpu = [];
    }
    this.#timer.poll();
    this.#start = this.now();
    this.#timer.begin();
  }
  end(): void {
    this.#timer.end();
    this.#cpu.push(this.now() - this.#start);
    if (this.#cpu.length > 32) this.#cpu.shift();
  }
  get text(): string {
    const gpu = this.#timer.stats;
    const cpu = this.#cpu.length
      ? this.#cpu.reduce((a, b) => a + b, 0) / this.#cpu.length
      : 0;
    return `CPU submit ${cpu.toFixed(2)} ms · GPU ${gpu.averageMs === null ? gpu.status : `${gpu.averageMs.toFixed(2)} ms`} · ${gpu.samples} GPU samples`;
  }
  dispose(): undefined {
    this.#timer.dispose();
  }
}
