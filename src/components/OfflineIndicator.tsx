import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 left-4 z-40 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium shadow-md md:bottom-4"
      style={{
        backgroundColor: 'var(--fr-surface)',
        borderColor: 'var(--fr-border-strong)',
        color: 'var(--fr-ink)',
      }}
    >
      <WifiOff className="h-3.5 w-3.5" style={{ color: 'var(--fr-accent)' }} aria-hidden="true" />
      <span>Offline — using saved books and local storage</span>
    </div>
  );
}
