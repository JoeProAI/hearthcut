export function Mark({ size = 42 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="2" y="2" width="60" height="60" fill="#1424b8" stroke="#3d4fff" strokeWidth="3" />
      <rect x="10" y="12" width="44" height="30" fill="#07060A" />
      <path d="M32 12v30" stroke="#3d4fff" strokeWidth="2" />
      <path d="M14 50h36" stroke="#9fe8ff" strokeWidth="3" />
      <circle cx="20" cy="50" r="2.4" fill="#9fe8ff" />
      <circle cx="44" cy="50" r="2.4" fill="#9fe8ff" />
    </svg>
  );
}
