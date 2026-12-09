import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// npm run build        → dist/ (깃허브 Pages 배포용)
// npm run build:single → dist-single/index.html 파일 1개 (USB 오프라인 전시용, 더블클릭으로 실행)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [react(), viteSingleFile()] : [react()],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
  },
}));
