import { CATEGORY_STYLE, POLICY_MAP, defaultParams, formatParam } from '../sim/policies.js';

// 카드 한 장의 모습 (손패·테이블·상세창에서 같이 씀)
export default function PolicyCard({ id, params, size = 'md', state, onClick, style, className = '', ariaLabel, badge }) {
  const p = POLICY_MAP[id];
  const cat = CATEGORY_STYLE[p.category];
  const values = params ?? defaultParams(id);
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      className={`pcard pcard-${size} ${state ? `pcard-${state}` : ''} ${className}`}
      style={{ '--cat': cat.color, ...style }}
      onClick={onClick}
      aria-label={ariaLabel ?? `${p.name} 카드`}
      type={onClick ? 'button' : undefined}
    >
      <span className="pcard-top">
        <span className="pcard-cat">
          {cat.icon} {p.category}
        </span>
      </span>
      {badge && <span className="pcard-badge">{badge}</span>}
      <span className="pcard-art" aria-hidden="true">
        {p.emoji}
      </span>
      <span className="pcard-name">{p.name}</span>
      {size !== 'sm' && <span className="pcard-desc">{p.desc}</span>}
      <span className="pcard-params">
        {p.params.map((pr) => (
          <span key={pr.key}>
            {pr.label.replace(/ \(.*\)/, '')} <b>{formatParam(pr, values[pr.key])}</b>
          </span>
        ))}
      </span>
    </Tag>
  );
}
