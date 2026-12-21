// Service worker mínimo, só para o navegador oferecer "Instalar aplicativo".
// Não guarda nada em cache: tudo (inclusive a API) continua vindo da rede,
// então nenhum dado do sistema fica salvo no aparelho e as atualizações valem na hora.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
