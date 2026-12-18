// USB installation is deliberately separate from simulator playback.
(() => {
  'use strict';
  const file = document.querySelector('.transfers .download').href;
  const sha256 = '20b034f878a2d941ac2694014dd279c731d2cc74f012019369f25ba2e05aea1e';
  const dialog = document.createElement('dialog');
  dialog.id = 'installer';
  dialog.setAttribute('aria-labelledby', 'install-title');
  dialog.setAttribute('aria-describedby', 'install-message install-warning');
  dialog.innerHTML = `
    <button class="dismiss" type="button" aria-label="Close installer" autofocus>
      <svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg>
    </button>
    <div class="install-app"><img src="assets/island.svg" alt="" width="32" height="32">The Islands You Missed</div>
    <div aria-live="polite" aria-atomic="true">
      <h2 id="install-title"></h2>
      <p id="install-message"></p>
    </div>
    <p id="install-warning"><strong>Back up your board first.</strong> Installing replaces the current program and can erase saved files.</p>
    <div class="transfer-status" hidden>
      <progress max="100" aria-label="Installation progress"></progress>
      <span></span>
    </div>
    <div class="install-actions">
      <button type="button" id="continue-install"></button>
      <a download>Download HEX</a>
    </div>`;
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const action = find('#continue-install');
  const dismiss = find('.dismiss');
  const manual = find('a');
  const meter = find('progress');
  const status = find('.transfer-status');
  const warning = find('#install-warning');
  manual.href = file;
  let program, fetchController, busy = false, next;

  function panel(title, message, label, handler, warn = false) {
    find('#install-title').textContent = title;
    find('#install-message').textContent = message;
    warning.hidden = !warn;
    status.hidden = true;
    manual.hidden = busy || handler === close;
    dismiss.disabled = busy;
    action.hidden = !label;
    action.disabled = !handler;
    action.textContent = label || '';
    next = handler;
    if (!busy && handler && dialog.open && document.activeElement === document.body) action.focus();
  }
  function close() {
    if (!busy) dialog.close();
  }
  function fallback(title, reason) {
    panel(title, reason + ' You can download the HEX file and copy it to the MICROBIT drive instead.',
          null, null, true);
  }

  // Fetch and verify before the pairing click so the chooser can open with a
  // fresh user gesture. Never send a cached error page or an unknown image.
  async function prepare() {
    if (!window.isSecureContext || location.protocol === 'file:') {
      fallback('Open the live site', 'Direct installation needs the HTTPS site in Chrome or Edge.');
      return;
    }
    if (typeof navigator.usb?.requestDevice !== 'function') {
      fallback('USB is unavailable', 'For a direct install, open this page in Chrome or Edge on a computer.');
      return;
    }
    if (!window.MicrobitUSB?.createUSBConnection) {
      fallback('Installer unavailable', 'Reload this page to try again.');
      return;
    }
    const controller = fetchController = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    panel('Install on micro:bit', 'Connect a micro:bit V2 with a USB data cable.', 'Checking program…', null, true);
    try {
      if (!program) {
        const response = await fetch(file, { cache: 'no-cache', signal: controller.signal });
        if (!response.ok) throw new Error('download');
        const bytes = await response.arrayBuffer();
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
        if (hash !== sha256) throw new Error('checksum');
        program = new TextDecoder().decode(bytes);
      }
      if (dialog.open && fetchController === controller) ready();
    } catch (error) {
      if (dialog.open && fetchController === controller) {
        const badFile = error.message === 'checksum';
        panel('Program check failed', badFile
          ? 'The file differs from the verified version. No board was changed. Reload this page before trying again.'
          : 'The program could not be downloaded. Check your internet connection and try again.',
          'Try again', prepare);
        if (badFile) manual.hidden = true;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  function ready() {
    panel('Install on micro:bit', 'Connect your micro:bit V2 with a USB data cable. Select it in the browser and click Connect to start installation.',
          'Choose board & install', install, true);
  }
  function progress(stage, fraction) {
    if (!status.hidden && stage === 'FullFlashing' && Number.isFinite(fraction)) {
      const value = Math.floor(fraction * 100);
      meter.value = value;
      find('.transfer-status span').textContent = value === 100 ? 'Finishing…' : value + '%';
    }
  }
  function leave(event) {
    event.preventDefault();
    event.returnValue = true;
  }
  function failure(error, writing) {
    const code = error.code;
    const name = error.cause?.name || error.name;
    if (!writing && (code === 'no-device-selected' || name === 'NotFoundError')) {
      panel('No board selected', 'Nothing was installed. Choose your micro:bit V2 when you’re ready.',
            'Choose board & install', install, true);
      return;
    }
    let text;
    if (code === 'wrong-board' || /recognise the Board ID/i.test(error.message)) {
      text = 'This instrument requires a micro:bit V2. Nothing was installed. Connect a V2 and try again.';
    } else if (code === 'device-in-use') {
      text = 'Close other tabs and apps using your micro:bit, then reconnect it and try again.';
    } else if (code === 'device-disconnected') {
      text = 'The USB connection was lost. Reconnect your micro:bit with a data cable and try again.';
    } else if (code === 'firmware-update-required') {
      text = 'This board does not have a usable WebUSB interface. Check the board firmware or use Download HEX.';
    } else if (name === 'SecurityError' || name === 'NotAllowedError') {
      text = 'USB access was blocked. Check the browser’s site permissions or use Download HEX.';
    } else {
      text = 'Reconnect your micro:bit, close other apps using it and try again. You can also copy the HEX file to the MICROBIT drive.';
    }
    panel(writing ? 'Installation interrupted' : 'Couldn’t connect', text, 'Choose board & install', install, true);
  }

  async function install() {
    if (!program || busy || !dialog.open) return;
    busy = true;
    panel('Choose your micro:bit', 'Select a micro:bit V2 in the browser’s USB window, then click Connect.');
    let usb, device, error, writing = false;
    try {
      // Each attempt gets a new connection and always prompts for a device.
      usb = MicrobitUSB.createUSBConnection({
        deviceSelectionMode: MicrobitUSB.DeviceSelectionMode.AlwaysAsk,
        pauseOnHidden: false,
        logging: { log() {}, event() {}, error() {} }
      });
      await usb.initialize();
      usb.addEventListener('afterrequestdevice', () => {
        panel('Checking the board', 'Keep the USB cable connected while we check the micro:bit version.');
      });
      await usb.connect();
      device = usb.getDevice();
      if (usb.getBoardVersion() !== 'V2') throw Object.assign(new Error(), {code: 'wrong-board'});
      writing = true;
      window.addEventListener('beforeunload', leave);
      panel('Installing…', 'Keep this page open and the USB cable connected until installation finishes.');
      meter.removeAttribute('value');
      find('.transfer-status span').textContent = 'Starting…';
      status.hidden = false;
      await usb.flash(async version => {
        if (version !== 'V2' || usb.getDevice() !== device) throw new Error('Board changed');
        return program;
      }, { partial: false, minimumProgressIncrement: 0.01, progress });
    } catch (cause) {
      error = cause;
    } finally {
      window.removeEventListener('beforeunload', leave);
      if (usb) {
        device ||= usb.getDevice();
        try { await usb.disconnect(); } catch { /* Device may be unplugged. */ }
        usb.dispose();
        if (device?.opened) await device.close().catch(() => {});
      }
      busy = false;
    }
    if (error) failure(error, writing);
    else panel('Installed!', 'Your micro:bit is ready. Hold it flat and press B to hear the first island.', 'Done', close);
    action.focus();
  }
  for (const button of document.querySelectorAll('.install')) {
    button.addEventListener('click', () => {
      if (dialog.open || busy) return;
      document.dispatchEvent(new Event('installer-open'));
      dialog.showModal();
      prepare();
    });
  }
  action.addEventListener('click', () => next?.());
  dismiss.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
  dialog.addEventListener('close', () => {
    fetchController?.abort();
    fetchController = null;
  });
})();
