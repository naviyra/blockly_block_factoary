import {defineConfig} from 'vite';
// Relative base: the build can be hosted from any subfolder.
export default defineConfig({base: './', build: {chunkSizeWarningLimit: 1500}});
