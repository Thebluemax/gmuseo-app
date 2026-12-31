import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/standalone';

import { CategoriesPage } from './categories.page';
import { CategoryService } from '../../application/category.service';

describe('CategoriesPage', () => {
  it('has a header in the screen background, without the primary colour', async () => {
    TestBed.configureTestingModule({
      imports: [CategoriesPage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        provideIonicAngular(),
        {
          provide: CategoryService,
          useValue: {
            categories: signal([]),
            loading: signal(false),
            error: signal(null),
            loadList: () => Promise.resolve(),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(CategoriesPage);
    await fixture.whenStable();
    const toolbar = (fixture.nativeElement as HTMLElement).querySelector('ion-toolbar');

    expect(toolbar?.getAttribute('color')).toBeNull();
    expect(toolbar?.querySelector('ion-title')?.textContent?.trim()).toBe('Categorías');
  });
});
