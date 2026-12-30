import { Component } from '@angular/core';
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
export class PrivacyPage {}
