import { Toaster } from 'react-hot-toast';

export default function AlertToast() {
  return (
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 5000,
        style: { background: '#1f2937', color: '#f9fafb', borderRadius: '0.75rem' },
        success: { iconTheme: { primary: '#10b981', secondary: '#f9fafb' } },
        error: { iconTheme: { primary: '#ef4444', secondary: '#f9fafb' }, duration: 8000 },
      }}
    />
  );
}
