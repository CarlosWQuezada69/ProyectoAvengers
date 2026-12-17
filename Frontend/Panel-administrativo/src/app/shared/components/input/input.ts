import { Component, inject, ChangeDetectorRef, input, output, forwardRef, ChangeDetectionStrategy } from '@angular/core';
import { NG_VALUE_ACCESSOR, type ControlValueAccessor } from '@angular/forms';

let nextId = 0;

@Component({
  selector: 'app-input',
  imports: [],
  templateUrl: './input.html',
  styleUrl: './input.scss',
  providers: [{
    provide: NG_VALUE_ACCESSOR,
    useExisting: forwardRef(() => InputComponent),
    multi: true,
  }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InputComponent implements ControlValueAccessor {
  private cdr = inject(ChangeDetectorRef);

  readonly label = input('');
  readonly placeholder = input('');
  readonly type = input<'text' | 'email' | 'password' | 'number' | 'tel' | 'url'>('text');
  readonly disabled = input(false);
  readonly required = input(false);
  readonly optional = input(false);
  readonly error = input('');
  readonly hint = input('');
  readonly autocomplete = input('');
  readonly inputmode = input<'text' | 'numeric' | 'decimal' | 'tel' | 'email' | 'url' | 'search' | 'none'>('text');
  readonly maxlength = input<number | null>(null);
  readonly min = input<number | string | null>(null);
  readonly max = input<number | string | null>(null);
  readonly step = input<number | string | null>(null);
  readonly prefix = input('');
  readonly suffix = input('');
  readonly onBlur = output<void>();

  protected readonly id = `panel-field-${nextId++}`;
  protected value = '';
  protected touched = false;
  protected showPassword = false;

  private onChange: (v: string) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(v: string): void {
    this.value = v ?? '';
    // El valor llega de forma asíncrona (HTTP); con OnPush hay que marcar
    // el componente para que el input refleje el dato cargado.
    this.cdr.markForCheck();
  }
  registerOnChange(fn: (v: string) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(_isDisabled: boolean): void {
    /* handled via template */
  }

  protected onInput(value: string): void {
    this.value = value;
    this.onChange(value);
  }

  protected onBlurHandler(): void {
    if (!this.touched) {
      this.touched = true;
      this.onTouched();
    }
    this.onBlur.emit();
  }

  protected togglePassword(): void {
    this.showPassword = !this.showPassword;
  }
}
