import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import "./i18n/config"; // 初始化i18n
import { Buffer } from 'buffer';
import process from 'process/browser';

// 确保必要的 polyfills 在应用启动时可用
if (typeof window !== 'undefined') {
  if (typeof (globalThis as any).Buffer === 'undefined') {
    (globalThis as any).Buffer = Buffer;
  }
  
  if (typeof (globalThis as any).process === 'undefined') {
    (globalThis as any).process = process;
  }
  
  console.log('🔐 Polyfills check:', {
    hasBuffer: typeof (globalThis as any).Buffer !== 'undefined',
    hasProcess: typeof (globalThis as any).process !== 'undefined',
    hasCrypto: typeof (globalThis as any).crypto !== 'undefined',
  });
}

createRoot(document.getElementById("root")!).render(<App />);

