/* The mark of each thing an organization can connect. Drawn here on one 24 grid in one line weight, in the
   product's own hand: a sign for the service, not a copy of its logo, so a row of them reads as one family. */
import type { IntegrationId } from '@/data/types';

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export function IntegrationMark({ id, size = 22 }: { id: IntegrationId; size?: number }) {
  return (
    <svg className="im" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {id === 'discord' ? (
        // a headset face: two eyes under a soft brow
        <>
          <path d="M7.2 6.4c3-1.2 6.600-1.200 9.600 0 1.900 2.800 2.900 6 2.700 9.600-1.300 1-2.700 1.700-4.200 2l-1-1.800M7.200 6.400C5.300 9.200 4.300 12.400 4.500 16c1.300 1 2.700 1.700 4.200 2l1-1.800M8.400 16.200c2.300.8 4.900.8 7.200 0" {...S} />
          <circle cx="9.400" cy="12" r="1.200" fill="currentColor" />
          <circle cx="14.600" cy="12" r="1.200" fill="currentColor" />
        </>
      ) : id === 'meta' ? (
        // a loop that crosses itself
        <path d="M3.4 14.6c0-3.6 1.6-6.9 3.8-6.9 2.9 0 5.9 8.6 9.2 8.6 2.200 0 4.2-1.500 4.2-4.300 0-2.5-1.300-4.300-3.100-4.300-3.5 0-6.300 8.600-10 8.600-2.400 0-4.100-0.500-4.100-1.700Z" {...S} />
      ) : id === 'tiktok' ? (
        <path d="M13.4 4v10.6a3.500 3.500 0 1 1-3.500-3.500M13.4 4c.3 2.400 1.900 4.100 4.600 4.400" {...S} />
      ) : id === 'youtube' ? (
        <>
          <rect x="3" y="6" width="18" height="12" rx="4.2" {...S} />
          <path d="m10.300 9.600 4.200 2.400-4.200 2.400Z" fill="currentColor" stroke="currentColor" strokeWidth={1} strokeLinejoin="round" />
        </>
      ) : id === 'whatsapp' ? (
        <>
          <path d="M4 20l1.200-4.200A8.200 8.200 0 1 1 8.300 19Z" {...S} />
          <path d="M9.300 8.800c-.4 1 .2 2.700 1.600 4.100s3.100 2 4.100 1.600" {...S} />
        </>
      ) : id === 'slack' ? (
        <path d="M9.500 4v11M14.500 9v11M4 9.500h11M9 14.500h11" {...S} strokeWidth={2.2} />
      ) : id === 'drive' ? (
        <path d="M9 4h6l6 10.400-3 5.200H6l-3-5.200Zm0 0 6 10.400H3M15 4l-6 10.400M21 14.400H9.200" {...S} />
      ) : id === 'notion' ? (
        <>
          <rect x="4" y="4" width="16" height="16" rx="3.200" {...S} />
          <path d="M9 15.600V8.400l6 7.200V8.400" {...S} />
        </>
      ) : (
        // a branch that comes back
        <>
          <circle cx="7" cy="6" r="2.200" {...S} />
          <circle cx="7" cy="18" r="2.200" {...S} />
          <circle cx="17" cy="9" r="2.200" {...S} />
          <path d="M7 8.200v7.600M17 11.200c0 3-3.600 3.400-7.800 4.200" {...S} />
        </>
      )}
    </svg>
  );
}
