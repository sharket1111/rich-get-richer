import { useEffect, useRef, useState } from 'react';
import { GLOSSARY } from '../sim/glossary.js';

// ? 버튼: 누르면 경제 용어 설명이 나옴
export default function InfoTip({ id, align = 'left' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const info = GLOSSARY[id];

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  if (!info) return null;
  return (
    <span className="infotip" ref={ref}>
      <button
        type="button"
        className="infotip-btn"
        aria-label={`${info.title} 설명 보기`}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        ?
      </button>
      {open && (
        <span className={`infotip-pop infotip-${align}`} role="tooltip">
          <b className="infotip-title">{info.title}</b>
          <span className="infotip-row">
            <em>📖 이게 뭐야?</em>
            {info.what}
          </span>
          {info.why && (
            <span className="infotip-row">
              <em>🤔 왜 중요해?</em>
              {info.why}
            </span>
          )}
          {info.game && (
            <span className="infotip-row">
              <em>🎮 게임에서는</em>
              {info.game}
            </span>
          )}
          {info.real && (
            <span className="infotip-row real">
              <em>🇰🇷 실제 한국은?</em>
              {info.real} <small>(대략적인 값이에요)</small>
            </span>
          )}
        </span>
      )}
    </span>
  );
}
