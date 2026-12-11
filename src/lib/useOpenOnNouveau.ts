import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'

export const NOUVEAU_PARAM = 'nouveau'

export function useOpenOnNouveau(
  open: () => void,
  { ready = true, allowed = true, deniedMessage }: { ready?: boolean; allowed?: boolean; deniedMessage?: string } = {}
) {
  const [params, setParams] = useSearchParams()
  const openRef = useRef(open)
  openRef.current = open

  useEffect(() => {
    if (params.get(NOUVEAU_PARAM) !== '1' || !ready) return
    if (allowed) openRef.current()
    else if (deniedMessage) toast.error(deniedMessage)
    const next = new URLSearchParams(params)
    next.delete(NOUVEAU_PARAM)
    setParams(next, { replace: true })
  }, [params, ready, allowed, deniedMessage, setParams])
}
