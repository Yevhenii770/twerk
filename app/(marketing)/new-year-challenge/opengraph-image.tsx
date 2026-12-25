import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { CHALLENGE } from '@/lib/challenge'

// Link preview for /new-year-challenge: Iryna's banner design (poster + "Your dance era is calling.").
export const alt = '12-Class Dance Challenge at bounce lab: Twerk, High Heels or both, Portland, $240'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default async function OgImage() {
  const poster = await readFile(path.join(process.cwd(), 'public/challenge/poster.jpg'))
  const src = `data:image/jpeg;base64,${poster.toString('base64')}`
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#F7EAC2' }}>
        <div style={{ width: 520, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
          backgroundImage: 'repeating-linear-gradient(90deg, #E07E9E 0px, #E07E9E 26px, #F7EAC2 26px, #F7EAC2 48px)' }}>
          <div style={{ display: 'flex', background: '#FFFBF0', padding: 12, transform: 'rotate(-3deg)', boxShadow: '0 12px 30px rgba(0,0,0,.2)' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} width={384} height={480} alt="" />
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 56px 0 48px', color: '#6B1430' }}>
          <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: 7, textTransform: 'uppercase', marginBottom: 18 }}>bounce lab</div>
          <div style={{ fontSize: 66, fontWeight: 800, lineHeight: 1.02, textTransform: 'uppercase', marginBottom: 24, display: 'flex' }}>Your dance era is calling.</div>
          <div style={{ fontSize: 32, color: '#2A2A2A', marginBottom: 6 }}>12 classes. 2 styles. 1 pass.</div>
          <div style={{ fontSize: 28, color: '#2A2A2A', marginBottom: 18 }}>{'Twerk, High Heels or both · Portland'}</div>
          <div style={{ display: 'flex', alignItems: 'baseline' }}>
            <div style={{ fontSize: 80, fontWeight: 800, lineHeight: 1 }}>{`$${CHALLENGE.price}`}</div>
            <div style={{ fontSize: 26, marginLeft: 14 }}>{`Only ${CHALLENGE.totalPasses} passes`}</div>
          </div>
        </div>
      </div>
    ),
    size,
  )
}
