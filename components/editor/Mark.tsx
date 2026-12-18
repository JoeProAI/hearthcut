export function Mark({ size = 42 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="2" y="2" width="60" height="60" fill="#1B1621" stroke="#F03E2F" strokeWidth="3" />
      <rect x="10" y="12" width="44" height="30" fill="#07060A" />
      <path d="M32 12v30" stroke="#F03E2F" strokeWidth="2" />
      <path d="M14 50h36" stroke="#C8FF2E" strokeWidth="3" />
      <circle cx="20" cy="50" r="2.4" fill="#2ED8FF" />
      <circle cx="44" cy="50" r="2.4" fill="#2ED8FF" />
    </svg>
  );
}
