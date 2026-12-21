import { useI18n } from "../i18n";

export function FaqPage() {
  const { copy } = useI18n();

  return (
    <section className="grid">
      <article className="panel panel--wide">
        <p className="eyebrow">FAQ</p>
        <h2>{copy.faq.introTitle}</h2>
        <p className="muted">{copy.faq.intro}</p>
      </article>
      {copy.faq.groups.map((group) => (
        <article key={group.title} className="panel">
          <p className="eyebrow">{group.title}</p>
          <div className="stack">
            {group.items.map((item) => (
              <details key={item[0]} className="faq-item">
                <summary>{item[0]}</summary>
                <p>{item[1]}</p>
              </details>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}
