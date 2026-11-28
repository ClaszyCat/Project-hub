import { lazy, Suspense } from 'react'
import { Spinner } from '../../components/ui'
import type { MomVariant } from './MomEditor'

// Editor MoM membawa Tiptap (~140KB gzip); dimuat hanya saat MoM dibuka.
const MomPage = lazy(() => import('./MomEditor'))

export default function MomPageLazy(props: { variant?: MomVariant }) {
  return (
    <Suspense fallback={<div className="grid place-items-center py-16"><Spinner /></div>}>
      <MomPage {...props} />
    </Suspense>
  )
}
