// login.component.ts
import {
  Component,
  OnInit,
  OnDestroy,
  signal,
  computed,
  ViewChildren,
  QueryList,
  ElementRef,
  inject,
} from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  Validators,
  ReactiveFormsModule,
  AbstractControl,
} from '@angular/forms';
import { RouterLink, Router } from '@angular/router';

// ─────────────────────────────────────────────────────────────
//  Angular 17 Standalone Component
//  • New @if / @for control-flow  (no CommonModule needed)
//  • Signals for all reactive UI state
//  • Reactive Forms for validation
// ─────────────────────────────────────────────────────────────
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent implements OnInit, OnDestroy {

  // ── DI ──────────────────────────────────────────────────────
  private fb     = inject(FormBuilder);
  private router = inject(Router);

  // ── Forms ────────────────────────────────────────────────────
  emailForm!: FormGroup;
  phoneForm!: FormGroup;

  // ── UI Signals ───────────────────────────────────────────────
  authMode     = signal<'email' | 'phone'>('email');
  showPw       = signal(false);
  isLoading    = signal(false);
  formError    = signal('');
  loginSuccess = signal(false);

  // Focus (drives :class binding for input ring)
  emFocused = signal(false);
  pwFocused = signal(false);
  phFocused = signal(false);

  // OTP
  otpSending = signal(false);
  otpSent    = signal(false);
  otpDigits  = signal<string[]>(Array(6).fill(''));
  otpTimer   = signal(30);

  // Computed
  readonly isEmailMode = computed(() => this.authMode() === 'email');
  readonly isPhoneMode = computed(() => this.authMode() === 'phone');
  readonly otpFull     = computed(() => this.otpDigits().every(d => d !== ''));
  readonly otpSlots    = [0, 1, 2, 3, 4, 5]; // used in @for

  // OTP input refs for programmatic focus
  @ViewChildren('otpRef') otpRefs!: QueryList<ElementRef<HTMLInputElement>>;

  private timerRef: ReturnType<typeof setInterval> | null = null;

  // ── Lifecycle ─────────────────────────────────────────────────
  ngOnInit(): void {
    this.emailForm = this.fb.group({
      email:    ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      remember: [false],
    });

    this.phoneForm = this.fb.group({
      phone: ['', [
        Validators.required,
        Validators.pattern(/^\+?[\d\s\-]{8,15}$/),
      ]],
    });
  }

  ngOnDestroy(): void {
    this._clearTimer();
  }

  // ── Auth mode ─────────────────────────────────────────────────
  setAuthMode(mode: 'email' | 'phone'): void {
    this.authMode.set(mode);
    this.formError.set('');
    this.otpSent.set(false);
    this.otpDigits.set(Array(6).fill(''));
    this._clearTimer();
  }

  // ── Validation helper ─────────────────────────────────────────
  isInvalid(ctrl: AbstractControl | null): boolean {
    return !!(ctrl && ctrl.invalid && (ctrl.dirty || ctrl.touched));
  }

  ctrl(form: FormGroup, name: string): AbstractControl | null {
    return form.get(name);
  }

  // ── Toggle password visibility ────────────────────────────────
  togglePw(): void {
    this.showPw.update(v => !v);
  }

  // ── Social sign-in stubs ──────────────────────────────────────
  signInWithGoogle(): void {
    // TODO: inject your AuthService / OAuth provider
    console.log('[QuickBite] Google sign-in');
  }

  signInWithFacebook(): void {
    console.log('[QuickBite] Facebook sign-in');
  }

  // ── Email submit ──────────────────────────────────────────────
  async onEmailSubmit(): Promise<void> {
    if (this.emailForm.invalid) {
      this.emailForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.formError.set('');

    try {
      const { email, password, remember } = this.emailForm.getRawValue();
      await this._mockEmailAuth(email, password, remember);
      this._onSuccess();
    } catch (err: unknown) {
      this.formError.set(
        err instanceof Error ? err.message : 'Something went wrong. Please try again.',
      );
    } finally {
      this.isLoading.set(false);
    }
  }

  // ── Send OTP ──────────────────────────────────────────────────
  async sendOtp(): Promise<void> {
    if (this.phoneForm.invalid) {
      this.phoneForm.markAllAsTouched();
      return;
    }

    this.otpSending.set(true);
    this.formError.set('');

    try {
      await this._mockSendOtp(this.phoneForm.getRawValue().phone);
      this.otpSent.set(true);
      this.otpDigits.set(Array(6).fill(''));
      this._startTimer();
      // Focus first OTP box after the view updates
      setTimeout(() => this.otpRefs?.first?.nativeElement.focus(), 60);
    } catch {
      this.formError.set('Failed to send OTP. Please try again.');
    } finally {
      this.otpSending.set(false);
    }
  }

  resendOtp(): void {
    if (this.otpTimer() > 0) return;
    this.otpDigits.set(Array(6).fill(''));
    this._clearTimer();
    this.sendOtp();
  }

  // ── OTP input interaction ─────────────────────────────────────
  onOtpInput(event: Event, idx: number): void {
    const input = event.target as HTMLInputElement;
    const val   = input.value.replace(/\D/g, '').slice(-1);
    input.value = val;

    const next = [...this.otpDigits()];
    next[idx]  = val;
    this.otpDigits.set(next);

    if (val && idx < 5) {
      this.otpRefs.toArray()[idx + 1]?.nativeElement.focus();
    }
  }

  onOtpKeydown(event: KeyboardEvent, idx: number): void {
    if (event.key === 'Backspace' && !this.otpDigits()[idx] && idx > 0) {
      this.otpRefs.toArray()[idx - 1]?.nativeElement.focus();
    }
  }

  // ── Verify OTP submit ─────────────────────────────────────────
  async onOtpSubmit(): Promise<void> {
    if (!this.otpFull()) return;

    this.isLoading.set(true);
    this.formError.set('');

    try {
      const otp = this.otpDigits().join('');
      await this._mockVerifyOtp(this.phoneForm.getRawValue().phone, otp);
      this._onSuccess();
    } catch (err: unknown) {
      this.formError.set(
        err instanceof Error ? err.message : 'Invalid OTP. Please try again.',
      );
    } finally {
      this.isLoading.set(false);
    }
  }

  // ── Private ───────────────────────────────────────────────────
  private _onSuccess(): void {
    this.loginSuccess.set(true);
    setTimeout(() => this.router.navigate(['/home']), 1800);
  }

  private _startTimer(): void {
    this.otpTimer.set(30);
    this.timerRef = setInterval(() => {
      const t = this.otpTimer();
      t > 0 ? this.otpTimer.set(t - 1) : this._clearTimer();
    }, 1000);
  }

  private _clearTimer(): void {
    if (this.timerRef) { clearInterval(this.timerRef); this.timerRef = null; }
  }

  // ── Mock API stubs — swap with real AuthService ───────────────
  private _mockEmailAuth(email: string, _pw: string, _rem: boolean): Promise<void> {
    return new Promise((res, rej) =>
      setTimeout(() =>
        email === 'fail@test.com'
          ? rej(new Error('Wrong email or password. Please try again.'))
          : res(),
        1600,
      ),
    );
  }

  private _mockSendOtp(_phone: string): Promise<void> {
    return new Promise(res => setTimeout(res, 1200));
  }

  private _mockVerifyOtp(_phone: string, otp: string): Promise<void> {
    return new Promise((res, rej) =>
      setTimeout(() =>
        otp === '000000' ? rej(new Error('Invalid OTP. Please try again.')) : res(),
        1400,
      ),
    );
  }
}
