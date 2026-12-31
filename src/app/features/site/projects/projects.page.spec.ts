import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROJECTS, SitePhoto, applySiteContent } from '../site.data';
import ProjectsPage from './projects.page';

const photo = (id: string): SitePhoto => ({ id, width: 1600, height: 1200, src: { '480': `/${id}/480`, '960': `/${id}/960`, '1600': `/${id}/1600`, jpg: `/${id}/jpg` } });

describe('ProjectsPage album', () => {
  // jsdom has no modal dialogs
  beforeEach(() => { HTMLDialogElement.prototype.showModal = vi.fn(); HTMLDialogElement.prototype.close = function () { this.dispatchEvent(new Event('close')); }; });
  afterEach(() => applySiteContent({ projects: [...DEFAULT_PROJECTS] }));

  it('shows the first photo as the cover and opens every photo of the project', async () => {
    applySiteContent({ projects: [{ ...DEFAULT_PROJECTS[0], photos: [photo('a'), photo('b')] }] });
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(ProjectsPage);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('.card-s img')?.getAttribute('src')).toBe('/a/jpg');
    expect(el.querySelector('app-project-album')).toBeNull();
    el.querySelector<HTMLButtonElement>('button.open')!.click();
    await f.whenStable();
    f.detectChanges();
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledOnce();
    expect(el.querySelectorAll('app-project-album .thumb').length).toBe(2);
    el.querySelector<HTMLButtonElement>('app-project-album .x')!.click();
    f.detectChanges();
    expect(el.querySelector('app-project-album')).toBeNull();
  });
});
