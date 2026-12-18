import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const GLB_ASSET_MAP: Record<string, string> = {
  'botanic_pistol.glb': 'stylized_low_poly_botanic_pistol (1).glb',
  'printstream_weapons.glb': 'printstream_weapons_pack (1).glb',
  'scifi_weapons.glb': 'sci-fi_weapon_collection__lowpoly_stylized_pack (1).glb',
  'modern_weapons.glb': 'polygonal_modern_weapons_collection_1 (1).glb',
  'treasure_chest.glb': 'treasure_chest (1).glb',
  'zombie_soldier.glb': 'zombie (1).glb',
  'zombie_female.glb': 'zombie_female_model (1).glb',
  'containers_barrels.glb': 'modular_containers_and_barrells_pack_game_ready (1).glb',
  'industrial_building.glb': 'low-poly_industrial_building (1).glb',
  'island.glb': 'island (1).glb',
};

const DRACO_DIR = path.resolve(
  __dirname,
  'node_modules/three/examples/jsm/libs/draco/gltf'
);

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'serve-and-copy-glb-models',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const rawUrl = (req.url || '').split('?')[0];
            if (rawUrl.startsWith('/models/')) {
              const slug = rawUrl.slice('/models/'.length);
              const fileName = GLB_ASSET_MAP[slug];
              if (fileName) {
                const filePath = path.resolve(__dirname, fileName);
                if (fs.existsSync(filePath)) {
                  res.setHeader('Content-Type', 'model/gltf-binary');
                  res.setHeader('Cache-Control', 'public, max-age=3600');
                  fs.createReadStream(filePath).pipe(res);
                  return;
                }
              }
            } else if (rawUrl.startsWith('/draco/')) {
              const file = rawUrl.slice('/draco/'.length);
              if (file && path.basename(file) === file) {
                const filePath = path.resolve(DRACO_DIR, file);
                if (fs.existsSync(filePath)) {
                  res.setHeader(
                    'Content-Type',
                    file.endsWith('.wasm')
                      ? 'application/wasm'
                      : 'application/javascript; charset=utf-8'
                  );
                  res.setHeader('Cache-Control', 'public, max-age=86400');
                  fs.createReadStream(filePath).pipe(res);
                  return;
                }
              }
            }
            next();
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          const distModels = path.resolve(distDir, 'models');
          fs.mkdirSync(distModels, {recursive: true});
          for (const [slug, fileName] of Object.entries(GLB_ASSET_MAP)) {
            const srcPath = path.resolve(__dirname, fileName);
            if (fs.existsSync(srcPath)) {
              fs.copyFileSync(srcPath, path.resolve(distModels, slug));
            }
          }
          if (fs.existsSync(DRACO_DIR)) {
            const distDraco = path.resolve(distDir, 'draco');
            fs.mkdirSync(distDraco, {recursive: true});
            for (const entry of fs.readdirSync(DRACO_DIR)) {
              const srcFile = path.resolve(DRACO_DIR, entry);
              if (fs.statSync(srcFile).isFile()) {
                fs.copyFileSync(srcFile, path.resolve(distDraco, entry));
              }
            }
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
