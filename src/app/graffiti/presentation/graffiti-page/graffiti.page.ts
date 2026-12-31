import { Component, inject, OnInit } from '@angular/core';
import { IonButton, IonContent, IonSpinner } from '@ionic/angular/standalone';
import { GraffitiFeedService } from '../../application/services/graffiti-feed.service';
import { GraffitiReelsComponent } from '../components/graffiti-reels/graffiti-reels';
import { environment } from 'src/environments/environment';

@Component({
  selector: 'gm-graffiti',
  templateUrl: './graffiti.page.html',
  styleUrls: ['./graffiti.page.scss'],
  imports: [
    IonButton, IonContent, IonSpinner,
    GraffitiReelsComponent,
  ],
})
export class GraffitiPage implements OnInit {
  readonly feed = inject(GraffitiFeedService);

  readonly appName = environment.appName;

  ngOnInit(): void {
    void this.feed.loadFirst();
  }

  onReachedEnd(): void {
    void this.feed.loadNext();
  }

  onMovedToArtwork(): void {
    this.feed.dismissRefreshError();
  }

  onRetry(): void {
    void this.feed.retry();
  }

  onRefresh(): void {
    void this.feed.refresh();
  }
}
