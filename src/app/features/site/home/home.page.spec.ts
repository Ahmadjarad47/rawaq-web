import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { DOOR_FAMILIES } from '../../../domain/catalog/product';
import HomePage from './home.page';

describe('HomePage', () => {
  it('renders one link per door family and no 3D world', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('a.fam-card').length).toBe(DOOR_FAMILIES.length);
    expect(el.querySelector('canvas')).toBeNull();
    expect(el.querySelectorAll('details').length).toBe(5);
    expect(el.querySelector('h1')?.textContent?.trim()).toBeTruthy();
  });
});
