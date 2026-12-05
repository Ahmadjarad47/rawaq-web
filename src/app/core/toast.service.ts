import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

/** Same API as before (`toast.show(msg)`), now a Material snack bar. Provided by the admin route. */
@Injectable()
export class Toast {
  private readonly snack = inject(MatSnackBar);
  show(msg: string, ms = 2400): void {
    this.snack.open(msg, undefined, { duration: ms, panelClass: 'rq-toast' });
  }
}
