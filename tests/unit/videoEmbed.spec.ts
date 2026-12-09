import { expect, test } from '@playwright/test'
import { videoEmbedUrl } from '../../lib/videoEmbed'

const YT = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&playsinline=1&modestbranding=1'

test('VE-1: YouTube links of every usual shape play from the privacy-enhanced domain', () => {
  for (const link of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=30s',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
  ]) expect(videoEmbedUrl(link), link).toBe(YT)
})

test('VE-2: Vimeo links play with do-not-track; unlisted hashes are kept', () => {
  expect(videoEmbedUrl('https://vimeo.com/76979871')).toBe('https://player.vimeo.com/video/76979871?autoplay=1&dnt=1')
  expect(videoEmbedUrl('https://vimeo.com/76979871/abc123def')).toBe('https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&h=abc123def')
  expect(videoEmbedUrl('https://player.vimeo.com/video/76979871?h=abc123def')).toBe('https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&h=abc123def')
})

test('VE-3: anything else is not embedded (opens in a new tab instead)', () => {
  for (const link of [
    null, '', 'not a url', 'http://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/channel/UC123', 'https://evil.example/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
    'https://vimeo.com/channels/staffpicks', 'https://brand.example/video.mp4',
  ]) expect(videoEmbedUrl(link), String(link)).toBeNull()
})
