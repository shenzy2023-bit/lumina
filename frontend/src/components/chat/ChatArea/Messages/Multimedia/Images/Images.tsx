import { memo, useState } from 'react'

import { type ImageData } from '@/types/os'
import { cn } from '@/lib/utils'

/**
 * SECURITY: the previous implementation wrote the failing image URL into
 * `parent.innerHTML` via string interpolation, which turns any attacker
 * controllable URL into DOM injection. The fallback is now plain JSX, so the
 * URL is always inserted as an escaped attribute/text node.
 */
const ImageWithFallback = ({ image }: { image: ImageData }) => {
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-md bg-secondary/50 text-muted">
        <p className="text-primary">Image unavailable</p>
        <a
          href={image.url}
          target="_blank"
          rel="noopener noreferrer"
          className="max-w-md truncate underline text-primary text-xs w-full text-center p-2"
        >
          {image.url}
        </a>
      </div>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={image.url}
      alt={image.revised_prompt || 'AI generated image'}
      className="w-full rounded-lg"
      onError={() => setFailed(true)}
    />
  )
}

const Images = ({ images }: { images: ImageData[] }) => (
  <div
    className={cn(
      'grid max-w-xl gap-4',
      images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
    )}
  >
    {images.map((image) => (
      <div key={image.url} className="group relative">
        <ImageWithFallback image={image} />
      </div>
    ))}
  </div>
)

export default memo(Images)

Images.displayName = 'Images'
