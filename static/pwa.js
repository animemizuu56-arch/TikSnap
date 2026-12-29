(() => {
  const card = document.getElementById('pwaInstall');
  const button = document.getElementById('pwaInstallBtn');
  const help = document.getElementById('pwaHelp');
  if (!card || !button || !help) return;

  let installPrompt = null;
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIOS = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent) && !window.MSStream;

  const hideCard = () => { card.hidden = true; };
  const showHelp = (message) => {
    help.textContent = message;
    help.hidden = false;
  };

  if (isStandalone()) hideCard();

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    card.hidden = false;
    button.textContent = 'Pasang aplikasi';
    help.hidden = true;
  });

  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    hideCard();
  });

  button.addEventListener('click', async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      installPrompt = null;
      if (choice && choice.outcome === 'accepted') hideCard();
      else showHelp('Instalasi belum dilakukan. Kamu bisa memasangnya kapan saja melalui menu browser.');
      return;
    }

    if (isIOS()) {
      showHelp('Di Safari: ketuk tombol Bagikan, pilih “Add to Home Screen” atau “Tambahkan ke Layar Utama”, lalu ketuk Tambah.');
    } else {
      showHelp('Buka menu browser (⋮), lalu pilih “Instal aplikasi” atau “Tambahkan ke layar utama” jika tersedia. Pastikan TikSnap dibuka melalui HTTPS.');
    }
  });

  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/service-worker.js', { scope: '/' }).catch((error) => {
        console.warn('TikSnap offline support unavailable:', error);
      });
    }, { once: true });
  }
})();
