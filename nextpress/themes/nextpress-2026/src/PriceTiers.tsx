import Link from "next/link";

// The same check as the URL field, because a stored value is not always checked on read.
const SAFE_URL = /^(https?:\/\/|mailto:|\/|#)/;

function text(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

function featureLines(raw: unknown): string[] {
  return text(raw)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

function renderTier(tier: Record<string, unknown>, index: number) {
  const featured = tier.featured === true;
  const title = text(tier.title);
  const currency = text(tier.currency);
  const price = text(tier.price);
  const deal = text(tier.dealPrice);
  const period = text(tier.period);
  const tagline = text(tier.tagline);
  const features = featureLines(tier.features);
  const buttonText = text(tier.buttonText);
  const buttonUrl = text(tier.buttonUrl);
  // The deal price takes the place of the price, and the regular price stays as a crossed-out line.
  const amount = deal !== "" ? deal : price;

  return (
    <div key={index} className={`np-pricing__tier np-card${featured ? " np-pricing__tier--featured" : ""}`}>
      {featured && (
        <div className="np-pricing__ribbon" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.3 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z" />
          </svg>
        </div>
      )}
      {title !== "" && <h3 className="np-pricing__title">{title}</h3>}
      {amount !== "" && (
        <div className="np-pricing__price">
          {deal !== "" && price !== "" && (
            <del className="np-pricing__regular">
              {currency}
              {price}
            </del>
          )}
          <p className="np-pricing__amount-line">
            {currency !== "" && <span className="np-pricing__currency">{currency}</span>}
            <span className="np-pricing__amount">{amount}</span>
            {period !== "" && <span className="np-pricing__period">{period}</span>}
          </p>
        </div>
      )}
      {tagline !== "" && <p className="np-pricing__tagline">{tagline}</p>}
      {features.length > 0 && (
        <ul className="np-pricing__features">
          {features.map((feature, position) => (
            <li key={position}>{feature}</li>
          ))}
        </ul>
      )}
      {buttonText !== "" && SAFE_URL.test(buttonUrl) && (
        <div className="np-pricing__action">
          <Link href={buttonUrl} className="np-core-button__link np-core-button--outline np-core-button--md">
            {buttonText}
          </Link>
        </div>
      )}
    </div>
  );
}

export default function render({ settings = {} }: { settings?: Record<string, unknown> }) {
  const tiers = Array.isArray(settings.tiers) ? (settings.tiers as Record<string, unknown>[]) : [];

  return <div className="np-pricing">{tiers.slice(0, 5).map(renderTier)}</div>;
}
