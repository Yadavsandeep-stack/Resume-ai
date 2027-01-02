export function CoMark({ size = 28 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 96 96" className="shrink-0">
      <rect width="96" height="96" rx="18" className="fill-brand" />
      <path fill="white" fillRule="evenodd" d="M18 68V28h17c10 0 16 5 16 14 0 7-4 12-11 14l12 12H41L30 56h-4v12Zm8-20h9c5 0 8-2 8-6s-3-7-8-7h-9Z" />
      <path fill="white" fillRule="evenodd" d="m49 68 14-40h8l14 40h-9l-3-10H60l-3 10Zm13-17h9l-4.5-15Z" />
    </svg>
  );
}
