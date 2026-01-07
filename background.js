// Compatibilidade Firefox/Chrome
const browserAPI = typeof browser !== 'undefined' ? browser : chrome;

// Service worker para atualização em background
browserAPI.runtime.onInstalled.addListener(() => {
  console.log('Extensão instalada!');
});

// Atualizar preços periodicamente (opcional)
if (browserAPI.alarms) {
  browserAPI.alarms.create('updatePrices', { periodInMinutes: 5 });

  browserAPI.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'updatePrices') {
      console.log('Atualizando preços em background...');
    }
  });
}
