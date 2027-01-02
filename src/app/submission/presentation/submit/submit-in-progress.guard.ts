import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { AlertController } from '@ionic/angular/standalone';

/** What the guard needs to know of the form it leaves: whether a publish is under way. */
export interface PublishingForm {
  submitting(): boolean;
}

/**
 * Leaving the form while it publishes asks first. Leaving does not stop the
 * upload: the request keeps going and the graffiti is created anyway, so the
 * alert says so. Resolves `true` to leave, `false` to stay.
 */
export async function confirmLeave(form: PublishingForm, alerts: AlertController): Promise<boolean> {
  if (!form.submitting()) return true;
  const alert = await alerts.create({
    header: 'El alta está en marcha',
    message: 'Salir no la detiene: la obra se publicará igual.',
    buttons: [
      { text: 'Seguir esperando', role: 'stay' },
      { text: 'Salir', role: 'leave' },
    ],
  });
  await alert.present();
  const { role } = await alert.onDidDismiss();
  return role === 'leave';
}

/**
 * On the route of the form: every navigation away from it passes through here.
 * The hardware back button of a tab root does not navigate, so SubmitPage asks
 * for that one itself (ionViewWillEnter) and then leaves through the router.
 */
export const submitInProgressGuard: CanDeactivateFn<PublishingForm> = (form) =>
  confirmLeave(form, inject(AlertController));
