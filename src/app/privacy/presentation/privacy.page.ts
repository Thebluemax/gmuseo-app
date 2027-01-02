import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar,
} from '@ionic/angular/standalone';

/** The privacy notice about the map and the address search. */
@Component({
  selector: 'gm-privacy',
  templateUrl: './privacy.page.html',
  standalone: true,
  imports: [IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar],
})
export class PrivacyPage {
  /**
   * Where "Volver" goes when the stack has nothing to pop. The access page is
   * in another outlet, so it is named by the link that opened the notice.
   */
  readonly backTo = inject(ActivatedRoute).snapshot.queryParamMap.get('from') === '/auth/login'
    ? '/auth/login'
    : '/tabs/catalog';
}
