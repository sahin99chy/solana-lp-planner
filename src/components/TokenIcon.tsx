import { useState } from 'react';

/** Token icon with a graceful fallback: if the image fails to load (or the
 *  token has none), show a coloured circle with the symbol's first letter. */
export default function TokenIcon({ imageUrl, symbol }: { imageUrl?: string | null; symbol?: string }) {
  const [failed, setFailed] = useState(false);
  const letter = (symbol ?? '?').slice(0, 1).toUpperCase();
  if (!imageUrl || failed) {
    return (
      <span
        aria-hidden
        style={{
          width: 28,
          height: 28,
          borderRadius: '50%',
          border: '2px solid #fff',
          background: '#0e7a5f',
          color: '#fff',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 13,
          fontWeight: 800,
          flexShrink: 0,
        }}
      >
        {letter}
      </span>
    );
  }
  return <img src={imageUrl} alt="" onError={() => setFailed(true)} />;
}
