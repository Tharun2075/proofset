import Link from 'next/link';

export default function NotFound() {
  return (
    <main>
      <h1>Proof<span className="mark">Set</span></h1>
      <section className="card" style={{ marginTop: 24 }}>
        <span className="label">404</span>
        <h2 style={{ margin: '6px 0 8px' }}>No page here</h2>
        <p className="reason" style={{ margin: '0 0 16px' }}>
          This address has no record behind it. The checker lives on the home page; the API is <span className="mono">POST /api/context-war</span>.
        </p>
        <Link href="/" style={{ color: 'var(--accent)', fontWeight: 600 }}>Go to ProofSet</Link>
      </section>
    </main>
  );
}
