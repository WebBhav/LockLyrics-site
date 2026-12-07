import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const STATIC_DIRS = ['assets', 'css', 'js'];
const STATIC_FILES = ['install.html', 'privacy.html', '404.html', 'netlify.toml', 'robots.txt', 'sitemap.xml'];

export default defineConfig(() => {
  return {
    plugins: [
      {
        name: 'copy-static-site-files',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) return;
          for (const dir of STATIC_DIRS) {
            const src = path.resolve(__dirname, dir);
            const dest = path.resolve(distDir, dir);
            if (fs.existsSync(src)) {
              fs.cpSync(src, dest, {recursive: true, force: true});
            }
          }
          for (const file of STATIC_FILES) {
            const src = path.resolve(__dirname, file);
            const dest = path.resolve(distDir, file);
            if (fs.existsSync(src)) {
              fs.copyFileSync(src, dest);
            }
          }
        },
      },
    ],
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
