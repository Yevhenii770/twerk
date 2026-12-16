'use client'

import Link from 'next/link'
import { CLASS_STATIC, CLASS_IDS, DAY_NAMES, ID_TO_SLUG, type ClassSchedule } from '@/lib/classes'

export default function ClassesWithModals({ schedule, photoPositions }: { schedule: ClassSchedule[], photoPositions?: Record<string, { photoPosition: string; photoUrl: string | null; desc: string | null; modalTexts: string[] | null }> }) {
  const scheduleMap = Object.fromEntries(schedule.map(s => [s.classType, s]))

  const classes = CLASS_IDS.map(id => {
    const cls = CLASS_STATIC[id]
    const sched = scheduleMap[id]
    const dayName = sched ? DAY_NAMES[sched.dayOfWeek] : ''
    return {
      id,
      slug: ID_TO_SLUG[id],
      tag: sched ? `${dayName} · ${sched.timeDisplay}` : '',
      title: cls.label,
      altText: `${cls.label} dance class at bounce lab Portland Oregon`,
      desc: photoPositions?.[id]?.desc ?? cls.desc,
      bookUrl: cls.bookUrl,
      photo: photoPositions?.[id]?.photoUrl ?? cls.photo,
      defaultPhoto: cls.photo,
      photoPosition: photoPositions?.[id]?.photoPosition ?? '50% 50%',
    }
  })

  return (
    <>
      <div className="mk-classes-grid">
        {classes.map(cls => (
          <div key={cls.id} className="mk-class-card">
            <div className="mk-class-video">
              <img src={cls.photo} alt={cls.altText} style={{ objectPosition: cls.photoPosition }} onError={e => { const img = e.target as HTMLImageElement; if (img.src !== window.location.origin + cls.defaultPhoto) img.src = cls.defaultPhoto }} />
            </div>
            <div className="mk-class-body">
              <p className="mk-class-tag">{cls.tag}</p>
              <h3 className="mk-class-title">{cls.title}</h3>
              <p className="mk-class-desc">{cls.desc}</p>
              <Link href={cls.bookUrl} className="btn-join">Join Class</Link>
              <Link href={`/classes/${cls.slug}`} className="btn-learn">Full details →</Link>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
