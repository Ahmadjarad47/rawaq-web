import { ChangeDetectionStrategy, Component, ElementRef, signal, viewChild } from '@angular/core';
import { MEDIA } from '../site.media';
import { RENDER_JOBS } from './render-jobs';

/**
 * DEV ONLY (/dev/renders). Renders the marketing stills from our own 3D doors and either POSTs them to a local
 * receiver (so they land in public/renders) or lists them for download. One dedicated WebGL context.
 */
@Component({
  selector: 'app-render-studio',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main style="padding:1.5rem;font:14px/1.6 system-ui;color:#eee;background:#111;min-block-size:100vh" dir="ltr">
      <h1 style="font:600 20px system-ui">Render studio ({{ jobsCount }} stills)</h1>
      <p>Receiver: <input #recv value="http://localhost:4390" style="inline-size:260px" /> <button (click)="run(recv.value)" [disabled]="busy()">Render all &amp; save</button></p>
      <pre style="white-space:pre-wrap">{{ log() }}</pre>
      <canvas #cv style="max-inline-size:480px;border:1px solid #444"></canvas>
    </main>`,
})
export default class RenderStudioPage {
  protected readonly jobsCount = RENDER_JOBS.length;
  protected readonly busy = signal(false);
  protected readonly log = signal('idle');
  private readonly cv = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');

  protected async run(receiver: string): Promise<void> {
    this.busy.set(true);
    const lines: string[] = [];
    const say = (m: string): void => { lines.push(m); this.log.set(lines.join('\n')); };
    try {
      const { DoorEngine } = await import('../../../shared/three/door-engine');
      const canvas = this.cv().nativeElement;
      const first = RENDER_JOBS[0];
      const engine = new DoorEngine(canvas, first.spec, { reducedMotion: () => true, wall: true, autoRotate: false, unit: 'cm' });
      for (const job of RENDER_JOBS) {
        const m = MEDIA[job.key];
        engine.setSpec(job.spec, false);
        // let the rig settle (setSpec is instant with animate=false, but give textures a frame)
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        const blob = await engine.snapshot(m.w, m.h, job.look);
        const path = m.src.replace(/^renders\//, '');
        const res = await fetch(`${receiver}/save?p=${encodeURIComponent(path)}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: blob });
        say(`${res.ok ? 'ok ' : 'ERR'} ${path} ${m.w}x${m.h} ${(blob.size / 1024).toFixed(0)}kB`);
      }
      engine.dispose();
      say('done');
    } catch (e) { say('FAILED: ' + (e as Error).message); }
    this.busy.set(false);
  }
}
