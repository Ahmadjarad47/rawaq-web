import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';

@Pipe({ name: 'kwd', pure: false })
export class KwdPipe implements PipeTransform {
  private readonly i18n = inject(I18n);
  transform(n: number | null | undefined): string { return this.i18n.money(n ?? 0); }
}
@Pipe({ name: 'fdate', pure: false })
export class FDatePipe implements PipeTransform {
  private readonly i18n = inject(I18n);
  transform(v: string | number | null | undefined): string { return v ? this.i18n.date(v) : '—'; }
}
