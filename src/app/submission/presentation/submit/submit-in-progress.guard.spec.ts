import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AlertController } from '@ionic/angular/standalone';

import { confirmLeave, PublishingForm, submitInProgressGuard } from './submit-in-progress.guard';

/** What the alert answers when it is dismissed: the button's role, or a backdrop tap. */
let dismissal: { role: string | undefined };
let alertCreate: jasmine.Spy;

function form(submitting: boolean): PublishingForm {
  return { submitting: () => submitting };
}

function alertsFake(): AlertController {
  return { create: alertCreate } as unknown as AlertController;
}

describe('submitInProgressGuard', () => {
  beforeEach(() => {
    dismissal = { role: 'stay' };
    alertCreate = jasmine.createSpy('create').and.callFake(async () => ({
      present: () => Promise.resolve(),
      onDidDismiss: () => Promise.resolve(dismissal),
    }));
    TestBed.configureTestingModule({ providers: [{ provide: AlertController, useValue: { create: alertCreate } }] });
  });

  it('lets the person leave without asking when nothing is being published', async () => {
    const leaves = await TestBed.runInInjectionContext(() =>
      submitInProgressGuard(form(false), {} as ActivatedRouteSnapshot, {} as RouterStateSnapshot, {} as RouterStateSnapshot)
    );

    expect(leaves).toBeTrue();
    expect(alertCreate).not.toHaveBeenCalled();
  });

  it('asks when a publish is under way, and says that leaving does not stop it', async () => {
    dismissal = { role: 'leave' };
    await TestBed.runInInjectionContext(() =>
      submitInProgressGuard(form(true), {} as ActivatedRouteSnapshot, {} as RouterStateSnapshot, {} as RouterStateSnapshot)
    );

    expect(alertCreate).toHaveBeenCalledTimes(1);
    const options = alertCreate.calls.mostRecent().args[0];
    expect(options.header).toBe('El alta está en marcha');
    expect(options.message).toContain('Salir no la detiene');
    expect(options.buttons.map((b: { text: string }) => b.text)).toEqual(['Seguir esperando', 'Salir']);
  });
});

describe('confirmLeave', () => {
  beforeEach(() => {
    dismissal = { role: 'stay' };
    alertCreate = jasmine.createSpy('create').and.callFake(async () => ({
      present: () => Promise.resolve(),
      onDidDismiss: () => Promise.resolve(dismissal),
    }));
  });

  it('leaves without asking when nothing is being published', async () => {
    expect(await confirmLeave(form(false), alertsFake())).toBeTrue();
    expect(alertCreate).not.toHaveBeenCalled();
  });

  it('stays when the person chooses to keep waiting', async () => {
    dismissal = { role: 'stay' };
    expect(await confirmLeave(form(true), alertsFake())).toBeFalse();
  });

  it('leaves when the person chooses to leave anyway', async () => {
    dismissal = { role: 'leave' };
    expect(await confirmLeave(form(true), alertsFake())).toBeTrue();
  });

  it('stays on a dismissal that is neither button: a backdrop tap or the hardware back', async () => {
    dismissal = { role: 'backdrop' };
    expect(await confirmLeave(form(true), alertsFake())).toBeFalse();

    dismissal = { role: undefined };
    expect(await confirmLeave(form(true), alertsFake())).toBeFalse();
  });

  it('asks again on each attempt to leave while the publish is under way', async () => {
    dismissal = { role: 'stay' };
    await confirmLeave(form(true), alertsFake());
    await confirmLeave(form(true), alertsFake());
    expect(alertCreate).toHaveBeenCalledTimes(2);
  });
});

/** The form on its route, publishing or not: only `submitting()` matters to the guard. */
@Component({ template: '', standalone: true })
class FormStubComponent {
  readonly submitting = signal(true);
}

@Component({ template: '', standalone: true })
class ElsewhereStubComponent {}

describe('submitInProgressGuard on its route', () => {
  beforeEach(() => {
    dismissal = { role: 'stay' };
    alertCreate = jasmine.createSpy('create').and.callFake(async () => ({
      present: () => Promise.resolve(),
      onDidDismiss: () => Promise.resolve(dismissal),
    }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'submit', component: FormStubComponent, canDeactivate: [submitInProgressGuard] },
          { path: 'catalog', component: ElsewhereStubComponent },
        ]),
        { provide: AlertController, useValue: { create: alertCreate } },
      ],
    });
  });

  it('asks when the route is left while the form is publishing, and stays on "seguir esperando"', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/submit', FormStubComponent);

    const left = await TestBed.inject(Router).navigateByUrl('/catalog');

    expect(alertCreate).toHaveBeenCalledTimes(1);
    expect(left).toBeFalse();
    expect(TestBed.inject(Router).url).toBe('/submit');
  });

  it('leaves when the person chooses "salir"', async () => {
    dismissal = { role: 'leave' };
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/submit', FormStubComponent);

    const left = await TestBed.inject(Router).navigateByUrl('/catalog');

    expect(alertCreate).toHaveBeenCalledTimes(1);
    expect(left).toBeTrue();
    expect(TestBed.inject(Router).url).toBe('/catalog');
  });
});
