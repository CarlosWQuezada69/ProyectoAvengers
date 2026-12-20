import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ProductActionBarService } from '../../../core/services/product-action-bar.service';
import { IconComponent } from '../../icon/icon';

@Component({
  selector: 'app-product-mobile-bar',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-mobile-bar.html',
  styleUrls: ['./product-mobile-bar.scss']
})
export class ProductMobileBarComponent {
  protected readonly bar = inject(ProductActionBarService);
}
