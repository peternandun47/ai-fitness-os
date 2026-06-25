import type { ActivityPropertySection, WhoopZoneSegment } from './activity-detail-utils';

function HrZoneBar({ zones }: { zones: WhoopZoneSegment[] }) {
  const total = zones.reduce((sum, z) => sum + z.minutes, 0);
  if (total <= 0) return null;

  const easyMin = zones
    .filter((z) => z.key === 'z1' || z.key === 'z2' || z.key === 'z3')
    .reduce((sum, z) => sum + z.minutes, 0);
  const hardMin = zones
    .filter((z) => z.key === 'z4' || z.key === 'z5')
    .reduce((sum, z) => sum + z.minutes, 0);

  return (
    <div className="trn-zone-block">
      <div className="trn-zone-bar" role="img" aria-label={`Heart-rate zones: ${zones.map((z) => `${z.label} ${z.minutes} min`).join(', ')}`}>
        {zones.map((z) => (
          <span
            key={z.key}
            className={`trn-zone-bar-seg trn-zone-bar-seg-${z.key}`}
            style={{ flexGrow: z.minutes, flexBasis: 0 }}
            title={`${z.label} ${z.minutes} min`}
          />
        ))}
      </div>
      <div className="trn-zone-meta">
        <div className="trn-zone-legend">
          {zones.map((z) => (
            <span key={z.key} className="trn-zone-legend-item">
              <span className={`trn-zone-dot trn-zone-dot-${z.key}`} aria-hidden />
              {z.label} {z.minutes}m
            </span>
          ))}
        </div>
        {(easyMin > 0 || hardMin > 0) && (
          <span className="trn-zone-split">
            Easy {easyMin}m · Hard {hardMin}m
          </span>
        )}
      </div>
    </div>
  );
}

export function ActivityPropertyGrid({ sections }: { sections: ActivityPropertySection[] }) {
  if (sections.length === 0) return null;

  return (
    <div className="trn-activity-detail">
      {sections.map((section) => (
        <section
          key={section.title}
          className={`trn-activity-detail-section${section.compact ? ' trn-activity-detail-section-compact' : ''}`}
        >
          {!section.compact && <h4 className="trn-activity-detail-title">{section.title}</h4>}

          {section.zones && section.zones.length > 0 && <HrZoneBar zones={section.zones} />}

          {section.rows.length > 0 && (
            <dl className={`trn-activity-detail-grid${section.compact ? ' trn-activity-detail-grid-compact' : ''}`}>
              {section.rows.map((row) => (
                <div key={`${section.title}-${row.label}`} className="trn-activity-detail-row">
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      ))}
    </div>
  );
}
