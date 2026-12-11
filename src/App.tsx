import { useCallback, useEffect, useState } from 'react'
import { APP_VERSION, hasUnreadReleaseNotes, markVersionSeen, readSeenVersion, shouldAutoOpenReleaseNotes } from './data/changelog'
import { Cabin } from './ui/Cabin'
import { ReleaseNotesModal } from './ui/ReleaseNotesModal'

export function App() {
  const desktop = window.cabinDesktop
  const [seenVersion, setSeenVersion] = useState(readSeenVersion)
  const [open, setOpen] = useState(() => shouldAutoOpenReleaseNotes({
    isDesktop: desktop?.isDesktop === true,
    seenVersion,
  }))
  const openReleaseNotes = useCallback(() => setOpen(true), [])

  useEffect(() => desktop?.onOpenReleaseNotes(openReleaseNotes), [desktop, openReleaseNotes])

  function closeReleaseNotes() {
    markVersionSeen(APP_VERSION)
    setSeenVersion(APP_VERSION)
    setOpen(false)
  }

  return <>
    <Cabin releaseNotesUnread={hasUnreadReleaseNotes(seenVersion)} onOpenReleaseNotes={openReleaseNotes}/>
    {open && <ReleaseNotesModal onClose={closeReleaseNotes}/>}
  </>
}
