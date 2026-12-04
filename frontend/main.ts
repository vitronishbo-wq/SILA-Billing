import { SilaBootController } from './boot';

const rootEl = document.getElementById('root');
if (rootEl) {
  window.__SILA_BOOTED__ = true;
  const boot = new SilaBootController(rootEl);
  void boot.mount();
}
