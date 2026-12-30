import { registerSW } from 'virtual:pwa-register';

export function initPwa(): void {
  if (typeof window === 'undefined') return;
  if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
  registerSW({ immediate: true });
}
