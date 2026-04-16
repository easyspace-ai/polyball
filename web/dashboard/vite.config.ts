import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    nodePolyfills({
      include: ['buffer', 'process', 'crypto', 'stream', 'util', 'events', 'url', 'querystring'],
      globals: {
        Buffer: true,
        process: true,
        global: true,
      },
      protocolImports: true,
      exclude: [],
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      buffer: 'buffer',
      process: 'process/browser',
      crypto: 'crypto-browserify',
      stream: 'stream-browserify',
      util: 'util',
      'readable-stream': 'readable-stream',
      'readable-stream/lib/_stream_writable': 'readable-stream/lib/_stream_writable.js',
      'readable-stream/lib/_stream_readable': 'readable-stream/lib/_stream_readable.js',
      'readable-stream/lib/_stream_duplex': 'readable-stream/lib/_stream_duplex.js',
      'readable-stream/lib/_stream_transform': 'readable-stream/lib/_stream_transform.js',
      'readable-stream/lib/_stream_passthrough': 'readable-stream/lib/_stream_passthrough.js',
    },
    dedupe: ['readable-stream'],
  },
  define: {
    'process.env': {},
    global: 'globalThis',
  },
  optimizeDeps: {
    include: ['buffer', 'process', 'crypto-browserify', 'stream-browserify', 'util', 'readable-stream'],
    exclude: [],
    esbuildOptions: {
      define: {
        global: 'globalThis',
      },
      target: 'esnext',
    },
  },
  build: {
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    rollupOptions: {
      output: {
        manualChunks: undefined,
      },
    },
  },
}));

