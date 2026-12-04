import { Injectable, inject } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { Product } from '../../domain/catalog/product';
import { Alternative, AlternativeOptions, EtaRequest, EtaResult, estimateDelivery, suggestAlternatives } from '../../domain/planning/eta-engine';
import { ProductsFacade } from '../admin/catalog/products.facade';
import { AI_MESSAGES } from './ai.i18n';
import { SnapshotAdapter } from './snapshot.adapter';

/** Thin Angular wrapper around the pure ETA engine. Reading `estimate()` inside computed() tracks stock & orders. */
@Injectable({ providedIn: 'root' })
export class EtaService {
  private readonly adapter = inject(SnapshotAdapter);
  private readonly products = inject(ProductsFacade);
  readonly ready = this.adapter.ready;

  constructor() { inject(I18n).add(AI_MESSAGES); }

  load(): Promise<unknown> { return Promise.all([this.adapter.load(), this.products.load()]); }
  estimate(req: EtaRequest): EtaResult { return estimateDelivery(req, this.adapter.snapshot()); }
  alternatives(req: EtaRequest, options: AlternativeOptions): Alternative[] { return suggestAlternatives(req, this.adapter.snapshot(), options); }
  /** doors waiting in the production queue (for reason text) */
  queueDoors(): number { return this.adapter.snapshot().openOrdersLoad; }

  /** colours of the model + every other active model as replacement candidates */
  optionsFor(product: Product | undefined): AlternativeOptions {
    if (!product) return {};
    return {
      colors: product.colors,
      models: this.products.items().filter((p) => p.active && p.id !== product.id).map((p) => ({ id: p.id, type: p.type, family: p.family, colors: p.colors, ar: p.name, en: p.nameEn })),
    };
  }
  requestFor(product: Product, color: string, qty = 1, extra: Partial<EtaRequest> = {}): EtaRequest {
    return { type: product.type, family: product.family, color, qty, modelId: product.id, widthCm: product.width, heightCm: product.height, ...extra };
  }
}
