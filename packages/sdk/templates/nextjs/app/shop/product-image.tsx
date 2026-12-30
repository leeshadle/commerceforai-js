/** A product's picture, or its first letter until it has one. */
export function ProductImage({ src, name, alt = name }: { src?: string; name: string; alt?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={alt} className="cfa-image" /> : <span className="cfa-image cfa-letter" aria-hidden>{name.trim().slice(0, 1)}</span>;
}
