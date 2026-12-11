import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TPipe } from '../pipes/t.pipe';

/**
 * Brand lockup: the square-kufic "رواق" mark (vector, redrawn from public/logo.jpg on a 22/20 grid) beside the
 * name and trade line. Everything is `currentColor`, so it follows the surrounding text colour and the dark theme.
 * `size` is the mark's height in px; the words scale with it. `wordmark=false` leaves the mark alone.
 */
@Component({
  selector: 'app-logo',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.--logo-h.px]': 'size()' },
  template: `
    <svg class="mark" viewBox="0 0 148 340" [attr.height]="size()" [attr.width]="(size() * 148) / 340" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M0 42.7L84 98.7V42.7L148 0V220H126V41.1L106 54.4V139.1L22 83.1V109.5L0 94.8Z" />
      <path d="M0 118.8L22 133.5V220H0Z" />
      <path fill-rule="evenodd" d="M42 120.4L64 135.1V156H84V144.4L106 159.1V178H64V340H0V262H42ZM22 284V318H42V284Z" />
      <path d="M84 198H106V220H84Z" />
      <path d="M16 240H34V258H16Z" />
      <path d="M84 240H148V340H84V318H126V262H106V276H116V298H84Z" />
    </svg>
    @if (wordmark()) {
      <span class="words"><b>{{ 'brand.name' | t }}</b><small>{{ 'brand.sub' | t }}</small></span>
    } @else {
      <span class="sr">{{ 'brand.name' | t }}</span>
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: calc(var(--logo-h) * .22); color: inherit; line-height: 1; }
    .mark { flex: none; display: block; }
    .words { display: grid; gap: calc(var(--logo-h) * .1); white-space: nowrap; }
    b { font: 700 calc(var(--logo-h) * .4) / 1.15 var(--fh); }
    small { font: 400 max(11px, calc(var(--logo-h) * .25)) / 1.2 var(--fb); color: color-mix(in srgb, currentColor 72%, transparent); }
    .sr { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  `,
})
export class Logo {
  readonly size = input(44);
  readonly wordmark = input(true);
}
