import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { ToastService } from '../../services/toast.service';
import { IconComponent } from '../icon/icon';

@Component({
  selector: 'app-toast-container',
  imports: [IconComponent],
  templateUrl: './toast.html',
  styleUrl: './toast.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastContainerComponent {
  protected toastService = inject(ToastService);
  readonly toasts = this.toastService.toasts;
}
