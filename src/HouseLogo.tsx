export default function HouseLogo({ size = 24 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} fill="none" aria-hidden="true" focusable="false">
      <path d="M21.6 8.4V5.6h2.8v5.2" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.8 14.6 16 5.2l11.2 9.4" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 12.6v12.2A2.2 2.2 0 0 0 10.2 27h11.6a2.2 2.2 0 0 0 2.2-2.2V12.6" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
      <path
        d="M16 23.4s-4.6-2.7-4.6-5.8a2.5 2.5 0 0 1 4.6-1.4 2.5 2.5 0 0 1 4.6 1.4c0 3.1-4.6 5.8-4.6 5.8Z"
        fill="currentColor"
      />
    </svg>
  );
}
