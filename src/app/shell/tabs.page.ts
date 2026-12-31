import { Component } from '@angular/core';
import { IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { cameraOutline, mapOutline, personOutline } from 'ionicons/icons';

/** The app's tab bar: Explorar, Subir and Perfil, in that order. */
@Component({
  selector: 'gm-tabs',
  templateUrl: './tabs.page.html',
  standalone: true,
  imports: [IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs],
})
export class TabsPage {
  constructor() {
    addIcons({ mapOutline, cameraOutline, personOutline });
  }
}
