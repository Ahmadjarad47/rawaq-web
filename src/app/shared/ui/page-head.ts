import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-page-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="page-head"><div><h1>{{ title() }}</h1>@if (sub()) {<p class="muted">{{ sub() }}</p>}</div><div class="row"><ng-content /></div></div>`,
})
export class PageHead { readonly title = input.required<string>(); readonly sub = input(''); }
