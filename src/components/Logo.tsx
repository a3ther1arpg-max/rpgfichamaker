/** Marca do FichaMaker: livro aberto vermelho com "F" e marcador. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" className={className} aria-hidden>
      <path d="M36 23.5 78.5 16a9.5 9.5 0 0 1 11 9.4v44.4a9.5 9.5 0 0 1-8 9.4l-3.6.5V31a10 10 0 0 0-11.6-9.9L36 26z" fill="#A50D1C" />
      <path
        d="M16 31.5a12 12 0 0 1 10-11.8l45.4-7.4a11 11 0 0 1 12.8 10.9v53.4l-1.2.3c-12-3-23 .3-32 8.5-9-7.8-20.6-10.8-33.2-7.6a1.4 1.4 0 0 1-1.8-1.4z"
        fill="#DC1526"
      />
      <path
        d="M25.6 37.7a6.5 6.5 0 0 1 5.5-6.4l29-4.8v8.6l6.6-5 6.6 5V24.8l1.1.3a4 4 0 0 1 2.7 3.8v41.6c-9-2-17.8.1-25.1 6.2-4.8-4.2-10.4-6.6-16.9-7z"
        fill="#fff"
      />
      <path
        d="M31.8 48a5.6 5.6 0 0 1 4.6-5.6l16.4-2.8a3.8 3.8 0 0 1 4.4 3.7v1.6a4 4 0 0 1-3.3 3.9l-6.9 1.2a3.8 3.8 0 0 0-3.1 3.7v20.4a19.6 19.6 0 0 0-12-6.6z"
        fill="#DC1526"
      />
    </svg>
  );
}

/** Logo completo: marca + "FichaMaker". */
export function Logo({ className = "", size = "size-8", text = "text-lg" }: { className?: string; size?: string; text?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark className={size} />
      <span className={`font-logo font-extrabold tracking-tight text-foreground ${text}`}>FichaMaker</span>
    </span>
  );
}
