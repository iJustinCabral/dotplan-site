import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://dotplan.sh',
  output: 'static',
  build: {
    assets: '_astro',
  },
});
