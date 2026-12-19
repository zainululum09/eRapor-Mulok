import Notiflix from 'notiflix';

let initialized = false;

export function initNotiflix() {
  if (initialized) return;
  initialized = true;

  Notiflix.Notify.init({
    width: '320px',
    position: 'right-top',
    distance: '16px',
    opacity: 0.98,
    borderRadius: '12px',
    timeout: 3600,
    messageMaxLength: 260,
    fontFamily: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    fontSize: '13px',
    useIcon: true,
    cssAnimation: true,
    cssAnimationDuration: 280,
    cssAnimationStyle: 'from-right',
    closeButton: false,
    clickToClose: true,
    pauseOnHover: true,
    success: {
      background: '#0c4a36',
      textColor: '#ffffff',
      notiflixIconColor: '#6ee7b7',
    },
    failure: {
      background: '#9f1239',
      textColor: '#ffffff',
      notiflixIconColor: '#fda4af',
    },
    warning: {
      background: '#92400e',
      textColor: '#ffffff',
      notiflixIconColor: '#fcd34d',
    },
    info: {
      background: '#0f172a',
      textColor: '#ffffff',
      notiflixIconColor: '#7dd3fc',
    },
  });

  Notiflix.Report.init({
    className: 'notiflix-report',
    width: '360px',
    backgroundColor: '#ffffff',
    borderRadius: '18px',
    rtl: false,
    zindex: 4002,
    backOverlay: true,
    backOverlayColor: 'rgba(15, 23, 42, 0.48)',
    useGoogleFont: false,
    fontFamily: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    titleFontSize: '17px',
    titleMaxLength: 60,
    messageFontSize: '13px',
    messageMaxLength: 520,
    buttonFontSize: '13px',
    buttonMaxLength: 32,
    cssAnimation: true,
    cssAnimationDuration: 240,
    cssAnimationStyle: 'zoom',
    svgSize: '56px',
    plainText: false,
    success: {
      svgColor: '#059669',
      titleColor: '#064e3b',
      messageColor: '#334155',
      buttonBackground: '#0c4a36',
      buttonColor: '#ffffff',
      backOverlayColor: 'rgba(12, 74, 54, 0.18)',
    },
    failure: {
      svgColor: '#dc2626',
      titleColor: '#881337',
      messageColor: '#334155',
      buttonBackground: '#be123c',
      buttonColor: '#ffffff',
      backOverlayColor: 'rgba(136, 19, 55, 0.18)',
    },
    warning: {
      svgColor: '#d97706',
      titleColor: '#78350f',
      messageColor: '#334155',
      buttonBackground: '#b45309',
      buttonColor: '#ffffff',
      backOverlayColor: 'rgba(120, 53, 15, 0.18)',
    },
    info: {
      svgColor: '#0284c7',
      titleColor: '#0c4a6e',
      messageColor: '#334155',
      buttonBackground: '#0c4a36',
      buttonColor: '#ffffff',
      backOverlayColor: 'rgba(15, 23, 42, 0.25)',
    },
  });

  Notiflix.Confirm.init({
    className: 'notiflix-confirm',
    width: '360px',
    zindex: 4003,
    position: 'center',
    distance: '12px',
    backgroundColor: '#ffffff',
    borderRadius: '18px',
    backOverlay: true,
    backOverlayColor: 'rgba(15, 23, 42, 0.48)',
    rtl: false,
    fontFamily: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    cssAnimation: true,
    cssAnimationDuration: 220,
    cssAnimationStyle: 'zoom',
    plainText: true,
    titleColor: '#0f172a',
    titleFontSize: '16px',
    titleMaxLength: 60,
    messageColor: '#475569',
    messageFontSize: '13px',
    messageMaxLength: 420,
    buttonsFontSize: '13px',
    buttonsMaxLength: 32,
    okButtonColor: '#ffffff',
    okButtonBackground: '#0c4a36',
    cancelButtonColor: '#334155',
    cancelButtonBackground: '#f1f5f9',
  });

  Notiflix.Loading.init({
    className: 'notiflix-loading',
    zindex: 4005,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    rtl: false,
    fontFamily: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    cssAnimation: true,
    cssAnimationDuration: 220,
    clickToClose: false,
    svgSize: '54px',
    svgColor: '#6ee7b7',
    messageID: 'NotiflixLoadingMessage',
    messageFontSize: '13px',
    messageMaxLength: 80,
    messageColor: '#ffffff',
  });
}

export function notifySuccess(message: string) {
  initNotiflix();
  Notiflix.Notify.success(message);
}

export function notifyError(message: string) {
  initNotiflix();
  Notiflix.Notify.failure(message);
}

export function notifyWarning(message: string) {
  initNotiflix();
  Notiflix.Notify.warning(message);
}

export function notifyInfo(message: string) {
  initNotiflix();
  Notiflix.Notify.info(message);
}

export function toastNotify(message: string, isError?: boolean) {
  if (isError) {
    notifyError(message);
  } else {
    notifySuccess(message);
  }
}

export function reportSuccess(title: string, message: string, buttonText = 'Tutup') {
  initNotiflix();
  Notiflix.Report.success(title, message, buttonText);
}

export function reportError(title: string, message: string, buttonText = 'Mengerti') {
  initNotiflix();
  Notiflix.Report.failure(title, message, buttonText);
}

export function reportWarning(title: string, message: string, buttonText = 'Mengerti') {
  initNotiflix();
  Notiflix.Report.warning(title, message, buttonText);
}

export function reportInfo(title: string, message: string, buttonText = 'Tutup') {
  initNotiflix();
  Notiflix.Report.info(title, message, buttonText);
}

export function askConfirm(options: {
  title: string;
  message: string;
  okLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}): Promise<boolean> {
  initNotiflix();
  return new Promise((resolve) => {
    Notiflix.Confirm.show(
      options.title,
      options.message,
      options.okLabel || 'Ya, Lanjutkan',
      options.cancelLabel || 'Batal',
      () => resolve(true),
      () => resolve(false),
      {
        okButtonBackground: options.danger ? '#dc2626' : '#0c4a36',
        okButtonColor: '#ffffff',
        titleColor: options.danger ? '#9f1239' : '#0f172a',
      }
    );
  });
}

export function showLoading(message = 'Memproses data...') {
  initNotiflix();
  Notiflix.Loading.standard(message);
}

export function hideLoading() {
  initNotiflix();
  Notiflix.Loading.remove();
}
