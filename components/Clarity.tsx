import Script from 'next/script'

/** Microsoft Clarity (heatmaps + session recordings, free). Project id is public by design.
 *  Off when unset. Card fields are Square iframes, so Clarity never sees card numbers. */
export const CLARITY_ID = process.env.NEXT_PUBLIC_CLARITY_ID || 'zyxty4ji9b'

export default function Clarity() {
  if (!CLARITY_ID || process.env.NODE_ENV !== 'production') return null
  return (
    <Script id="clarity" strategy="afterInteractive">
      {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${CLARITY_ID}");`}
    </Script>
  )
}
