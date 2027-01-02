import { TestBed } from '@angular/core/testing';

import { CreateGraffitiUseCase } from './create-graffiti.usecase';
import { SubmissionRepository } from '../domain/submission.repository';
import { NewGraffiti } from '../domain/models/submission.model';

describe('CreateGraffitiUseCase', () => {
  let create: jasmine.Spy<(graffiti: NewGraffiti, files: Blob[]) => Promise<string>>;

  beforeEach(() => {
    create = jasmine.createSpy('create').and.resolveTo('new-id');
    TestBed.configureTestingModule({
      providers: [{ provide: SubmissionRepository, useValue: { create } }],
    });
  });

  it('sends the confirmed latitude and longitude exactly', async () => {
    await TestBed.inject(CreateGraffitiUseCase).execute({
      category: 'c',
      location: { coordinates: { latitude: 41.387456, longitude: -3.703794 }, source: 'manual' },
      photos: [],
      declaredRights: false,
    });

    const [graffiti] = create.calls.mostRecent().args;
    expect(graffiti.latitude).toBe(41.387456);
    expect(graffiti.longitude).toBe(-3.703794);
    expect(graffiti.locationSource).toBe('manual');
  });
});
