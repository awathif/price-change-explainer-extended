export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  css: ['~/assets/site.css'],
  app: { head: { title: 'Procurement workspace · Randicor Epic', htmlAttrs: { lang: 'en' } } },
  nitro: { preset: 'node-server' },
})
