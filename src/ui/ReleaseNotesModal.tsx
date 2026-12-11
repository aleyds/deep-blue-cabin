import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { APP_VERSION, RELEASE_NOTES, type ChangeTag } from '../data/changelog'
import './release-notes.css'

export interface ReleaseNotesEntryProps {
  releaseNotesUnread: boolean
  onOpenReleaseNotes(): void
}

const tagLabels: Record<ChangeTag, string> = { new: '新增', improve: '优化', fix: '修复' }

export function ReleaseNotesModal({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState(0)

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  function navigateVersions(event: KeyboardEvent<HTMLButtonElement>) {
    const count = RELEASE_NOTES.length
    let next: number
    switch (event.key) {
      case 'ArrowLeft': next = (selected - 1 + count) % count; break
      case 'ArrowRight': next = (selected + 1) % count; break
      case 'Home': next = 0; break
      case 'End': next = count - 1; break
      default: return
    }
    event.preventDefault()
    setSelected(next)
    tabs.current?.querySelectorAll('button')[next]?.focus()
  }

  return <dialog ref={dialog} className="release-notes-modal" aria-modal="true" aria-label="深蓝小屋更新公告"
    onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); onClose() }}>
    <header className="release-notes-header">
      <div className="release-notes-portrait">
        <img src="/assets/portraits/dafeiyu_normal.webp" alt="" width="56" height="56"/>
      </div>
      <h2>深蓝小屋 · 更新公告</h2>
      <span className="release-notes-version">v{APP_VERSION}</span>
      <button type="button" className="release-notes-close" aria-label="关闭更新公告" onClick={onClose}>
        <X size={20} aria-hidden="true"/>
      </button>
    </header>
    <div className="release-notes-tabs" role="tablist" aria-label="更新版本" ref={tabs}>
      {RELEASE_NOTES.map(({ version }, index) => <button
        key={version} type="button" role="tab" id={'release-tab-' + version} aria-controls={'release-panel-' + version}
        aria-selected={selected === index} tabIndex={selected === index ? 0 : -1}
        onClick={() => setSelected(index)} onKeyDown={navigateVersions}
      >v{version}</button>)}
    </div>
    {RELEASE_NOTES.map((note, index) => <section key={note.version} className="release-notes-content"
      role="tabpanel" id={'release-panel-' + note.version} aria-labelledby={'release-tab-' + note.version}
      tabIndex={0} hidden={selected !== index}>
      <p className="release-notes-badge">{note.badge}</p>
      <h3>{note.headline}</h3>
      <blockquote className="release-notes-greeting">
        <strong>大肥鱼</strong>
        <p>{note.greeting}</p>
      </blockquote>
      <ul className="release-notes-highlights" aria-label="更新亮点">
        {note.highlights.map(({ tag, title, detail }) => <li key={title}>
          <span className="release-notes-tag" data-tag={tag}>{tagLabels[tag]}</span>
          <div>
            <h4>{title}</h4>
            <p>{detail}</p>
          </div>
        </li>)}
      </ul>
    </section>)}
    <footer className="release-notes-footer">
      <button type="button" onClick={onClose}>我知道啦</button>
    </footer>
  </dialog>
}
