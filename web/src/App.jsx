import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from 'motion/react'
import {
  LayoutDashboard,
  MessageSquare,
  Zap,
  Mic,
  Send,
  CalendarClock,
  Settings as SettingsIcon,
  Plus,
  Search,
  LogOut,
  Sparkles,
  Users,
  Waves,
  ArrowRight,
  Radio,
  Upload,
  Play,
  Trash2,
  CheckCircle2,
  Loader2,
  ChevronRight,
  CalendarPlus,
  Square,
  ShieldAlert,
} from 'lucide-react'
import Lenis from 'lenis'
import Logo from './components/Logo.jsx'

const Background3D = lazy(() => import('./components/Background3D.jsx'))

const socket = io({ autoConnect: true })

const STATUS_LABELS = {
  connected: 'Connected',
  qr: 'Scan QR',
  connecting: 'Connecting…',
  disconnected: 'Disconnected',
  logged_out: 'Logged out',
}

const LANGUAGES = [
  ['auto', 'Auto'],
  ['hi-IN', 'हिंदी'],
  ['kn-IN', 'ಕನ್ನಡ'],
  ['te-IN', 'తెలుగు'],
  ['ta-IN', 'தமிழ்'],
  ['ml-IN', 'മലയാളം'],
  ['mr-IN', 'मराठी'],
  ['bn-IN', 'বাংলা'],
  ['gu-IN', 'ગુજરાતી'],
  ['pa-IN', 'ਪੰਜਾਬੀ'],
  ['or-IN', 'ଓଡ଼ିଆ'],
  ['en-IN', 'English'],
]

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'chats', label: 'Chats', icon: MessageSquare },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'autochat', label: 'Auto-chat', icon: Zap },
  { id: 'reports', label: 'Reports', icon: ShieldAlert },
  { id: 'voice', label: 'AI Voice', icon: Mic },
  { id: 'bulk', label: 'Bulk', icon: Send },
  { id: 'schedule', label: 'Schedule', icon: CalendarClock },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
]

function displayName(c) {
  return c.name || c.push_name || (c.jid || '').split('@')[0]
}

function timeAgo(ts) {
  if (!ts) return ''
  const s = Math.floor(Date.now() / 1000 - ts)
  if (s < 60) return 'now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  return `${Math.floor(s / 86400)}d`
}

function fmtTime(ts) {
  if (!ts) return ''
  return new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function CountUp({ value }) {
  const mv = useMotionValue(0)
  const spring = useSpring(mv, { stiffness: 90, damping: 20 })
  const display = useTransform(spring, (v) => Math.round(v).toLocaleString())
  useEffect(() => {
    mv.set(value)
  }, [value, mv])
  return <motion.span>{display}</motion.span>
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="track">
        <span className="thumb" />
      </span>
      {label && <span className="toggle-label">{label}</span>}
    </label>
  )
}

function Stat({ label, value, icon: Icon }) {
  return (
    <motion.div
      className="stat"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
    >
      <div className="stat-icon">
        <Icon size={18} />
      </div>
      <div className="stat-value">
        <CountUp value={value} />
      </div>
      <div className="stat-label">{label}</div>
    </motion.div>
  )
}

function GlobalSearch({ contacts, onSelect }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
        setOpen(true)
      }
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const results = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return []
    return contacts
      .filter((c) => displayName(c).toLowerCase().includes(s) || c.jid.toLowerCase().includes(s))
      .slice(0, 8)
  }, [q, contacts])

  function pick(c) {
    onSelect(c.jid)
    setQ('')
    setOpen(false)
  }

  return (
    <div className="global-search">
      <div className="search-box">
        <Search size={16} className="search-icon" />
        <input
          ref={inputRef}
          className="search-input"
          placeholder="Search people or numbers…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
        <span className="kbd">⌘K</span>
      </div>
      <AnimatePresence>
        {open && q.trim() && (
          <motion.div
            className="search-results"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
          >
            {results.length === 0 && <div className="search-empty">No matches</div>}
            {results.map((c) => (
              <button
                key={c.jid}
                className="search-result"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(c)}
              >
                <div className="avatar small">{displayName(c).slice(0, 1).toUpperCase()}</div>
                <div className="row-main">
                  <div className="row-title">{displayName(c)}</div>
                  <div className="row-sub">{c.jid.split('@')[0]}</div>
                </div>
                <ChevronRight size={14} className="muted" />
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function ConnectScreen({ state }) {
  return (
    <div className="connect">
      <div className="connect-orb orb-a" />
      <div className="connect-orb orb-b" />
      <div className="connect-card">
        <div className="connect-copy">
          <span className="eyebrow">
            <Sparkles size={12} /> Step 1 · Link your device
          </span>
          <h1>
            Scan to connect <span className="grad-text">WhatsApp</span>
          </h1>
          <p>
            Open WhatsApp on your phone → <b>Linked devices</b> → <b>Link a device</b>, then point
            it at this code.
          </p>
          <ul className="hint-list">
            <li>Session is saved locally and reconnects on restart.</li>
            <li>Nothing leaves this machine except AI calls you enable.</li>
          </ul>
          {state.lastError && <p className="error-line">{state.lastError}</p>}
        </div>
        <div className="qr-wrap">
          {state.qr ? (
            <img className="qr" src={state.qr} alt="WhatsApp QR code" />
          ) : (
            <div className="qr-skeleton">
              <div className="spinner" />
              <span>
                {state.status === 'logged_out' ? 'Generating a fresh code…' : 'Waiting for QR…'}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Sidebar({ page, setPage, state }) {
  return (
    <aside className="sidebar">
      <div className="side-brand">
        <div className="brand-mark">
          <Logo size={30} />
        </div>
        <div>
          <div className="side-title">AsWeChat</div>
          <div className="side-sub">AI · WhatsApp</div>
        </div>
      </div>

      <nav className="nav">
        {NAV.map((n) => {
          const Icon = n.icon
          const active = page === n.id
          return (
            <button
              key={n.id}
              className={`nav-item ${active ? 'active' : ''}`}
              onClick={() => setPage(n.id)}
            >
              {active && (
                <motion.span
                  layoutId="nav-pill"
                  className="nav-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
              <Icon size={17} className="nav-icon" />
              <span>{n.label}</span>
            </button>
          )
        })}
      </nav>

      <div className="side-foot">
        <span className={`chip chip-${state.status}`}>
          {STATUS_LABELS[state.status] || state.status}
        </span>
        {state.me?.id && <div className="side-me">{state.me.id.split('@')[0]}</div>}
      </div>
    </aside>
  )
}

function Dashboard({ stats, contacts, onOpenChat, onAdd, onGo }) {
  const recent = contacts.slice(0, 8)
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">
            <Radio size={12} /> Command center
          </span>
          <h1>Dashboard</h1>
          <p>Everything in one place.</p>
        </div>
        <motion.button
          className="btn primary"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={onAdd}
        >
          <Plus size={16} /> Add person
        </motion.button>
      </header>

      <div className="stat-grid">
        <Stat label="Contacts" value={stats.contacts} icon={Users} />
        <Stat label="Messages" value={stats.messages} icon={MessageSquare} />
        <Stat label="Auto-chat on" value={stats.autoChat} icon={Zap} />
        <Stat label="Voice on" value={stats.voice} icon={Mic} />
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>Recent chats</h2>
          <button className="link" onClick={() => onGo('chats')}>
            Open chats <ArrowRight size={13} />
          </button>
        </div>
        {recent.length === 0 ? (
          <div className="empty">No chats yet. Add a person or wait for a message.</div>
        ) : (
          <div className="list">
            {recent.map((c, i) => (
              <motion.button
                key={c.jid}
                className="row"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.03, 0.3), duration: 0.25 }}
                onClick={() => onOpenChat(c.jid)}
              >
                <div className="avatar">{displayName(c).slice(0, 1).toUpperCase()}</div>
                <div className="row-main">
                  <div className="row-title">{displayName(c)}</div>
                  <div className="row-sub">{c.last_text || 'No messages yet'}</div>
                </div>
                <div className="row-meta">{timeAgo(c.last_timestamp)}</div>
              </motion.button>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function Chats({
  contacts,
  selectedJid,
  setSelectedJid,
  messages,
  onSend,
  onGoContacts,
  search,
  setSearch,
  onToggle,
  quickReplies,
}) {
  const [draft, setDraft] = useState('')
  const [quickOpen, setQuickOpen] = useState(false)
  const endRef = useRef(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const base = contacts.filter((c) => c.watched)
  const filtered = base.filter((c) => {
    const q = search.toLowerCase()
    return !q || displayName(c).toLowerCase().includes(q) || c.jid.toLowerCase().includes(q)
  })
  const selected = contacts.find((c) => c.jid === selectedJid)

  function submit(e) {
    e.preventDefault()
    const t = draft.trim()
    if (!t) return
    setDraft('')
    onSend(t)
  }

  return (
    <div className="chats">
      <div className="chat-list">
        <div className="chat-list-head">
          <div className="search-wrap">
            <Search size={15} className="search-icon" />
            <input
              className="input"
              placeholder="Search chats…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button className="btn primary small" onClick={onGoContacts}>
            <Plus size={15} /> New
          </button>
        </div>
        <div className="chat-rows">
          {filtered.length === 0 && (
            <div className="empty small">No chats yet. Add contacts from the Contacts page.</div>
          )}
          {filtered.map((c, i) => (
            <motion.button
              key={c.jid}
              className={`chat-row ${selectedJid === c.jid ? 'active' : ''}`}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: Math.min(i * 0.015, 0.25), duration: 0.2 }}
              onClick={() => setSelectedJid(c.jid)}
            >
              <div className="avatar">{displayName(c).slice(0, 1).toUpperCase()}</div>
              <div className="row-main">
                <div className="row-title">{displayName(c)}</div>
                <div className="row-sub">{c.last_text || 'No messages yet'}</div>
              </div>
              <div className="row-meta">{timeAgo(c.last_timestamp)}</div>
            </motion.button>
          ))}
        </div>
      </div>

      <div className="chat-panel">
        {!selected ? (
          <div className="empty center">
            <div>
              <MessageSquare size={26} className="empty-icon" />
              <div>Select a person to open the chat.</div>
            </div>
          </div>
        ) : (
          <>
            <div className="chat-head">
              <div className="avatar">{displayName(selected).slice(0, 1).toUpperCase()}</div>
              <div className="row-main">
                <div className="row-title">{displayName(selected)}</div>
                <div className="row-sub">{selected.jid.split('@')[0]}</div>
              </div>
              <div className="chat-toggles">
                <select
                  className="select lang-select"
                  value={selected.language || 'auto'}
                  onChange={(e) => onToggle(selected.jid, 'language', e.target.value)}
                  title="Reply language"
                >
                  {LANGUAGES.map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
                <Toggle
                  label="Auto-chat"
                  checked={!!selected.auto_chat}
                  onChange={(v) => onToggle(selected.jid, 'auto_chat', v)}
                />
                <Toggle
                  label="Voice"
                  checked={!!selected.voice_reply}
                  onChange={(v) => onToggle(selected.jid, 'voice_reply', v)}
                />
              </div>
            </div>

            <div className="messages">
              {messages.length === 0 && <div className="empty center">No messages yet.</div>}
              {messages.map((m) => (
                <div key={m.id} className={`bubble ${m.from_me ? 'mine' : 'theirs'}`}>
                  <div className="bubble-text">{m.text || `[${m.type}]`}</div>
                  <div className="bubble-time">
                    {m.auto ? <span className="ai-tag">AI</span> : null}
                    {fmtTime(m.timestamp)}
                  </div>
                </div>
              ))}
              <div ref={endRef} />
            </div>

            {quickOpen && (
              <div className="quick-menu">
                {quickReplies.length === 0 && <div className="empty small">No quick replies.</div>}
                {quickReplies.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="quick-item"
                    onClick={() => {
                      onSend(r)
                      setQuickOpen(false)
                    }}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
            <form className="composer" onSubmit={submit}>
              <button
                type="button"
                className="btn"
                onClick={() => setQuickOpen(!quickOpen)}
                title="Quick replies"
              >
                Quick
              </button>
              <input
                className="input"
                placeholder="Type a message…"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <motion.button
                className="btn primary"
                type="submit"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
              >
                <Send size={15} /> Send
              </motion.button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}

function ContactsPage({ contacts, onOpenChat, onAdd, onQuickAdd, onToggle }) {
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const [quick, setQuick] = useState('')

  const filtered = contacts.filter((c) => {
    const s = q.toLowerCase()
    const matches = !s || displayName(c).toLowerCase().includes(s) || c.jid.includes(s)
    if (!matches) return false
    if (filter === 'auto') return !!c.auto_chat
    if (filter === 'voice') return !!c.voice_reply
    return true
  })

  function quickAdd(e) {
    e.preventDefault()
    const v = quick.trim()
    if (!v) return
    setQuick('')
    onQuickAdd(v)
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">
            <Users size={12} /> Directory
          </span>
          <h1>Contacts</h1>
          <p>Everyone you can chat with, in one place.</p>
        </div>
        <button className="btn primary" onClick={onAdd}>
          <Plus size={16} /> Add person
        </button>
      </header>

      <section className="panel">
        <div className="contacts-toolbar">
          <div className="search-wrap">
            <Search size={15} className="search-icon" />
            <input
              className="input"
              placeholder="Search contacts…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <form className="quick-add" onSubmit={quickAdd}>
            <input
              className="input"
              placeholder="Paste phone or JID…"
              value={quick}
              onChange={(e) => setQuick(e.target.value)}
            />
            <button className="btn small" type="submit">
              Add
            </button>
          </form>
        </div>

        <div className="filter-tabs">
          {[
            ['all', 'All'],
            ['auto', 'Auto-chat'],
            ['voice', 'Voice'],
          ].map(([id, label]) => (
            <button
              key={id}
              className={`filter-tab ${filter === id ? 'active' : ''}`}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
          <span className="muted">{filtered.length}</span>
        </div>

        <div className="list">
          {filtered.length === 0 && <div className="empty">No contacts match.</div>}
          {filtered.map((c) => (
            <div key={c.jid} className="contact-row">
              <button className="contact-main" onClick={() => onOpenChat(c.jid)}>
                <div className="avatar">{displayName(c).slice(0, 1).toUpperCase()}</div>
                <div className="row-main">
                  <div className="row-title">{displayName(c)}</div>
                  <div className="row-sub">
                    {c.jid.split('@')[0]}
                    {c.last_text ? ` · ${c.last_text}` : ''}
                  </div>
                </div>
              </button>
              <div className="contact-toggles">
                <select
                  className="select lang-select"
                  value={c.language || 'auto'}
                  onChange={(e) => onToggle(c.jid, 'language', e.target.value)}
                  title="Reply language"
                >
                  {LANGUAGES.map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
                <Toggle
                  label="Chats"
                  checked={!!c.watched}
                  onChange={(v) => onToggle(c.jid, 'watched', v)}
                />
                <Toggle
                  label="Auto-chat"
                  checked={!!c.auto_chat}
                  onChange={(v) => onToggle(c.jid, 'auto_chat', v)}
                />
                <Toggle
                  label="Voice"
                  checked={!!c.voice_reply}
                  onChange={(v) => onToggle(c.jid, 'voice_reply', v)}
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function LiveChat({ jid, lastMessageAt }) {
  const [messages, setMessages] = useState([])

  useEffect(() => {
    if (!jid) return
    fetch(`/api/messages/${encodeURIComponent(jid)}`)
      .then((r) => r.json())
      .then(setMessages)
      .catch(() => {})
  }, [jid, lastMessageAt])

  return (
    <div className="live-chat">
      {messages.length === 0 && <div className="empty">No messages yet.</div>}
      {messages.slice(-12).map((m) => (
        <div key={m.id} className={`bubble ${m.from_me ? 'mine' : 'theirs'}`}>
          <div className="bubble-text">{m.text || `[${m.type}]`}</div>
          <div className="bubble-time">
            {m.auto ? <span className="ai-tag">AI</span> : null}
            {fmtTime(m.timestamp)}
          </div>
        </div>
      ))}
    </div>
  )
}

function AutoChat({ contacts, rules, setRules, onSaveRules, onToggle, onGoContacts, lastMessageAt }) {
  const [q, setQ] = useState('')
  const [selectedJid, setSelectedJid] = useState(null)
  const enabled = contacts.filter((c) => c.auto_chat)
  const filtered = enabled.filter((c) => {
    const s = q.toLowerCase()
    return !s || displayName(c).toLowerCase().includes(s) || c.jid.includes(s)
  })
  const selected = enabled.find((c) => c.jid === selectedJid)
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">
            <Zap size={12} /> Always-on replies
          </span>
          <h1>Auto-chat</h1>
          <p>AI replies only for the people you switch on.</p>
        </div>
      </header>

      <section className="panel">
        <div className="panel-head">
          <h2>
            <Sparkles size={15} /> Strict instructions
          </h2>
        </div>
        <p className="hint">
          These rules are injected into every AI reply as highest priority. One rule per line works
          best.
        </p>
        <textarea
          className="textarea"
          rows={6}
          value={rules}
          onChange={(e) => setRules(e.target.value)}
          placeholder={
            'Only reply to people with auto-chat on.\nKeep replies short and natural.\nNever share prices or personal data.\nIf unsure, stay silent.'
          }
        />
        <div className="panel-actions">
          <motion.button
            className="btn primary"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={onSaveRules}
          >
            Save rules
          </motion.button>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>People</h2>
          <button className="link" onClick={onGoContacts}>
            {enabled.length} on · Enable more
          </button>
        </div>
        <div className="search-wrap">
          <Search size={15} className="search-icon" />
          <input
            className="input"
            placeholder="Search people…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="list">
          {filtered.length === 0 && (
            <div className="empty">No one is on auto-chat yet. Enable people in Contacts.</div>
          )}
          {filtered.map((c, i) => (
            <motion.div
              key={c.jid}
              className="row static"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.01, 0.2) }}
            >
              <div className="avatar">{displayName(c).slice(0, 1).toUpperCase()}</div>
              <div className="row-main">
                <div className="row-title">{displayName(c)}</div>
                <div className="row-sub">{c.jid.split('@')[0]}</div>
              </div>
              <select
                className="select select-sm"
                value={c.gender || 'unknown'}
                onChange={(e) => onToggle(c.jid, 'gender', e.target.value)}
                title="Contact gender"
              >
                <option value="unknown">—</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
              <button className="link" onClick={() => setSelectedJid(c.jid)}>
                Live
              </button>
              <Toggle
                label="Auto-chat"
                checked={!!c.auto_chat}
                onChange={(v) => onToggle(c.jid, 'auto_chat', v)}
              />
            </motion.div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Live conversation</h2>
          {selected && <span className="muted">{displayName(selected)}</span>}
        </div>
        {selected ? (
          <LiveChat jid={selected.jid} lastMessageAt={lastMessageAt} />
        ) : (
          <div className="empty">Tap Live on a person to see the conversation.</div>
        )}
      </section>
    </div>
  )
}

function ReportsPage({ reports, onDismiss }) {
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">
            <ShieldAlert size={12} /> Safety
          </span>
          <h1>Reports</h1>
          <p>Red flags detected in auto-chat conversations.</p>
        </div>
        <span className="badge">{reports.length} open</span>
      </header>

      <section className="panel">
        <div className="list">
          {reports.length === 0 && <div className="empty">No red flags. All clear.</div>}
          {reports.map((r) => (
            <div key={r.id} className="report-row">
              <div className="report-icon">
                <ShieldAlert size={16} />
              </div>
              <div className="row-main">
                <div className="row-title">
                  {r.name || r.push_name || r.chat_jid.split('@')[0]} ·{' '}
                  <span className="report-cat">{r.category}</span>
                </div>
                <div className="row-sub">{r.reason || 'Flagged by AI'}</div>
                {r.text && <div className="report-text">{r.text}</div>}
                <div className="row-meta">
                  {new Date(r.created_at * 1000).toLocaleString()}
                </div>
              </div>
              <button className="icon-btn" onClick={() => onDismiss(r.id)}>
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function Voice({
  contacts,
  onToggle,
  voiceStatus,
  onUploadSample,
  onTestVoice,
  testing,
  onGoContacts,
}) {
  const [fileName, setFileName] = useState('')
  const [testText, setTestText] = useState('Hello, this is my cloned voice.')
  const [audioUrl, setAudioUrl] = useState(null)
  const [pendingAudio, setPendingAudio] = useState(null)
  const [recording, setRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const recorderRef = useRef(null)
  const chunksRef = useRef([])
  const timerRef = useRef(null)
  const [q, setQ] = useState('')
  const enabled = contacts.filter((c) => c.voice_reply)
  const filtered = enabled.filter((c) => {
    const s = q.toLowerCase()
    return !s || displayName(c).toLowerCase().includes(s) || c.jid.includes(s)
  })

  function handleFile(e) {
    const f = e.target.files?.[0]
    if (!f) return
    setFileName(f.name)
    const reader = new FileReader()
    reader.onload = () => setPendingAudio(reader.result)
    reader.readAsDataURL(f)
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      recorderRef.current = recorder
      chunksRef.current = []
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
        const reader = new FileReader()
        reader.onload = () => {
          setPendingAudio(reader.result)
          setFileName('recorded sample')
        }
        reader.readAsDataURL(blob)
        stream.getTracks().forEach((t) => t.stop())
        setRecording(false)
        clearInterval(timerRef.current)
      }
      recorder.start()
      setRecording(true)
      setRecordSeconds(0)
      timerRef.current = setInterval(() => {
        setRecordSeconds((s) => {
          const next = s + 1
          if (next >= 15) {
            clearInterval(timerRef.current)
            recorderRef.current?.stop()
            return 15
          }
          return next
        })
      }, 1000)
    } catch (err) {
      alert('Microphone access failed: ' + err.message)
    }
  }

  function stopRecording() {
    recorderRef.current?.stop()
  }

  async function clone() {
    if (!pendingAudio) return
    await onUploadSample(pendingAudio)
    setPendingAudio(null)
  }

  async function test() {
    const url = await onTestVoice(testText)
    if (url) setAudioUrl(url)
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">
            <Waves size={12} /> Voice layer
          </span>
          <h1>AI Voice</h1>
          <p>Voice replies with your cloned voice.</p>
        </div>
      </header>

      <section className="panel">
        <div className="panel-head">
          <h2>
            <Mic size={15} /> Voice cloning
          </h2>
          <span className={`badge ${voiceStatus?.configured ? 'badge-ok' : ''}`}>
            {voiceStatus?.configured ? 'ready' : 'not set'}
          </span>
        </div>
        <p className="hint">
          Upload or record a 10–15 second sample (Sarvam's limit). Longer samples are trimmed
          automatically. Toggle Voice on a contact to send replies as voice notes.
        </p>
        <label className="upload-box">
          <Upload size={18} />
          <span>{fileName || 'Choose a voice sample'}</span>
          <input type="file" accept="audio/*" onChange={handleFile} hidden />
        </label>
        <div className="voice-actions">
          {!recording ? (
            <button className="btn" onClick={startRecording}>
              <Mic size={15} /> Record sample
            </button>
          ) : (
            <button className="btn danger" onClick={stopRecording}>
              <Square size={15} /> Stop ({recordSeconds}s)
            </button>
          )}
          <button className="btn primary" onClick={clone} disabled={!pendingAudio}>
            <CheckCircle2 size={15} /> Clone voice
          </button>
        </div>
        {voiceStatus?.configured && (
          <div className="voice-ready">
            <CheckCircle2 size={14} /> Voice sample saved
          </div>
        )}
        <div className="test-voice">
          <input className="input" value={testText} onChange={(e) => setTestText(e.target.value)} />
          <button className="btn primary" onClick={test} disabled={testing}>
            {testing ? <Loader2 size={15} className="spin" /> : <Play size={15} />} Test voice
          </button>
        </div>
        {audioUrl && <audio className="audio-preview" controls src={audioUrl} />}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>People with voice replies</h2>
          <button className="link" onClick={onGoContacts}>
            {enabled.length} on · Enable more
          </button>
        </div>
        <div className="search-wrap">
          <Search size={15} className="search-icon" />
          <input
            className="input"
            placeholder="Search people…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="list">
          {filtered.length === 0 && (
            <div className="empty">No one has voice replies yet. Enable people in Contacts.</div>
          )}
          {filtered.map((c) => (
            <div key={c.jid} className="row static">
              <div className="avatar">{displayName(c).slice(0, 1).toUpperCase()}</div>
              <div className="row-main">
                <div className="row-title">{displayName(c)}</div>
                <div className="row-sub">{c.jid.split('@')[0]}</div>
              </div>
              <Toggle
                label="Voice"
                checked={!!c.voice_reply}
                onChange={(v) => onToggle(c.jid, 'voice_reply', v)}
              />
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function Bulk({ contacts, onSendBulk, bulkJob }) {
  const [text, setText] = useState('')
  const [picked, setPicked] = useState([])
  const [sending, setSending] = useState(false)

  function toggle(jid) {
    setPicked((p) => (p.includes(jid) ? p.filter((x) => x !== jid) : [...p, jid]))
  }

  async function send() {
    if (!text.trim() || !picked.length) return
    setSending(true)
    await onSendBulk(picked, text)
    setSending(false)
  }

  const progress = bulkJob ? Math.round(((bulkJob.sent + bulkJob.failed) / bulkJob.total) * 100) : 0
  const people = contacts.filter((c) => !c.is_group)

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">
            <Send size={12} /> Broadcast
          </span>
          <h1>Bulk</h1>
          <p>One message, many people — with limits.</p>
        </div>
        <span className="badge">max 50 · 4–8s gap</span>
      </header>

      <section className="panel">
        <div className="panel-head">
          <h2>Message</h2>
        </div>
        <textarea
          className="textarea"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write the message to send…"
        />
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Recipients</h2>
          <span className="muted">{picked.length} selected</span>
        </div>
        <div className="list">
          {people.length === 0 && <div className="empty">No contacts yet.</div>}
          {people.map((c) => (
            <label key={c.jid} className="row static clickable">
              <input
                type="checkbox"
                checked={picked.includes(c.jid)}
                onChange={() => toggle(c.jid)}
              />
              <div className="avatar">{displayName(c).slice(0, 1).toUpperCase()}</div>
              <div className="row-main">
                <div className="row-title">{displayName(c)}</div>
                <div className="row-sub">{c.jid.split('@')[0]}</div>
              </div>
            </label>
          ))}
        </div>
        <div className="panel-actions">
          <button
            className="btn primary"
            disabled={!picked.length || !text.trim() || sending}
            onClick={send}
          >
            {sending ? <Loader2 size={15} className="spin" /> : <Send size={15} />} Send to{' '}
            {picked.length}
          </button>
          <span className="hint">Only individual contacts. Groups are skipped.</span>
        </div>
        {bulkJob && (
          <div className="bulk-progress">
            <div className="progress-head">
              <span>{bulkJob.status}</span>
              <span>
                {bulkJob.sent + bulkJob.failed}/{bulkJob.total}
              </span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>
            {bulkJob.failed > 0 && <div className="hint">{bulkJob.failed} failed</div>}
          </div>
        )}
      </section>
    </div>
  )
}

function Schedule({ contacts, schedules, onCreate, onDelete }) {
  const [jid, setJid] = useState('')
  const [text, setText] = useState('')
  const [when, setWhen] = useState('')
  const [repeat, setRepeat] = useState('none')

  async function submit(e) {
    e.preventDefault()
    if (!jid || !text.trim() || !when) return
    const sendAt = Math.floor(new Date(when).getTime() / 1000)
    await onCreate({ jid, text, send_at: sendAt, repeat })
    setText('')
    setWhen('')
    setRepeat('none')
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">
            <CalendarClock size={12} /> Timing
          </span>
          <h1>Schedule</h1>
          <p>Send later, on repeat, or only in active hours.</p>
        </div>
      </header>

      <section className="panel">
        <div className="panel-head">
          <h2>New schedule</h2>
        </div>
        <form className="schedule-form" onSubmit={submit}>
          <select className="select" value={jid} onChange={(e) => setJid(e.target.value)}>
            <option value="">Choose a person…</option>
            {contacts
              .filter((c) => !c.is_group)
              .map((c) => (
                <option key={c.jid} value={c.jid}>
                  {displayName(c)}
                </option>
              ))}
          </select>
          <textarea
            className="textarea"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Message to send…"
          />
          <div className="schedule-row">
            <input
              className="input"
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
            />
            <select className="select" value={repeat} onChange={(e) => setRepeat(e.target.value)}>
              <option value="none">Once</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
            <button className="btn primary" type="submit">
              <CalendarPlus size={15} /> Schedule
            </button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Scheduled</h2>
          <span className="muted">{schedules.length}</span>
        </div>
        <div className="list">
          {schedules.length === 0 && <div className="empty">Nothing scheduled yet.</div>}
          {schedules.map((s) => (
            <div key={s.id} className="schedule-item">
              <div className="row-main">
                <div className="row-title">{s.text}</div>
                <div className="row-sub">
                  {new Date(s.send_at * 1000).toLocaleString()} · {s.repeat} · {s.status}
                </div>
              </div>
              <button className="icon-btn" onClick={() => onDelete(s.id)}>
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function SettingsPage({
  state,
  rules,
  setRules,
  onSaveRules,
  onLogout,
  quickReplies,
  onSaveQuickReplies,
  onReconnect,
}) {
  const [quickText, setQuickText] = useState((quickReplies || []).join('\n'))

  useEffect(() => {
    setQuickText((quickReplies || []).join('\n'))
  }, [quickReplies])

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">
            <SettingsIcon size={12} /> Control
          </span>
          <h1>Settings</h1>
          <p>Connection, keys, and AI rules.</p>
        </div>
      </header>

      <section className="panel">
        <div className="panel-head">
          <h2>Connection</h2>
        </div>
        <div className="kv">
          <span>Status</span>
          <span className={`chip chip-${state.status}`}>
            {STATUS_LABELS[state.status] || state.status}
          </span>
        </div>
        <div className="kv">
          <span>Linked number</span>
          <span>{state.me?.id?.split('@')[0] || '—'}</span>
        </div>
        <div className="panel-actions">
          <button className="btn" onClick={onReconnect}>
            <Radio size={15} /> Reconnect
          </button>
          <button className="btn danger" onClick={onLogout}>
            <LogOut size={15} /> Unlink WhatsApp
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>API keys</h2>
        </div>
        <div className="kv">
          <span>Gemini</span>
          <span className="ok">{state.keys?.gemini ? 'configured' : 'not configured'}</span>
        </div>
        <div className="kv">
          <span>Sarvam</span>
          <span className="ok">{state.keys?.sarvam ? 'configured' : 'not configured'}</span>
        </div>
        <p className="hint">Keys live in `.env` on the server. They are never sent to the browser.</p>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Strict AI rules</h2>
        </div>
        <textarea
          className="textarea"
          rows={6}
          value={rules}
          onChange={(e) => setRules(e.target.value)}
        />
        <div className="panel-actions">
          <button className="btn primary" onClick={onSaveRules}>
            Save rules
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Quick replies</h2>
        </div>
        <p className="hint">One reply per line. These appear in the Chats composer.</p>
        <textarea
          className="textarea"
          rows={5}
          value={quickText}
          onChange={(e) => setQuickText(e.target.value)}
        />
        <div className="panel-actions">
          <button
            className="btn primary"
            onClick={() =>
              onSaveQuickReplies(
                quickText
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean),
              )
            }
          >
            Save quick replies
          </button>
        </div>
      </section>
    </div>
  )
}

function AddPersonModal({ open, onClose, onAdd }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')

  function submit(e) {
    e.preventDefault()
    if (!phone.trim()) return
    onAdd(name.trim(), phone.trim())
    setName('')
    setPhone('')
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.form
            className="modal"
            initial={{ scale: 0.95, y: 12, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.97, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={submit}
          >
            <h2>
              <Plus size={17} /> Add person
            </h2>
            <p className="hint">Use the full number with country code, e.g. 9198…</p>
            <label className="field">
              <span>Name</span>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Optional"
              />
            </label>
            <label className="field">
              <span>Phone</span>
              <input
                className="input"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9198…"
                autoFocus
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn primary">
                Add
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default function App() {
  const [state, setState] = useState({ status: 'connecting' })
  const [page, setPage] = useState('dashboard')
  const [contacts, setContacts] = useState([])
  const [stats, setStats] = useState({ contacts: 0, messages: 0, autoChat: 0, voice: 0 })
  const [rules, setRules] = useState('')
  const [selectedJid, setSelectedJid] = useState(null)
  const [messages, setMessages] = useState([])
  const [search, setSearch] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const [voiceStatus, setVoiceStatus] = useState({ configured: false })
  const [voiceTesting, setVoiceTesting] = useState(false)
  const [bulkJob, setBulkJob] = useState(null)
  const [schedules, setSchedules] = useState([])
  const [notify, setNotify] = useState(null)
  const [reports, setReports] = useState([])
  const [quickReplies, setQuickReplies] = useState([])

  const connected = state.status === 'connected'

  function showToast(msg) {
    setToast(msg)
    setTimeout(() => setToast(null), 2500)
  }

  useEffect(() => {
    const lenis = new Lenis({ duration: 1.1, smoothWheel: true })
    let raf
    const loop = (time) => {
      lenis.raf(time)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      lenis.destroy()
    }
  }, [])

  useEffect(() => {
    socket.on('state', setState)
    socket.on('bulk:progress', setBulkJob)
    socket.on('schedules:changed', refreshSchedules)
    socket.on('message:new', setNotify)
    socket.on('report:new', (report) => {
      setReports((rs) => [report, ...rs])
      showToast(`Red flag (${report.category}) from ${report.name}`)
    })
    socket.on('reports:changed', refreshReports)
    fetch('/api/status')
      .then((r) => r.json())
      .then(setState)
      .catch(() => {})
    return () => {
      socket.off('state', setState)
      socket.off('bulk:progress', setBulkJob)
      socket.off('schedules:changed', refreshSchedules)
      socket.off('message:new', setNotify)
      socket.off('report:new')
      socket.off('reports:changed', refreshReports)
    }
  }, [])

  useEffect(() => {
    if (!notify) return
    const timer = setTimeout(() => setNotify(null), 8000)
    return () => clearTimeout(timer)
  }, [notify])

  async function refreshContacts() {
    const r = await fetch('/api/contacts')
    if (r.ok) setContacts(await r.json())
  }

  async function refreshStats() {
    const r = await fetch('/api/stats')
    if (r.ok) setStats(await r.json())
  }

  async function refreshSettings() {
    const r = await fetch('/api/settings')
    if (r.ok) {
      const s = await r.json()
      setRules(s.ai_rules || '')
    }
  }

  async function refreshVoice() {
    const r = await fetch('/api/voice/status')
    if (r.ok) setVoiceStatus(await r.json())
  }

  async function refreshSchedules() {
    const r = await fetch('/api/schedules')
    if (r.ok) setSchedules(await r.json())
  }

  async function refreshReports() {
    const r = await fetch('/api/reports')
    if (r.ok) setReports(await r.json())
  }

  async function refreshQuickReplies() {
    const r = await fetch('/api/quick-replies')
    if (r.ok) setQuickReplies(await r.json())
  }

  useEffect(() => {
    if (!connected) return
    refreshContacts()
    refreshStats()
    refreshSettings()
    refreshVoice()
    refreshSchedules()
    refreshReports()
    refreshQuickReplies()
  }, [connected])

  useEffect(() => {
    if (!connected) return
    refreshContacts()
    refreshStats()
  }, [state.contactsVersion, state.lastMessageAt])

  useEffect(() => {
    if (!selectedJid) {
      setMessages([])
      return
    }
    fetch(`/api/messages/${encodeURIComponent(selectedJid)}`)
      .then((r) => r.json())
      .then(setMessages)
      .catch(() => {})
  }, [selectedJid, state.lastMessageAt])

  async function addPerson(name, phone) {
    const r = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, phone }),
    })
    const data = await r.json()
    if (!r.ok) {
      showToast(data.error || 'Could not add person')
      return
    }
    setAddOpen(false)
    await refreshContacts()
    await refreshStats()
    showToast(data.exists === false ? 'Added — number not on WhatsApp?' : 'Person added')
  }

  async function quickAddContact(value) {
    const r = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: value }),
    })
    const data = await r.json()
    if (!r.ok) {
      showToast(data.error || 'Could not add contact')
      return
    }
    await refreshContacts()
    setSelectedJid(data.jid)
    setPage('chats')
    showToast('Contact added')
  }

  async function toggleContact(jid, field, value) {
    setContacts((cs) =>
      cs.map((c) =>
        c.jid === jid
          ? { ...c, [field]: typeof value === 'boolean' ? (value ? 1 : 0) : value }
          : c,
      ),
    )
    await fetch(`/api/contacts/${encodeURIComponent(jid)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: value }),
    })
    refreshStats()
  }

  async function sendMessage(text) {
    if (!selectedJid) return
    const r = await fetch('/api/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jid: selectedJid, text }),
    })
    if (!r.ok) {
      const d = await r.json().catch(() => ({}))
      showToast(d.error || 'Send failed')
      return
    }
    const rr = await fetch(`/api/messages/${encodeURIComponent(selectedJid)}`)
    if (rr.ok) setMessages(await rr.json())
  }

  async function saveRules() {
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ai_rules: rules }),
    })
    showToast('Rules saved')
  }

  async function uploadVoiceSample(dataUrl) {
    const r = await fetch('/api/voice/sample', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio: dataUrl }),
    })
    const data = await r.json()
    if (!r.ok) {
      showToast(data.error || 'Upload failed')
      return
    }
    await refreshVoice()
    showToast('Voice sample saved')
  }

  async function testVoice(text) {
    setVoiceTesting(true)
    try {
      const r = await fetch('/api/voice/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })
      const data = await r.json()
      if (!r.ok) {
        showToast(data.error || 'Voice test failed')
        return null
      }
      return data.audio
    } finally {
      setVoiceTesting(false)
    }
  }

  async function sendBulk(jids, text) {
    const r = await fetch('/api/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jids, text }),
    })
    const data = await r.json()
    if (!r.ok) {
      showToast(data.error || 'Bulk failed')
      return
    }
    setBulkJob(data.job)
    showToast(`Sending to ${data.job.total} people`)
  }

  async function createSchedule(payload) {
    const r = await fetch('/api/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await r.json()
    if (!r.ok) {
      showToast(data.error || 'Schedule failed')
      return
    }
    await refreshSchedules()
    showToast('Scheduled')
  }

  async function deleteSchedule(id) {
    await fetch(`/api/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' })
    await refreshSchedules()
  }

  async function dismissReport(id) {
    await fetch(`/api/reports/${encodeURIComponent(id)}`, { method: 'DELETE' })
    await refreshReports()
  }

  async function saveQuickReplies(list) {
    const r = await fetch('/api/quick-replies', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ replies: list }),
    })
    if (r.ok) {
      const data = await r.json()
      setQuickReplies(data.replies)
      showToast('Quick replies saved')
    }
  }

  async function reconnect() {
    await fetch('/api/reconnect', { method: 'POST' })
    showToast('Reconnecting…')
  }

  async function logout() {
    await fetch('/api/logout', { method: 'POST' })
  }

  function openChat(jid) {
    setSelectedJid(jid)
    setPage('chats')
    const contact = contacts.find((c) => c.jid === jid)
    if (contact && !contact.watched) toggleContact(jid, 'watched', true)
  }

  if (!connected) {
    return (
      <>
        <Suspense fallback={null}>
          <Background3D />
        </Suspense>
        <ConnectScreen state={state} />
      </>
    )
  }

  return (
    <>
      <Suspense fallback={null}>
        <Background3D />
      </Suspense>
      <div className="shell">
        <Sidebar page={page} setPage={setPage} state={state} />
        <main className="main">
          <div className="topbar">
            <GlobalSearch contacts={contacts} onSelect={openChat} />
            <div className="topbar-right">
              <span className={`chip chip-${state.status}`}>
                {STATUS_LABELS[state.status] || state.status}
              </span>
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={page}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
            >
              {page === 'dashboard' && (
                <Dashboard
                  stats={stats}
                  contacts={contacts}
                  onOpenChat={openChat}
                  onAdd={() => setAddOpen(true)}
                  onGo={setPage}
                />
              )}
              {page === 'chats' && (
                <Chats
                  contacts={contacts}
                  selectedJid={selectedJid}
                  setSelectedJid={setSelectedJid}
                  messages={messages}
                  onSend={sendMessage}
                  onGoContacts={() => setPage('contacts')}
                  search={search}
                  setSearch={setSearch}
                  onToggle={toggleContact}
                  quickReplies={quickReplies}
                />
              )}
              {page === 'contacts' && (
                <ContactsPage
                  contacts={contacts}
                  onOpenChat={openChat}
                  onAdd={() => setAddOpen(true)}
                  onQuickAdd={quickAddContact}
                  onToggle={toggleContact}
                />
              )}
              {page === 'autochat' && (
                <AutoChat
                  contacts={contacts}
                  rules={rules}
                  setRules={setRules}
                  onSaveRules={saveRules}
                  onToggle={toggleContact}
                  onGoContacts={() => setPage('contacts')}
                  lastMessageAt={state.lastMessageAt}
                />
              )}
              {page === 'reports' && (
                <ReportsPage reports={reports} onDismiss={dismissReport} />
              )}
              {page === 'voice' && (
                <Voice
                  contacts={contacts}
                  onToggle={toggleContact}
                  voiceStatus={voiceStatus}
                  onUploadSample={uploadVoiceSample}
                  onTestVoice={testVoice}
                  testing={voiceTesting}
                  onGoContacts={() => setPage('contacts')}
                />
              )}
              {page === 'bulk' && (
                <Bulk contacts={contacts} onSendBulk={sendBulk} bulkJob={bulkJob} />
              )}
              {page === 'schedule' && (
                <Schedule
                  contacts={contacts}
                  schedules={schedules}
                  onCreate={createSchedule}
                  onDelete={deleteSchedule}
                />
              )}
              {page === 'settings' && (
                <SettingsPage
                  state={state}
                  rules={rules}
                  setRules={setRules}
                  onSaveRules={saveRules}
                  onLogout={logout}
                  quickReplies={quickReplies}
                  onSaveQuickReplies={saveQuickReplies}
                  onReconnect={reconnect}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <AddPersonModal open={addOpen} onClose={() => setAddOpen(false)} onAdd={addPerson} />

      <AnimatePresence>
        {toast && (
          <motion.div
            className="toast"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {notify && (
          <motion.div
            className="notify"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
          >
            <div className="notify-head">
              <span className="notify-dot" />
              <strong>{notify.name}</strong>
            </div>
            <div className="notify-text">{notify.text || 'New message'}</div>
            <div className="notify-actions">
              <button
                className="btn primary small"
                onClick={() => {
                  toggleContact(notify.jid, 'watched', true)
                  setNotify(null)
                }}
              >
                Add to Chats
              </button>
              <button className="btn small" onClick={() => setNotify(null)}>
                Dismiss
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
