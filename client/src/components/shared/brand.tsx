export function Moth({ standalone = false }: { standalone?: boolean }) {
  return (
    <span className={standalone ? 'moth moth-illustration' : 'moth'}>
      <img
        src="/atlas-moth.png"
        alt={standalone ? 'Atlas' : ''}
        width="512"
        height="512"
      />
    </span>
  );
}

export function Brand() {
  return (
    <span className="brand">
      <Moth />
      <span>atlas.</span>
    </span>
  );
}
