import { Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';

export interface DonutSlice {
  label: string;
  value: number;
}

// Paleta con contraste suficiente sobre el fondo oscuro y matices distinguibles entre sí.
const DONUT_PALETTE = ['#E8C873', '#5CC8F5', '#7EE0A8', '#F59AB3', '#B79CF5', '#F5A65B', '#8FD3D8', '#E4E4E9'];

@Component({
  selector: 'app-donut-chart',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './donut-chart.html',
  styleUrl: './donut-chart.scss',
})
export class DonutChartComponent {
  readonly data = input<DonutSlice[]>([]);
  readonly size = input(144);
  readonly thickness = input(18);

  protected readonly palette = DONUT_PALETTE;

  protected readonly total = computed(() => this.data().reduce((acc, s) => acc + s.value, 0));
  protected readonly radius = computed(() => (this.size() - this.thickness()) / 2);
  protected readonly circumference = computed(() => 2 * Math.PI * this.radius());

  protected readonly segments = computed(() => {
    const total = this.total();
    if (total <= 0) return [];

    const circ = this.circumference();
    let accumulated = 0;

    return this.data().map((slice, index) => {
      const length = (slice.value / total) * circ;
      const segment = {
        color: DONUT_PALETTE[index % DONUT_PALETTE.length],
        radius: this.radius(),
        length,
        offset: -accumulated,
        value: slice.value,
      };
      accumulated += length;
      return segment;
    });
  });

  protected percent(value: number): number {
    const total = this.total();
    return total > 0 ? (value / total) * 100 : 0;
  }
}