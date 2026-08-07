function text(raw: unknown): string {
  return typeof raw === "string" ? raw : "";
}

export default function render({ settings = {} }: { settings?: Record<string, unknown> }) {
  const quote = text(settings.quote);
  const author = text(settings.author);
  const source = text(settings.source);
  const card = settings.card === true ? " np-card" : "";

  return (
    <figure className={`np-testimonial${card}`}>
      {quote !== "" && (
        <blockquote className="np-testimonial__quote">
          <p>{quote}</p>
        </blockquote>
      )}
      {(author !== "" || source !== "") && (
        <figcaption className="np-testimonial__caption">
          {author !== "" && <span className="np-testimonial__author">By {author}</span>}
          {source !== "" && <span className="np-testimonial__source">{source}</span>}
        </figcaption>
      )}
    </figure>
  );
}
