import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default {
  ...defineCloudflareConfig(),
  // `npm run build` agora chama o OpenNext; ele precisa do build puro do Next aqui
  // (evita recursão e permite que o painel use o padrão `npm run build`).
  buildCommand: "npm run build:next",
};
